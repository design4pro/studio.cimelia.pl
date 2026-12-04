#!/usr/bin/env bash
# LOCAL SMOKE ONLY (plan docs/plans/studio-staging.md §6.3, rows L1 to L9). Starts the local Access stub on
# 127.0.0.1:5185 and the staging-mode dev server on 127.0.0.1:5184 (canonical origin http://localhost:5184), with
# e2e/staging/wrangler.jsonc and e2e/staging/vite.config.ts. Stops the stub when the server exits.
# Usage (from the studio root or anywhere): bash e2e/staging/dev.sh
#
# - The auth secret is a throwaway made once in e2e/.tmp/ (git-ignored) and kept, so sessions survive a restart.
#   It is never printed. No secrets file of the app is read: this config folder has none (see wrangler.jsonc).
# - Binaries are called from ./node_modules/.bin, never through `pnpm exec` (pnpm 11 reinstalls first, P34).
# - CLOUDFLARE_ENV is unset: the e2e config has no environments, and the shell's value would act as --env (P5b).
set -euo pipefail
cd "$(dirname "$0")/../.."
APP_PORT=5184
STUB_PORT=5185
AUD=e2e-staging-aud-0000
for p in "$APP_PORT" "$STUB_PORT"; do
  if lsof -ti "tcp:$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $p is busy; stop what holds it first" >&2; exit 1; fi
done
[ -x node_modules/.bin/react-router ] && [ -x node_modules/.bin/wrangler ] || { echo "node_modules/.bin is missing; this script never installs" >&2; exit 1; }

mkdir -p e2e/.tmp
SECRET_FILE=e2e/.tmp/staging-auth-secret
[ -s "$SECRET_FILE" ] || (umask 077; openssl rand -hex 32 > "$SECRET_FILE")
unset CLOUDFLARE_ENV
export BETTER_AUTH_SECRET="$(cat "$SECRET_FILE")"
export APP_ENV=staging
export BETTER_AUTH_URL="http://localhost:$APP_PORT"
export AUTH_EXTRA_ORIGINS=""
export REDIRECT_HOSTS=""
export ACCESS_TEAM_DOMAIN="127.0.0.1:$STUB_PORT"
export ACCESS_AUD="$AUD"

STUB_PORT="$STUB_PORT" ACCESS_AUD="$AUD" node e2e/staging/access-stub.mjs &
STUB_PID=$!
trap 'kill "$STUB_PID" 2>/dev/null || true' EXIT INT TERM
for _ in $(seq 50); do curl -s -o /dev/null --max-time 1 "http://127.0.0.1:$STUB_PORT/stats" && break; sleep 0.1; done
curl -s -o /dev/null --max-time 1 "http://127.0.0.1:$STUB_PORT/stats" || { echo "access stub did not start" >&2; exit 1; }

# Local D1 for this harness only (same migrations as every environment).
./node_modules/.bin/wrangler d1 migrations apply cimelia-studio-staging --local \
  -c e2e/staging/wrangler.jsonc --persist-to e2e/.tmp/staging-state

./node_modules/.bin/react-router dev . --config e2e/staging/vite.config.ts --port "$APP_PORT" --strictPort --host 127.0.0.1
