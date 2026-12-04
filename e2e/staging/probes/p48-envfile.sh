#!/usr/bin/env bash
# P48-envfile (security review B1; plan docs/plans/studio-staging.md §6.1 T6). Run by `tester` 2026-12-04.
# Claim: a wrangler call written as the deploy action writes it (`env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler
#   ... --env <t> --env-file /dev/null`) reads no dotenv file from its working directory, so a committed
#   `.env.staging` (or `.env`, `.env.<env>.local`) that sets CLOUDFLARE_API_BASE_URL cannot send the token elsewhere.
# Control (the attack path): the same call without --env-file, with CLOUDFLARE_API_BASE_URL unset in the process
#   (as in the action), sends its request to the host the dotenv file names.
# Source read: wrangler 4.170.0 wrangler-dist/cli.js, global yargs check (~:215158): `args["env-file"] ??
#   getDefaultEnvFiles(args.env)` = .env, .env.local, .env.<env>, .env.<env>.local; loadDotEnv merges them under
#   process.env (process values win).
# Sanity rows: with --env-file /dev/null and the API base set in the process, the call still reaches that base (the
#   flag is accepted and changes nothing else); with the base set in the process and no --env-file, the file loses.
#
# LOCAL ONLY. Every wrangler call runs under `sandbox-exec` with all outbound connections denied except loopback (the
# sandbox is checked first: a connect to 192.0.2.1 must give EPERM, the loopback stub must answer). Stub A and stub B
# are 127.0.0.1 listeners from lib.sh (method + path only). Fake token and account id. The scratch copy is made by
# lib.sh copy_source (rsync with the secrets-file excludes, PROBE_SOURCE=worktree) or `git archive`; the dotenv
# fixtures are written into the scratch copy only, with synthetic content (one line naming stub B), and removed after
# each call. Nothing is installed: the studio's own ./node_modules/.bin/wrangler is run with its cwd in the copy.
#
# Usage: PROBE_ROOT=<abs dir outside studio/, e.g. ../cimelia-scratch/p48> [PROBE_SOURCE=worktree] \
#          bash e2e/staging/probes/p48-envfile.sh        (from the studio root)
# Evidence: e2e/.tmp/probes/p48/   Verdict: the last line is "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p48
APP="$PROBE_ROOT/p48/app"; HOMEDIR="$PROBE_ROOT/p48/home"; WLOG="$PROBE_ROOT/p48/wrangler-logs"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }

command -v sandbox-exec > /dev/null || { log "REFUSED: sandbox-exec is missing; it blocks every non-loopback connection"; exit 2; }
SB='(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))'
WR="$STUDIO/node_modules/.bin/wrangler"
[ -x "$WR" ] || { log "REFUSED: $WR missing (this probe installs nothing)"; exit 2; }

start_stub
A_URL="$CLOUDFLARE_API_BASE_URL"; A_LOG="$STUB_LOG"; A_PID="$STUB_PID"
unset CLOUDFLARE_API_BASE_URL CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
B_LOG="$EVID/stub-b.log"; rm -f "$B_LOG" "$B_LOG.port"
node "$PROBE_ROOT/stub-api.mjs" "$B_LOG" & B_PID=$!
for _ in $(seq 50); do [ -s "$B_LOG.port" ] && break; sleep 0.1; done
B_URL="http://127.0.0.1:$(cat "$B_LOG.port")/client/v4"; touch "$B_LOG"
trap 'kill "$A_PID" "$B_PID" 2>/dev/null; rm -f "$APP"/.env*' EXIT
case "$A_URL $B_URL" in "http://127.0.0.1:"*" http://127.0.0.1:"*) ;; *) log "REFUSED: a stub is not on 127.0.0.1"; exit 2;; esac
[ "$A_URL" != "$B_URL" ] || { log "REFUSED: stubs A and B share a port"; exit 2; }

log "# P48-envfile run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP"
log "wrangler $("$WR" --version 2>/dev/null | tail -1) (studio's node_modules, run with cwd in the copy)"
log "stub A $A_URL | stub B (named only by the dotenv fixtures) $B_URL"
log "copy: $(copy_source "$APP")"
inside "$APP" "$PROBE_ROOT" && ! inside "$APP" "$STUDIO" || { log "REFUSED: $APP is not under PROBE_ROOT or is inside studio/"; exit 2; }
mkdir -p "$HOMEDIR" "$WLOG"
n_env=$(ls -A "$APP" | grep -c '^\.env' || true)
check "$([ "$n_env" = 0 ] && echo 0 || echo 1)" "the copy holds no dotenv file before the fixtures ($n_env)"

log "## sandbox self-check"
e=$(sandbox-exec -p "$SB" node -e 'const s=require("net").connect(9,"192.0.2.1");s.setTimeout(3000);s.on("error",e=>{console.log(e.code);process.exit(0)});s.on("timeout",()=>{console.log("timeout");process.exit(0)});s.on("connect",()=>{console.log("connected");process.exit(0)})')
check "$([ "$e" = EPERM ] && echo 0 || echo 1)" "a connect to 192.0.2.1:9 inside the sandbox is denied (got $e)"
: > "$A_LOG"
r=$(sandbox-exec -p "$SB" node -e 'fetch(process.argv[1]+"/user/tokens/verify").then(r=>console.log(r.status),e=>console.log("error "+e.cause?.code))' "$A_URL")
check "$([ "$r" = 200 ] && [ -s "$A_LOG" ] && echo 0 || echo 1)" "the loopback stub answers inside the sandbox (got $r)"

# run <label> <fixture file name or -> <A|unset> <wrangler args...>: one sandboxed call from the copy.
# Sets R_EXIT, R_A, R_B (requests seen by each stub), R_ERR (first error line).
N=0
run(){
  local label="$1" fixture="$2" base="$3"; shift 3; N=$((N+1)); local f="$EVID/$(printf '%02d' $N).log"
  rm -f "$APP"/.env*
  [ "$fixture" = - ] || printf 'CLOUDFLARE_API_BASE_URL=%s\n' "$B_URL" > "$APP/$fixture"
  : > "$A_LOG"; : > "$B_LOG"
  local -a basev=(); [ "$base" = A ] && basev=("CLOUDFLARE_API_BASE_URL=$A_URL")
  ( cd "$APP" && sandbox-exec -p "$SB" env -u CLOUDFLARE_ENV -u CLOUDFLARE_API_BASE_URL -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_ACCOUNT_ID \
      HOME="$HOMEDIR" XDG_CONFIG_HOME="$HOMEDIR/.config" WRANGLER_LOG_PATH="$WLOG" WRANGLER_SEND_METRICS=false CI=1 \
      CLOUDFLARE_API_TOKEN=fake-probe-token CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000 ${basev[@]+"${basev[@]}"} \
      "$WR" "$@" ) > "$f" 2>&1 < /dev/null
  R_EXIT=$?
  rm -f "$APP"/.env*
  R_A=$(grep -c . "$A_LOG" || true); R_B=$(grep -c . "$B_LOG" || true)
  R_ERR=$(strip < "$f" | grep -m1 -E 'ERROR|Unknown argument|ENOTFOUND|EPERM|fetch failed|code: ' | cut -c1-150)
  log "[$N] $label | fixture ${fixture} | process API base ${base} | wrangler $* | exit=$R_EXIT | stub A ${R_A} req $(sort -u "$A_LOG" | head -2 | tr '\n' ' ')| stub B ${R_B} req $(sort -u "$B_LOG" | head -2 | tr '\n' ' ')| ${R_ERR}"
}
no_arg_error(){ ! strip < "$EVID/$(printf '%02d' $N).log" | grep -qE 'Unknown argument|Not enough arguments|is not a file'; }

CTRL=""
for row in ".env.staging|secret list --env staging --env-file /dev/null --format json" \
           ".env|deployments list --env production --env-file /dev/null --json" \
           ".env.production.local|d1 migrations list cimelia-inventory --remote --env production --env-file /dev/null"; do
  fx="${row%%|*}"; IFS=' ' read -r -a fixed <<< "${row#*|}"
  ctrl=(); for a in "${fixed[@]}"; do [ "$a" = --env-file ] && skip=1 && continue; [ "${skip:-0}" = 1 ] && skip=0 && continue; ctrl+=("$a"); done
  log "## $fx"
  run "control (no --env-file)" "$fx" unset "${ctrl[@]}"
  CTRL="$CTRL; $fx: stub B got $R_B request(s), exit $R_EXIT"
  check "$([ "$R_B" -gt 0 ] && echo 0 || echo 1)" "control: without --env-file the call goes to the host $fx names (attack path; $R_B request(s) on stub B)"
  run "fixed (as the action)" "$fx" unset "${fixed[@]}"
  check "$([ "$R_B" = 0 ] && [ "$R_A" = 0 ] && echo 0 || echo 1)" "with --env-file /dev/null stub B gets no request ($R_B) and the call goes nowhere local ($R_A on A)"
  check "$(no_arg_error && echo 0 || echo 1)" "with --env-file /dev/null wrangler accepts the arguments (no argument error; exit $R_EXIT: ${R_ERR:-none})"
done

log "## sanity"
run "flag with the API base in the process" - A secret list --env staging --env-file /dev/null --format json
check "$([ "$R_B" = 0 ] && grep -q '/workers/scripts/cimelia-inventory-staging/secrets' "$A_LOG" && echo 0 || echo 1)" "--env-file /dev/null changes nothing else: the call reaches stub A at scripts/cimelia-inventory-staging/secrets"
run "file vs process value, no flag" .env.staging A secret list --env staging --format json
check "$([ "$R_B" = 0 ] && [ "$R_A" -gt 0 ] && echo 0 || echo 1)" "a process CLOUDFLARE_API_BASE_URL wins over the file (why the action is exposed only while the variable is unset)"

n_env=$(ls -A "$APP" | grep -c '^\.env' || true)
check "$([ "$n_env" = 0 ] && echo 0 || echo 1)" "no dotenv fixture is left in the copy ($n_env)"
log "CONTROL${CTRL}"
if [ "$FAILS" = 0 ]; then log "VERDICT PASS"; exit 0; else log "VERDICT FAIL ($FAILS checks)"; exit 1; fi
