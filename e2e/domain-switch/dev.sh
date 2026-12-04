#!/usr/bin/env bash
# LOCAL SMOKE ONLY. Starts the dev server for rows L1–L8 on :5281 with the e2e config.
# Usage: e2e/domain-switch/dev.sh [REDIRECT_HOSTS]   where REDIRECT_HOSTS is "" or 127.0.0.1
# The auth secret is a throwaway made once here in e2e/.tmp/ (git-ignored) and kept, so sessions survive a
# restart (row L6 restarts the server). It is never printed.
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT=5281
mkdir -p e2e/.tmp
SECRET_FILE=e2e/.tmp/domain-switch-auth-secret
[ -s "$SECRET_FILE" ] || (umask 077; openssl rand -hex 32 > "$SECRET_FILE")
case "${1-}" in ""|127.0.0.1) ;; *) echo "REDIRECT_HOSTS must be empty or 127.0.0.1" >&2; exit 1;; esac
export BETTER_AUTH_SECRET="$(cat "$SECRET_FILE")"
export APP_ENV=production   # plan studio-staging §3.4: required; this harness is production mode (also row L5 there)
export BETTER_AUTH_URL="http://localhost:$PORT"
export AUTH_EXTRA_ORIGINS=""
export REDIRECT_HOSTS="${1-}"
# Called from ./node_modules/.bin, never through `pnpm exec` (pnpm 11 reinstalls first, P34), as e2e/staging/dev.sh.
[ -x node_modules/.bin/react-router ] && [ -x node_modules/.bin/wrangler ] || { echo "node_modules/.bin is missing; this script never installs" >&2; exit 1; }
# Local D1 for this harness only (same migrations as every environment), into the vite config's persistState path.
# Without it sign-up answers 500 "no such table: user" (smoke run 2026-12-04, note R1). CLOUDFLARE_ENV is dropped:
# the e2e config has no environments (P5b). --env-file /dev/null goes after the positionals (B1, P48b).
env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler d1 migrations apply cimelia-inventory --local \
  -c e2e/domain-switch/wrangler.jsonc --persist-to e2e/.tmp/domain-switch-state --env-file /dev/null
exec ./node_modules/.bin/react-router dev . --config e2e/domain-switch/vite.config.ts --port "$PORT" --strictPort --host 127.0.0.1
