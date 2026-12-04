#!/usr/bin/env bash
# P47 (plan docs/plans/studio-staging.md §7.1, step 0h; T6; App. A1.4).
# Claim: wrangler accepts a placed artifact whose built configPath/userConfigPath name another machine's absolute
# paths: `versions upload --dry-run` from a different root behaves as in P20c (uses the built config, refuses a
# mismatched --env), so A1.4 may ignore both keys. Also records how a stray parent .wrangler/deploy/ is handled.
# LOCAL ONLY: builds under PROBE_ROOT, `versions upload --dry-run` only, API base is a 127.0.0.1 stub.
# Results of the first run (wrangler 4.170.0): e2e/staging/probes/RESULTS-0h.md. Re-run after any wrangler bump (§6.2).
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] \
#          bash e2e/staging/probes/p47-place.sh        (from the studio root)
# Evidence: e2e/.tmp/probes/p47/
source "$(dirname "$0")/lib.sh"
evid_init p47
ROOT="$PROBE_ROOT/p47"; rm -rf "$ROOT"
A="$ROOT/build-machine/home/runner/work/studio"     # "build job" checkout
B="$ROOT/deploy-machine/w/checkout"                 # "deploy job" checkout, a different absolute root
ART="$ROOT/artifacts"
write_tracer; start_stub; trap stop_stub EXIT
log "# P47 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE"
log "A (build root)  = $A"; log "B (deploy root) = $B"

parents_with_deploy(){ local d; d="$(dirname "$1")"; while [ "$d" != / ]; do [ -d "$d/.wrangler/deploy" ] && echo "$d"; d="$(dirname "$d")"; done; }
s=$(parents_with_deploy "$B"; parents_with_deploy "$A"); [ -n "$s" ] && { log "FAIL a parent of A or B already holds .wrangler/deploy/: $s"; exit 1; }
log "precheck: no parent of A or B holds .wrangler/deploy/"

# upl <label> <dir> <wrangler args...>: versions upload --dry-run from <dir>; traces every fs access under A.
upl(){
  local label="$1" dir="$2"; shift 2; local f="$EVID/upl-$(echo "$label" | tr -c 'A-Za-z0-9\n' '_').log"
  export TRACE_MATCH="^$(printf '%s' "$A" | sed 's/[.[\*^$()+?{|]/\\&/g')" TRACE_LOG="$f.trace"; : > "$TRACE_LOG"
  ( cd "$dir" && NODE_OPTIONS="--require $TRACER" w versions upload --message p47 --dry-run "$@" ) > "$f" 2>&1; local code=$?
  unset TRACE_MATCH TRACE_LOG
  local red b err; red=$(strip < "$f" | grep -m1 -oE 'Using redirected Wrangler configuration[^"]*' | head -1)
  b=$(strip < "$f" | grep -E 'env\.(DB|IMAGES|APP_ENV|BETTER_AUTH_URL) ' | tr -s ' ' | sed 's/^ //' | tr '\n' ';')
  err=$(strip < "$f" | grep -m1 -E 'ERROR|✘|does not match|Found both' | cut -c1-200)
  log "[$label] exit=$code | ${red:-no redirect msg} | $b | reads under A: $(wc -l < "$f.trace" | tr -d ' ') | ${err}"
}

# ---------- build both targets in A, snapshot as artifacts (build/ + the redirect file)
log ""; log "## build in A"
log "copy A: $(copy_source "$A")"; install_deps "$A" || { log "FAIL install A"; exit 1; }
WR="$A/node_modules/.bin/wrangler"
for T in staging production; do
  build_env "$A" "$T" A || { log "FAIL build $T"; exit 1; }
  log "built $T in A: $(built_summary "$A")"; log "  redirect: $(cat "$A/.wrangler/deploy/config.json")"
  mkdir -p "$ART/$T/.wrangler"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$A/build" "$ART/$T/"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$A/.wrangler/deploy" "$ART/$T/.wrangler/"
done
# Baseline: P20c in place (production build is what A holds now).
log ""; log "## baseline in A (as P20c)"
upl "A prod build --env production" "$A" --env production
upl "A prod build --env staging" "$A" --env staging

# ---------- B: its own install, then place an artifact as A1.2 step 7 does
log ""; log "## B: separate root"
log "copy B: $(copy_source "$B")"; install_deps "$B" || { log "FAIL install B"; exit 1; }
WR="$B/node_modules/.bin/wrangler"
place(){ rm -rf "$B/build" "$B/.wrangler/deploy"; mkdir -p "$B/.wrangler"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$ART/$1/build" "$B/"
  rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$ART/$1/.wrangler/deploy" "$B/.wrangler/"
  log "placed $1 in B: $(built_summary "$B") | redirect $(cat "$B/.wrangler/deploy/config.json")"; }

log ""; log "## 1. A deleted (the build machine is gone)"
mv "$ROOT/build-machine" "$ROOT/build-machine.gone"
place staging
upl "B staging, --env staging" "$B" --env staging
upl "B staging, no --env" "$B"
upl "B staging, --env production" "$B" --env production
place production
upl "B production, --env production" "$B" --env production
upl "B production, --env staging" "$B" --env staging
mv "$ROOT/build-machine.gone" "$ROOT/build-machine"

log ""; log "## 2. A present, but its wrangler.jsonc changed (would show if wrangler reads userConfigPath)"
node -e 'const f=process.argv[1],fs=require("fs");let s=fs.readFileSync(f,"utf8");s=s.replace(/"APP_ENV": "staging"/,"\"APP_ENV\": \"MUTATED-IN-A\"").replace(/cimelia-studio-staging"/,"mutated-db-in-A\"");fs.writeFileSync(f,s)' "$A/wrangler.jsonc"
log "A wrangler.jsonc mutated: $(grep -c 'MUTATED-IN-A\|mutated-db-in-A' "$A/wrangler.jsonc") marker(s)"
place staging
upl "B staging, A mutated, --env staging" "$B" --env staging

log ""; log "## 3. parent-directory search from B"
P="$(dirname "$B")"
mkdir -p "$P/.wrangler" "$P/stray"
rsync -a --exclude '.dev.vars*' --exclude '.env*' --exclude node_modules "$ART/production/build" "$P/stray/"
mkdir -p "$P/.wrangler/deploy"; printf '{"configPath":"../../stray/build/server/wrangler.json","auxiliaryWorkers":[]}\n' > "$P/.wrangler/deploy/config.json"
log "stray: $P/.wrangler/deploy/config.json -> a production build at $P/stray/build"
place staging
upl "3a own redirect + stray parent, no --env" "$B"
upl "3a own redirect + stray parent, --env staging" "$B" --env staging
rm -rf "$B/.wrangler/deploy"
log "B's own .wrangler/deploy removed (B/build still holds the staging build)"
upl "3b no own redirect + stray parent, no --env" "$B"
upl "3b no own redirect + stray parent, --env staging" "$B" --env staging
upl "3b no own redirect + stray parent, --env production" "$B" --env production
rm -rf "$P/.wrangler" "$P/stray"
upl "3c no redirect anywhere, --env staging (source config)" "$B" --env staging
log ""; log "stub saw (whole run): $(sort -u "$STUB_LOG" | tr '\n' ' ')"
log "done $(date -u +%FT%TZ)"
