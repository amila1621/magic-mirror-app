#!/usr/bin/env bash
# Build a release from a merged commit and run it on the server (P6-02).
#
#   deploy/release.sh <git-ref> [--portal] [--widget] [--apply | --baseline]
#
# Without --apply it only prints the plan: which files change, whether the
# images are rebuilt, the database check, and anything blocking. Nothing on
# the server changes. Read the plan, then rerun with --apply.
#
#   --portal    include a portal build (replaces static/_portal)
#   --widget    include a widget build (adds files to static/_widget)
#   --apply     deploy: backup, copy, rebuild, smoke test, roll back on failure
#   --baseline  once, before the first release: record the server's current
#               files as "last deployed"
#
# The release is built from git (git archive / a clean worktree), never from
# the working tree, and the commit must be on origin/main. Server steps are
# in deploy/server/apply.sh (taken from the same commit). Runbook:
# deploy/runbooks/b2b-deploy.md.
set -euo pipefail

HOST="${DEPLOY_HOST:-}"
[ -n "$HOST" ] || { echo "Set DEPLOY_HOST to the server login, e.g. DEPLOY_HOST=user@host" >&2; exit 2; }
REMOTE_ROOT=/home/fashion-insight-releases

REF="${1:-}"
[ -n "$REF" ] && [ "${REF#-}" = "$REF" ] || { sed -n '2,20p' "$0"; exit 2; }
shift
MODE=plan PORTAL=no WIDGET=no
for arg in "$@"; do
  case "$arg" in
    --portal) PORTAL=yes ;;
    --widget) WIDGET=yes ;;
    --apply) MODE=apply ;;
    --baseline) MODE=baseline ;;
    *) echo "unknown option $arg" >&2; exit 2 ;;
  esac
done

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
git fetch -q origin
SHA="$(git rev-parse --verify "$REF^{commit}")"
SHORT="${SHA:0:7}"
# Every mode, plan included, runs this commit's apply.sh as root on the
# server, so only reviewed, merged code is allowed.
git merge-base --is-ancestor "$SHA" origin/main \
  || { echo "STOP: $SHORT is not on origin/main. Release merged code only." >&2; exit 1; }

WORK="$(mktemp -d)"
cleanup() {
  git worktree remove --force "$WORK/wt" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT
OUT="$WORK/release"
mkdir -p "$OUT/backend"
echo "$SHA" > "$OUT/SHA"

# Backend: only the files the server runs. Tests, docs and scripts stay out.
git archive "$SHA" -- \
  backend-python/app backend-python/admin_api backend-python/migrations \
  backend-python/seed_data backend-python/alembic.ini backend-python/requirements.txt \
  backend-python/Dockerfile backend-python/Dockerfile.admin backend-python/.dockerignore \
  backend-python/nginx.conf backend-python/docker-compose.lightsail.yml \
  | tar -x -C "$WORK"
cp -a "$WORK/backend-python/." "$OUT/backend/"
find "$OUT/backend" -name '*.md' -delete
git show "$SHA:deploy/server/apply.sh" > "$OUT/apply.sh"

if [ "$PORTAL" = yes ] || [ "$WIDGET" = yes ]; then
  git worktree add --detach -q "$WORK/wt" "$SHA"
fi
if [ "$PORTAL" = yes ]; then
  echo "Building the portal at $SHORT"
  (cd "$WORK/wt/portal" && npm ci --no-audit --no-fund --silent && npm run build --silent)
  # The portal must call the production API (portal/.env.production);
  # a build without it calls /api/... on its own host and the CSP blocks it.
  grep -qr "https://api.magicmirror.live/api/v1/b2b/portal" "$WORK/wt/portal/dist/assets" \
    || { echo "STOP: the portal build does not use the production API base (portal/.env.production)." >&2; exit 1; }
  cp -a "$WORK/wt/portal/dist" "$OUT/portal"
fi
if [ "$WIDGET" = yes ]; then
  echo "Building the widget at $SHORT"
  (cd "$WORK/wt/widget" && npm ci --no-audit --no-fund --silent && npm run build --silent)
  cp -a "$WORK/wt/widget/dist" "$OUT/widget"
fi

TARBALL="$WORK/release-$SHORT.tgz"
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$TARBALL" -C "$WORK" release
echo "Release $SHORT: $(du -h "$TARBALL" | cut -f1)"

DEST="$REMOTE_ROOT/$SHORT-$(date -u +%Y%m%d-%H%M%S)"
ssh "$HOST" "mkdir -p '$DEST'"
scp -q "$TARBALL" "$HOST:$DEST/release.tgz"
ssh "$HOST" "tar -xzf '$DEST/release.tgz' -C '$DEST' && bash '$DEST/release/apply.sh' $MODE"
