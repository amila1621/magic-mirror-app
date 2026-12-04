#!/usr/bin/env bash
# Calls one B2B admin cron route on the local admin_api (127.0.0.1:8001).
# Usage: b2b_cron.sh cleanup | usage-rollup | nightly-sync | tagging-poll
# The admin key is read from the app's .env and passed to curl through a
# file descriptor, so it never appears in the process list or the log.
set -euo pipefail

APP_DIR=/home/fashion-insight-app
case "${1:-}" in
  cleanup|usage-rollup|nightly-sync|tagging-poll) route="$1" ;;
  *) echo "usage: $0 cleanup|usage-rollup|nightly-sync|tagging-poll" >&2; exit 2 ;;
esac

key="$(grep -m1 '^ADMIN_SECRET_KEY=' "$APP_DIR/.env" | cut -d= -f2- | tr -d '"'"'"'')"
if [ -z "$key" ]; then
  echo "$(date -u +%FT%TZ) $route: ADMIN_SECRET_KEY missing" >&2
  exit 1
fi

body="$(curl -fsS --max-time 900 -X POST \
  -H @<(printf 'X-Admin-Key: %s\n' "$key") \
  "http://127.0.0.1:8001/admin/b2b/cron/$route")"
echo "$(date -u +%FT%TZ) $route: $body"
