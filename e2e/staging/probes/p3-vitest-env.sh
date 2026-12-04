#!/usr/bin/env bash
# P3 (plan docs/plans/studio-staging.md §6.2, §7.1; T6).
# Claim: with `environment: ""` in vitest.config.ts the tests bind the top level of wrangler.jsonc (production)
# even when CLOUDFLARE_ENV=staging is exported (as a dev shell or CI step may have it); without the pin the
# plugin follows CLOUDFLARE_ENV and binds env.staging.
# Runs test/probes-staging.test.ts -t P3 in a copy under PROBE_ROOT, twice:
#   pinned  : the copy as is                      -> expect PASS
#   control : the copy with the pin removed       -> expect FAIL (APP_ENV is "staging")
# LOCAL ONLY: no wrangler call at all; vitest runs workerd locally.
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] \
#          bash e2e/staging/probes/p3-vitest-env.sh        (from the studio root)
# Use PROBE_SOURCE=worktree until the pin and the test are committed.
# Evidence: e2e/.tmp/probes/p3/
source "$(dirname "$0")/lib.sh"
evid_init p3
APP="$PROBE_ROOT/p3/app"
log "# P3 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP"
log "copy: $(copy_source "$APP")"
[ -f "$APP/test/probes-staging.test.ts" ] || { log "FAIL the copy has no test/probes-staging.test.ts (use PROBE_SOURCE=worktree before it is committed)"; exit 1; }
grep -q 'environment: ""' "$APP/vitest.config.ts" || { log "FAIL the copy's vitest.config.ts has no environment \"\" pin"; exit 1; }
install_deps "$APP" || { log "FAIL install (see install log)"; exit 1; }

run_p3(){ # $1 label
  ( cd "$APP" && CLOUDFLARE_ENV=staging ./node_modules/.bin/vitest run test/probes-staging.test.ts -t P3 ) > "$EVID/vitest-$1.log" 2>&1
  local code=$?; log "[$1] CLOUDFLARE_ENV=staging vitest -t P3 exit=$code | $(strip < "$EVID/vitest-$1.log" | grep -E '^ *Tests ' | tr -s ' ')"
  return $code
}

log ""; log "## pinned (expect PASS)"
if run_p3 pinned; then log "pinned PASS"; else log "pinned FAIL: the pin does not hold"; fi

log ""; log "## control: pin removed (expect FAIL)"
node -e 'const f=process.argv[1],fs=require("fs");const s=fs.readFileSync(f,"utf8");const t=s.replace(/,\s*environment: ""/,"");if(t===s)process.exit(3);fs.writeFileSync(f,t)' "$APP/vitest.config.ts" \
  || { log "control FAIL could not remove the pin from the copy"; exit 1; }
log "control: pin removed from the copy ($(grep -c 'environment: ""' "$APP/vitest.config.ts") left)"
if run_p3 control; then log "control FAIL: passes without the pin, so the probe proves nothing"; else
  log "control PASS (fails as expected): $(strip < "$EVID/vitest-control.log" | grep -m1 -E 'expected .* to be' | cut -c1-160)"; fi
log "done $(date -u +%FT%TZ)"
