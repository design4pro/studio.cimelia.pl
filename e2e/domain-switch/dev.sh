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
export BETTER_AUTH_URL="http://localhost:$PORT"
export AUTH_EXTRA_ORIGINS=""
export REDIRECT_HOSTS="${1-}"
exec pnpm exec react-router dev . --config e2e/domain-switch/vite.config.ts --port "$PORT" --strictPort --host 127.0.0.1
