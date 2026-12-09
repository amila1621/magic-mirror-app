#!/usr/bin/env bash
# Server side of a manifest-based release (B2B plan task P6-02).
# deploy/release.sh copies a release folder to the server and runs this file
# from inside it. Never run it by hand from the app folder.
#
#   apply.sh plan      show what would change; changes nothing (default)
#   apply.sh baseline  record the server's current files as "last deployed"
#                      (once, before the first release; refuses to overwrite)
#   apply.sh apply     back up, copy, rebuild, smoke test; roll back on failure
#
# The release folder holds:
#   SHA        the git commit the release was built from
#   backend/   deployable files of backend-python/ at that commit
#   portal/    optional: portal build (replaces static/_portal)
#   widget/    optional: widget build (added to static/_widget, nothing removed)
#
# Rules:
# - A file changes only if the server copy still has the md5 recorded at the
#   last deploy. Anything else was edited on the server: stop, merge by hand.
# - Server-owned paths are never touched (.env*, static/_shop, the demo seed).
# - nginx.conf and docker-compose.lightsail.yml are infra: this script refuses
#   to change them (they need the bind-mount procedure in the runbook).
# - New migrations are not applied here: production takes reviewed offline
#   SQL. The script stops until the database is at the release's head.
# - Files deleted from the repo are listed, never deleted on the server.
set -Eeuo pipefail

MODE="${1:-plan}"
REL="$(cd "$(dirname "$0")" && pwd)"
APP=/home/fashion-insight-app
STATE=/home/fashion-insight-releases/state
BACKUPS=/home/fashion-insight-deploy-backups
BASE="$STATE/manifest.md5"
DC=(docker compose -f "$APP/docker-compose.lightsail.yml")
API_IMG=fashion-insight-app-api
ADMIN_IMG=fashion-insight-app-admin_api
MIN_FREE_KB=$((3 * 1024 * 1024))

SHA="$(cat "$REL/SHA")"
SHORT="${SHA:0:7}"

say() { printf '%s\n' "$*"; }
die() { printf 'STOP: %s\n' "$*" >&2; exit 1; }

owned() {
  case "$1" in
    .env*|*/.env*|static/_shop/*|seed_data/b2b/demo_brand_products.json) return 0 ;;
  esac
  return 1
}
infra() {
  case "$1" in
    nginx.conf|docker-compose.lightsail.yml) return 0 ;;
  esac
  return 1
}
md5_of() { if [ -f "$1" ]; then md5sum "$1" | cut -d' ' -f1; else echo MISSING; fi; }
base_md5() { [ -f "$BASE" ] && awk -v p="$1" '$2 == p { print $1; exit }' "$BASE" || true; }

exec 9>"/tmp/fashion-insight-release.lock"
flock -n 9 || die "another release is running"
mkdir -p "$STATE"

# --- Plan -------------------------------------------------------------------

FILES=() CHANGED=() ADDED=() HANDEDIT=() INFRA=() OWNED=()
while IFS= read -r f; do
  FILES+=("$f")
  if owned "$f"; then OWNED+=("$f"); continue; fi
  new="$(md5_of "$REL/backend/$f")"
  cur="$(md5_of "$APP/$f")"
  [ "$new" = "$cur" ] && continue
  if infra "$f"; then INFRA+=("$f"); continue; fi
  if [ "$cur" = MISSING ]; then
    ADDED+=("$f")
  else
    CHANGED+=("$f")
    base="$(base_md5 "$f")"
    if [ -n "$base" ] && [ "$base" != "$cur" ]; then HANDEDIT+=("$f"); fi
  fi
done < <(cd "$REL/backend" && find . -type f | sed 's|^\./||' | sort)

REMOVED=()
if [ -f "$BASE" ]; then
  while IFS= read -r f; do
    [ -f "$REL/backend/$f" ] || REMOVED+=("$f")
  done < <(awk '{ print $2 }' "$BASE")
fi

REBUILD=no
for f in "${CHANGED[@]}" "${ADDED[@]}"; do
  case "$f" in
    app/*|admin_api/*|migrations/*|seed_data/*|requirements.txt|Dockerfile|Dockerfile.admin|.dockerignore) REBUILD=yes ;;
  esac
done

# The database must already be at this release's migration head.
db_version() {
  docker exec fashion_insight_postgres psql -U postgres -d fashion_insight -Atc \
    "select version_num from alembic_version" 2>/dev/null | head -1
}
release_head() {
  local dir="$REL/backend/migrations/versions"
  local revs downs
  revs="$(grep -hoE "^revision(: str)? = ['\"][^'\"]+['\"]" "$dir"/*.py | grep -oE "['\"][^'\"]+['\"]" | tr -d "'\"" | sort -u)"
  downs="$(grep -hoE "^down_revision.*= ['\"][^'\"]+['\"]" "$dir"/*.py | grep -oE "['\"][^'\"]+['\"]" | tr -d "'\"" | sort -u)"
  comm -23 <(printf '%s\n' "$revs") <(printf '%s\n' "$downs")
}
DB_REV="$(db_version || true)"
HEAD_REV="$(release_head | tr '\n' ' ' | sed 's/ $//')"

FREE_KB="$(df -Pk / | awk 'NR == 2 { print $4 }')"

say "Release $SHORT ($SHA)"
say "  baseline:        $([ -f "$BASE" ] && echo "recorded ($(cat "$STATE/deployed.sha" 2>/dev/null || echo unknown))" || echo MISSING)"
say "  files changed:   ${#CHANGED[@]}"; for f in "${CHANGED[@]}"; do say "    ~ $f"; done
say "  files added:     ${#ADDED[@]}";   for f in "${ADDED[@]}"; do say "    + $f"; done
say "  rebuild api and admin_api: $REBUILD"
say "  portal build:    $([ -d "$REL/portal" ] && echo "yes, replaces static/_portal" || echo no)"
say "  widget build:    $([ -d "$REL/widget" ] && echo "yes, added to static/_widget" || echo no)"
say "  database:        at '$DB_REV', release head '$HEAD_REV'"
say "  server-owned, skipped: ${#OWNED[@]}"
[ "${#REMOVED[@]}" -gt 0 ] && { say "  removed from the repo, left on the server (delete by hand if unused):"; for f in "${REMOVED[@]}"; do say "    - $f"; done; }
say "  free disk:       $((FREE_KB / 1024)) MB"

PROBLEMS=()
[ -f "$BASE" ] || PROBLEMS+=("no baseline: run 'release.sh <ref> --baseline' once first")
[ "${#HANDEDIT[@]}" -eq 0 ] || PROBLEMS+=("edited on the server since the last deploy (merge by hand): ${HANDEDIT[*]}")
[ "${#INFRA[@]}" -eq 0 ] || PROBLEMS+=("infra files differ, use the runbook's infra procedure: ${INFRA[*]}")
[ "$DB_REV" = "$HEAD_REV" ] || PROBLEMS+=("database is at '$DB_REV' but the release head is '$HEAD_REV': apply the reviewed offline SQL first (runbook)")
[ "$FREE_KB" -ge "$MIN_FREE_KB" ] || PROBLEMS+=("less than 3 GB free disk")

if [ "$MODE" = baseline ]; then
  [ -f "$BASE" ] && die "a baseline already exists ($BASE); not overwriting"
  : > "$BASE.tmp"
  for f in "${FILES[@]}"; do
    owned "$f" && continue
    [ -f "$APP/$f" ] && printf '%s  %s\n' "$(md5_of "$APP/$f")" "$f" >> "$BASE.tmp"
  done
  mv "$BASE.tmp" "$BASE"
  echo "baseline (server state before the first scripted release)" > "$STATE/deployed.sha"
  say "Baseline recorded: $(wc -l < "$BASE") files in $BASE"
  exit 0
fi

if [ "${#PROBLEMS[@]}" -gt 0 ]; then
  for p in "${PROBLEMS[@]}"; do say "  ! $p"; done
  [ "$MODE" = apply ] && die "not applying"
  exit 0
fi
if [ "$MODE" = plan ]; then
  say "Plan OK. Nothing changed. Rerun with --apply to deploy."
  exit 0
fi
[ "$MODE" = apply ] || die "unknown mode '$MODE'"

# --- Apply ------------------------------------------------------------------

BK="$BACKUPS/release-$SHORT-$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$BK"
say "Backup: $BK"
cp "$BASE" "$BK/manifest.md5"
printf '%s\n' "${CHANGED[@]}" > "$BK/changed.txt"
printf '%s\n' "${ADDED[@]}" > "$BK/added.txt"
if [ "${#CHANGED[@]}" -gt 0 ]; then
  (cd "$APP" && tar -czf "$BK/files.tgz" "${CHANGED[@]}")
fi
[ -d "$REL/portal" ] && tar -czf "$BK/static_portal.tgz" -C "$APP/static" _portal
if [ "$REBUILD" = yes ]; then
  docker tag "$API_IMG:latest" "$API_IMG:pre-$SHORT"
  docker tag "$ADMIN_IMG:latest" "$ADMIN_IMG:pre-$SHORT"
fi

reload_nginx() {
  docker exec fashion_insight_nginx nginx -t >/dev/null 2>&1 && docker exec fashion_insight_nginx nginx -s reload
}

rollback() {
  set +e
  say "ROLLING BACK"
  if [ -f "$BK/files.tgz" ]; then tar -xzf "$BK/files.tgz" -C "$APP"; fi
  while IFS= read -r f; do [ -n "$f" ] && rm -f "$APP/$f"; done < "$BK/added.txt"
  if [ -f "$BK/static_portal.tgz" ]; then
    rm -rf "$APP/static/_portal" && tar -xzf "$BK/static_portal.tgz" -C "$APP/static"
  fi
  if [ "$REBUILD" = yes ]; then
    docker tag "$API_IMG:pre-$SHORT" "$API_IMG:latest"
    docker tag "$ADMIN_IMG:pre-$SHORT" "$ADMIN_IMG:latest"
    "${DC[@]}" up -d --no-deps --no-build api admin_api
  fi
  sleep 5
  reload_nginx
  say "Rolled back to the state before $SHORT. Backup kept in $BK."
  exit 1
}

wait_healthy() {
  local name="$1" i
  for i in $(seq 1 30); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$name" 2>/dev/null)" = healthy ] && return 0
    sleep 4
  done
  return 1
}

expect() {  # expect <status> <url>
  local got
  got="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$2" || true)"
  if [ "$got" = "$1" ]; then say "  ok   $1 $2"; else say "  FAIL $got (want $1) $2"; return 1; fi
}

trap rollback ERR

# Portal first: the new portal works with the old backend, not the reverse.
if [ -d "$REL/portal" ]; then
  say "Portal: replacing static/_portal"
  rsync -a --delete "$REL/portal/" "$APP/static/_portal/"
fi
if [ -d "$REL/widget" ]; then
  say "Widget: adding files to static/_widget"
  rsync -a "$REL/widget/" "$APP/static/_widget/"
fi

say "Copying ${#CHANGED[@]} changed and ${#ADDED[@]} new files"
for f in "${CHANGED[@]}" "${ADDED[@]}"; do
  mkdir -p "$APP/$(dirname "$f")"
  cp "$REL/backend/$f" "$APP/$f"
done

if [ "$REBUILD" = yes ]; then
  say "Building api and admin_api"
  "${DC[@]}" build api admin_api
  say "Import check in a throwaway container"
  "${DC[@]}" run --rm --no-deps api python -c "import app.main" >/dev/null
  say "Restarting api and admin_api"
  "${DC[@]}" up -d --no-deps --no-build api admin_api
  wait_healthy fashion_insight_api || { say "api not healthy"; false; }
  wait_healthy fashion_insight_admin || { say "admin_api not healthy"; false; }
fi
# nginx resolves the api address only at start or reload (HANDOFF section 5).
reload_nginx
# `nginx -s reload` returns before the new workers run; until then the old
# workers still use the old api address and answer 502. Release e02223a
# rolled back on exactly that. Wait up to 30 s for health through nginx.
for _ in $(seq 15); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 https://api.magicmirror.live/api/v1/health/ || true)" = 200 ] && break
  sleep 2
done

say "Smoke test"
expect 200 https://api.magicmirror.live/api/v1/health/
expect 401 https://api.magicmirror.live/api/v1/b2b/platform/me
expect 200 https://portal.magicmirror.live/
expect 200 https://shop.magicmirror.live/
# CORS_ORIGINS comes from the server .env. A settings parser change can read it
# differently without any error, and the portal then cannot call the API.
hdrs="$(curl -s -o /dev/null -D - --max-time 15 -X OPTIONS \
  -H "Origin: https://portal.magicmirror.live" \
  -H "Access-Control-Request-Method: GET" \
  -H "Access-Control-Request-Headers: authorization" \
  https://api.magicmirror.live/api/v1/b2b/portal/me | tr -d '\r' | tr '[:upper:]' '[:lower:]' || true)"
case "$hdrs" in
  *"access-control-allow-origin: https://portal.magicmirror.live"*) say "  ok   API allows the portal origin (CORS)" ;;
  *) say "  FAIL API does not allow the portal origin (CORS)"; false ;;
esac
if [ -d "$REL/portal" ]; then
  bundle="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$REL/portal/index.html" | head -1)"
  # Download first, then search: `curl | grep -q` fails under pipefail
  # because grep exits at the first match and curl gets a write error (23).
  page="$(curl -s --max-time 15 https://portal.magicmirror.live/ || true)"
  case "$page" in
    *"$bundle"*) say "  ok   portal serves $bundle" ;;
    *) say "  FAIL portal does not serve $bundle"; false ;;
  esac
  # A page that loads is not enough: the bundle must call the production API.
  js="$(curl -s --max-time 15 "https://portal.magicmirror.live/$bundle" || true)"
  case "$js" in
    *"https://api.magicmirror.live/api/v1/b2b/portal"*) say "  ok   portal bundle calls api.magicmirror.live" ;;
    *) say "  FAIL portal bundle does not call the production API"; false ;;
  esac
fi

trap - ERR

# Record what is now deployed.
for f in "${CHANGED[@]}" "${ADDED[@]}"; do
  awk -v p="$f" '$2 != p' "$BASE" > "$BASE.tmp"
  printf '%s  %s\n' "$(md5_of "$APP/$f")" "$f" >> "$BASE.tmp"
  mv "$BASE.tmp" "$BASE"
done
echo "$SHA" > "$STATE/deployed.sha"
printf '%s %s ok\n' "$(date -u +%FT%TZ)" "$SHA" >> "$STATE/history.log"
if [ "$REBUILD" = yes ]; then
  say "Deployed $SHORT. Backup: $BK. Old images kept as :pre-$SHORT."
else
  say "Deployed $SHORT. Backup: $BK. No images rebuilt."
fi
