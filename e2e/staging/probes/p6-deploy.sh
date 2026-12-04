#!/usr/bin/env bash
# P6, P20b (deploy part) and P20c (plan docs/plans/studio-staging.md §6.1 T6, §7.1; first run by hand in 0b and 0d).
# Claims:
#   P6   : after a build with no target, `deploy --env staging` deploys what was built; after a staging build,
#          `--env production` exits 1.
#   P20b : on a production build `deploy --env staging` exits 1 (and the mirror case); a matching --env or no --env
#          deploys the built Worker.
#   P20c : `versions upload --dry-run` follows the redirect (name, bindings, vars) and refuses a target mismatch;
#          `versions deploy <id>@100% --yes --dry-run` refuses a mismatch before any API call and otherwise names
#          the built Worker; each upload writes a `version-upload` line (version_id null in a dry run).
# Matrix: each build (staging, production, plain = no target, none = no build/) x each flag form (no --env,
#   --env staging, --env production, CLOUDFLARE_ENV=staging and CLOUDFLARE_ENV=production with no --env) x
#   (deploy --dry-run, versions upload --dry-run, versions deploy --dry-run). The stub records which Worker
#   `versions deploy` names; the output file records which Worker deploy/upload name.
# LOCAL ONLY: every call is --dry-run; the API base is a 127.0.0.1 stub (lib.sh) with a fake token.
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] \
#          bash e2e/staging/probes/p6-deploy.sh        (from the studio root)
# Evidence: e2e/.tmp/probes/p6/   Verdict: the last lines are "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p6
ROOT="$PROBE_ROOT/p6"; APP="$ROOT/app"; ART="$ROOT/artifacts"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }
start_stub; trap stop_stub EXIT

log "# P6/P20b/P20c run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP"
log "copy: $(copy_source "$APP")"
install_deps "$APP" || { log "FAIL install (see install log)"; exit 1; }
WR="$APP/node_modules/.bin/wrangler"; log "wrangler $("$WR" --version 2>/dev/null | tail -1)"
d=$(dirname "$APP"); while [ "$d" != / ]; do [ -d "$d/.wrangler/deploy" ] && { log "FAIL $d/.wrangler/deploy exists above the copy (P47 3b would change the results)"; exit 1; }; d=$(dirname "$d"); done

# Build each target once and keep it as an artifact (build/ + the redirect).
for T in staging production plain; do
  ( cd "$APP" && rm -rf build .wrangler/deploy && if [ $T = plain ]; then env -u CLOUDFLARE_ENV ./node_modules/.bin/react-router build;
      else CLOUDFLARE_ENV=$T ./node_modules/.bin/react-router build; fi ) > "$EVID/build-$T.log" 2>&1 || { log "FAIL build $T"; exit 1; }
  log "built $T: $(built_summary "$APP")"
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
# run <build> <cmd> <form>: one call; prints "exit | worker | redirect | first error" and sets R_EXIT R_WORKER R_STUB.
run(){
  local b="$1" cmd="$2" form="$3" e=- args=() f of
  case "$form" in none) ;; --env*) args=(--env "${form#--env }");; CF=*) e="${form#CF=}";; esac
  f="$EVID/$b-$cmd-$(echo "$form" | tr -c 'A-Za-z0-9\n' '_').log"; of="$f.outfile"; rm -rf "$of"; mkdir -p "$of"; : > "$STUB_LOG"
  case "$cmd" in
    deploy) ( cd "$APP" && WRANGLER_OUTPUT_FILE_DIRECTORY="$of" wx "$e" deploy --dry-run ${args[@]+"${args[@]}"} ) > "$f" 2>&1 < /dev/null;;
    upload) ( cd "$APP" && WRANGLER_OUTPUT_FILE_DIRECTORY="$of" wx "$e" versions upload --message p6 --dry-run ${args[@]+"${args[@]}"} ) > "$f" 2>&1 < /dev/null;;
    vdeploy) ( cd "$APP" && wx "$e" versions deploy 00000000-0000-4000-8000-000000000001@100% --yes --dry-run ${args[@]+"${args[@]}"} ) > "$f" 2>&1 < /dev/null;;
  esac
  R_EXIT=$?
  R_WORKER=$(cat "$of"/* 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const w=s.trim().split("\n").filter(Boolean).map(l=>JSON.parse(l)).filter(o=>o.worker_name).map(o=>o.worker_name+(o.type==="version-upload"?"(upload,version_id="+o.version_id+")":""));console.log(w.join(",")||"-")})')
  R_STUB=$(sed -E 's/\?.*//' "$STUB_LOG" | grep -oE 'workers/scripts/[^/]+/[a-z-]+' | sort -u | tr '\n' ' ')
  # R_NAME: the one Worker the call named: the output file's worker_name, else the stub's workers/scripts/<name>/.
  R_NAME=$(printf '%s' "$R_WORKER" | sed -E 's/\(.*//; s/^-$//')
  [ -z "$R_NAME" ] && R_NAME=$(printf '%s' "$R_STUB" | sed -nE 's#^workers/scripts/([^/]+)/.*#\1#p')
  local red err b2
  red=$(strip < "$f" | grep -c 'Using redirected'); b2=$(strip < "$f" | grep -oE 'env\.DB \([^)]*\)' | head -1)
  err=$(strip < "$f" | grep -m1 -E 'ERROR|✘' | cut -c1-170)
  log "[$b] $cmd $form | exit=$R_EXIT | worker(outfile)=$R_WORKER | stub: ${R_STUB:--} | redirect=$red | ${b2} | ${err}"
}
# expect <exit 0|1> <exact Worker name or -> [note]   (exact, so cimelia-inventory never matches cimelia-inventory-staging)
expect(){ local ok=0; if [ "$1" = 0 ]; then [ $R_EXIT = 0 ] || ok=1; else [ $R_EXIT != 0 ] || ok=1; fi
  if [ "$2" != - ]; then [ "$R_NAME" = "$2" ] || ok=1; fi
  check $ok "    expected exit $([ "$1" = 0 ] && echo 0 || echo '!=0')${3:+ ($3)}$([ "$2" != - ] && echo ", names $2 (got ${R_NAME:-none})")"; }
noapi(){ [ -z "$R_STUB" ] && ! grep -q 'workers/scripts' "$STUB_LOG"; check $? "    no Worker API call before the refusal"; }

S=cimelia-inventory-staging; P=cimelia-inventory; PS=$P
for B in staging production plain none; do
  log ""; log "## build in place: $B"; place "$B"
  for form in none "--env staging" "--env production" CF=staging CF=production; do
    for cmd in deploy upload vdeploy; do
      run "$B" "$cmd" "$form"
      case "$B:$form" in
        staging:none|"staging:--env staging"|staging:CF=staging)
          if [ $cmd = vdeploy ]; then expect 1 "$S" "stub refuses after naming the Worker"; else expect 0 "$S"; fi;;
        "staging:--env production"|staging:CF=production) expect 1 - "target mismatch"; noapi;;
        production:none|"production:--env production"|production:CF=production)
          if [ $cmd = vdeploy ]; then expect 1 "$PS" "stub refuses after naming the Worker"; else expect 0 "$P"; fi;;
        "production:--env staging"|production:CF=staging) expect 1 - "target mismatch"; noapi;;
        "plain:--env staging")   # P6: what was built (the top level) goes out under --env staging
          if [ $cmd = vdeploy ]; then log "    (recorded) plain build + $form names: ${R_STUB:--}"; else expect 0 "$P" "P6: deploys what was built, not env.staging"; fi;;
        plain:*) log "    (recorded)";;
        none:*) [ $cmd = vdeploy ] && log "    (recorded)" || { expect 1 - "no build/: wrangler bundles the source entry and fails"; };;
      esac
    done
  done
done

[ $FAILS = 0 ] && log "VERDICT PASS" || log "VERDICT FAIL ($FAILS checks)"
log "done $(date -u +%FT%TZ)"
exit $([ $FAILS = 0 ] && echo 0 || echo 1)
