#!/usr/bin/env bash
# P5, P5b and P20b (secrets and D1 part) (plan docs/plans/studio-staging.md §6.1 T6, §7.1; by hand in 0b and 0d).
# Claims:
#   P5   : `d1 migrations apply` and `secret put` read the source wrangler.jsonc plus --env, not the build; a database
#          that is not in the chosen environment exits 1 with nothing applied.
#   P5b  : `secret list --env <t>` and `d1 migrations list <db> --env <t>` resolve the same Worker and database as P5,
#          with or without a build in place; a wrong pair exits 1 with no API call; CLOUDFLARE_ENV=staging with no
#          --env steers `secret list` to staging.
#   P20b : `secret put/list --env production` target cimelia-inventory, `--env staging` cimelia-inventory-staging, no
#          --env the top level (cimelia-inventory); `d1 migrations apply cimelia-inventory --local --env production` works.
# Near misses: `--env Staging` (wrong case) exits 1 with no API call; the D1 names swapped between environments exit 1.
# Every case runs with no build, a staging build and a production build in place; "follows the build" would show as
# a "Using redirected" line or a different Worker/database, and must not happen.
# LOCAL ONLY: --remote calls go to the 127.0.0.1 stub (fake token), `secret put` sends a fixed dummy string to the stub,
# --local calls persist under PROBE_ROOT.
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] \
#          bash e2e/staging/probes/p5-secrets-d1.sh        (from the studio root)
# Evidence: e2e/.tmp/probes/p5/   Verdict: the last lines are "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p5
ROOT="$PROBE_ROOT/p5"; APP="$ROOT/app"; ART="$ROOT/artifacts"; D1="$ROOT/d1"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }
start_stub; trap stop_stub EXIT

log "# P5/P5b/P20b run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP"
log "copy: $(copy_source "$APP")"
install_deps "$APP" || { log "FAIL install (see install log)"; exit 1; }
WR="$APP/node_modules/.bin/wrangler"; log "wrangler $("$WR" --version 2>/dev/null | tail -1)"
d=$(dirname "$APP"); while [ "$d" != / ]; do [ -d "$d/.wrangler/deploy" ] && { log "FAIL $d/.wrangler/deploy exists above the copy"; exit 1; }; d=$(dirname "$d"); done
# Expected D1 ids come from the copy's source config (the independent source of truth).
read -r PID SID < <(node -e '
const s=require("fs").readFileSync(process.argv[1],"utf8");
const id=(blk)=>{const m=blk.match(/"database_id":\s*"([^"]+)"/);return m&&m[1]};
const st=s.indexOf("\"staging\":"), pr=s.indexOf("\"production\":");
console.log(id(s.slice(pr, st)), id(s.slice(st)))' "$APP/wrangler.jsonc")
log "source config: production D1 id $PID, staging D1 id $SID"

for T in staging production; do
  build_env "$APP" "$T" p5 || { log "FAIL build $T"; exit 1; }
  rm -rf "$ART/$T"; mkdir -p "$ART/$T/.wrangler"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$APP/build" "$ART/$T/"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$APP/.wrangler/deploy" "$ART/$T/.wrangler/"
done
place(){ rm -rf "$APP/build" "$APP/.wrangler/deploy"; [ "$1" = none ] && return
  mkdir -p "$APP/.wrangler"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$ART/$1/build" "$APP/"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$ART/$1/.wrangler/deploy" "$APP/.wrangler/"; }

# wx <CLOUDFLARE_ENV value or -> <wrangler args...>: like lib.sh w(), but may set CLOUDFLARE_ENV for one call.
wx(){
  case "${CLOUDFLARE_API_BASE_URL:-}" in http://127.0.0.1:*) ;; *) echo "REFUSED: API base is not a 127.0.0.1 stub" >&2; return 2;; esac
  inside "$(pwd -P)" "$STUDIO" && { echo "REFUSED: wrangler cwd is inside studio/" >&2; return 2; }
  local e="$1"; shift
  if [ "$e" = - ]; then env -u CLOUDFLARE_ENV "$WR" "$@"; else env CLOUDFLARE_ENV="$e" "$WR" "$@"; fi
}
# run <build> <label> <cf-env or -> <wrangler args...>: sets R_EXIT, R_TARGET (Worker or D1 id the stub saw), R_RED.
N=0
run(){
  local b="$1" label="$2" e="$3"; shift 3; N=$((N+1)); local f="$EVID/$(printf '%03d' $N)-$b.log"; : > "$STUB_LOG"
  if [ "$1" = secret ] && [ "$2" = put ]; then
    ( cd "$APP" && printf 'p5-probe-dummy-not-a-secret' | wx "$e" "$@" ) > "$f" 2>&1
  else ( cd "$APP" && wx "$e" "$@" ) > "$f" 2>&1 < /dev/null; fi
  R_EXIT=$?
  R_TARGET=$(sed -E 's/\?.*//' "$STUB_LOG" | sed -nE 's#.*/workers/scripts/([^/]+)/secrets.*#worker:\1#p; s#.*/d1/database/([^/]+)/.*#d1:\1#p' | sort -u | tr '\n' ' ' | sed 's/ $//')
  R_RED=$(strip < "$f" | grep -c 'Using redirected')
  R_LOCAL=$(strip < "$f" | grep -m1 -oE '(Executing on local database|Couldn.t find a D1 DB with the name or binding) [^ ]+( \([^)]*\))?' )
  local err; err=$(strip < "$f" | grep -m1 -E 'Couldn.t find|No environment|does not match' | cut -c1-140)
  log "[$b] $label | exit=$R_EXIT | stub: ${R_TARGET:--} | redirect=$R_RED | ${R_LOCAL:-} ${err:+| $err}"
}
# expect <exit 0|1> <target: worker:<name> | d1:<id> | none | -> [note]; also: never follows the build.
expect(){ local ok=0
  if [ "$1" = 0 ]; then [ $R_EXIT = 0 ] || ok=1; else [ $R_EXIT != 0 ] || ok=1; fi
  case "$2" in -) ;; none) [ -z "$R_TARGET" ] || ok=1;; *) [ "$R_TARGET" = "$2" ] || ok=1;; esac
  [ "$R_RED" = 0 ] || ok=1
  check $ok "    exit $([ "$1" = 0 ] && echo 0 || echo '!=0'), $([ "$2" = none ] && echo 'no API call' || echo "target $2"), no redirect${3:+ ($3)}"; }

S=cimelia-inventory-staging; P=cimelia-inventory
for B in none staging production; do
  log ""; log "## build in place: $B"; place "$B"
  # secret list (P5b, P20b): the stub answers 400, so exit != 0 is expected; the Worker named is the result.
  run $B "secret list --env staging" - secret list --env staging;            expect 1 "worker:$S"
  run $B "secret list --env production" - secret list --env production;      expect 1 "worker:$P"
  run $B "secret list (no --env)" - secret list;                             expect 1 "worker:$P" "top level = production"
  run $B "CLOUDFLARE_ENV=staging secret list" staging secret list;           expect 1 "worker:$S" "the env var steers it"
  run $B "CLOUDFLARE_ENV=production secret list" production secret list;     expect 1 "worker:$P"
  run $B "secret list --env Staging (near miss)" - secret list --env Staging; expect 1 none
  # secret put (P5, P20b): a fixed dummy string on stdin, sent only to the stub.
  run $B "secret put --env staging" - secret put BETTER_AUTH_SECRET --env staging;       expect 1 "worker:$S"
  run $B "secret put --env production" - secret put BETTER_AUTH_SECRET --env production; expect 1 "worker:$P"
  run $B "secret put (no --env)" - secret put BETTER_AUTH_SECRET;                        expect 1 "worker:$P"
  run $B "CLOUDFLARE_ENV=staging secret put" staging secret put BETTER_AUTH_SECRET;      expect 1 "worker:$S"
  run $B "secret put --env Staging (near miss)" - secret put BETTER_AUTH_SECRET --env Staging; expect 1 none
  # d1 migrations list --remote (P5b)
  run $B "d1 migrations list cimelia-studio-staging --remote --env staging" - d1 migrations list cimelia-studio-staging --remote --env staging; expect 1 "d1:$SID"
  run $B "d1 migrations list cimelia-inventory --remote --env production" - d1 migrations list cimelia-inventory --remote --env production;    expect 1 "d1:$PID"
  run $B "d1 migrations list DB --remote --env staging (binding name)" - d1 migrations list DB --remote --env staging;                         expect 1 "d1:$SID"
  run $B "d1 migrations list cimelia-inventory --remote (no --env)" - d1 migrations list cimelia-inventory --remote;                           expect 1 "d1:$PID"
  run $B "CLOUDFLARE_ENV=staging d1 migrations list cimelia-studio-staging --remote" staging d1 migrations list cimelia-studio-staging --remote; expect 1 "d1:$SID"
  run $B "d1 migrations list cimelia-inventory --remote --env staging (swapped)" - d1 migrations list cimelia-inventory --remote --env staging;   expect 1 none
  run $B "d1 migrations list cimelia-studio-staging --remote --env production (swapped)" - d1 migrations list cimelia-studio-staging --remote --env production; expect 1 none
  run $B "d1 migrations list cimelia-studio-staging --remote (no --env)" - d1 migrations list cimelia-studio-staging --remote; expect 1 none
  # d1 migrations apply/list --local (P5, P20b): a fresh persist dir per case.
  for c in "0|cimelia-inventory --env production" "0|cimelia-inventory" "0|cimelia-studio-staging --env staging" "1|cimelia-studio-staging --env production" "1|cimelia-inventory --env staging" "0|CF=staging cimelia-studio-staging" "1|CF=staging cimelia-inventory"; do
    want="${c%%|*}"; a="${c#*|}"; e=-; case "$a" in CF=*) e="${a%% *}"; e="${e#CF=}"; a="${a#* }";; esac
    pd="$D1/$B-$(echo "$e $a" | tr -c 'A-Za-z0-9\n' '_')"; rm -rf "$pd"
    # shellcheck disable=SC2086
    run $B "$([ $e = - ] || echo "CLOUDFLARE_ENV=$e ")d1 migrations apply $a --local" "$e" d1 migrations apply $a --local --persist-to "$pd"
    if [ "$want" = 0 ]; then
      db="${a%% *}"; [ "$e" = staging ] || [[ "$a" == *"--env staging"* ]] && id=$SID || id=$PID
      expect 0 none "local only"; case "$R_LOCAL" in "Executing on local database $db ($id)") check 0 "    applied to $db ($id)";; *) check 1 "    applied to $db ($id), got: ${R_LOCAL:-nothing}";; esac
    else expect 1 none "nothing applied"; fi
  done
  run $B "d1 migrations list cimelia-studio-staging --local --env staging" - d1 migrations list cimelia-studio-staging --local --env staging --persist-to "$D1/$B-list"; expect 0 none
  run $B "d1 migrations list cimelia-inventory --local --env production" - d1 migrations list cimelia-inventory --local --env production --persist-to "$D1/$B-list"; expect 0 none
done

log ""
[ $FAILS = 0 ] && log "VERDICT PASS" || log "VERDICT FAIL ($FAILS checks)"
log "done $(date -u +%FT%TZ)"
exit $([ $FAILS = 0 ] && echo 0 || echo 1)
