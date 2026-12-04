#!/usr/bin/env bash
# P34 (plan docs/plans/studio-staging.md §6.1 T6, §7.1, D19; by hand in 0d).
# Claim: pnpm 11 `install --frozen-lockfile --ignore-scripts --ignore-pnpmfile --store-dir <fresh> --cache-dir <fresh>`
#   runs no lifecycle script and no pnpmfile, and `./node_modules/.bin/wrangler` then works (versions upload
#   --dry-run, secret list, d1 migrations list --remote and --local). `pnpm exec` re-installs first (the
#   verify-deps-before-run check) and so runs the lifecycle scripts, and with a pnpmfile present runs the pnpmfile;
#   `--config.verify-deps-before-run=false` avoids it; `pnpm --ignore-pnpmfile exec` is rejected.
# Canaries, added to the copy only: `preinstall` and `prepare` scripts that write CANARY-preinstall/CANARY-prepare,
#   the existing `postinstall: wrangler types` (writes worker-configuration.d.ts), and a .pnpmfile.cjs that writes
#   CANARY-pnpmfile when loaded.
# LOCAL ONLY: pnpm runs only in the copy under PROBE_ROOT, with a fresh store and cache there (STORE_DIR is not
#   used: the point is a store with nothing in it). The install downloads from the npm registry. Wrangler API calls
#   go to the 127.0.0.1 stub; the upload is --dry-run.
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [PROBE_SOURCE=head|worktree] bash e2e/staging/probes/p34-install.sh
# Evidence: e2e/.tmp/probes/p34/   Verdict: the last lines are "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p34
ROOT="$PROBE_ROOT/p34"; APP="$ROOT/app"; FSTORE="$ROOT/fresh-store"; FCACHE="$ROOT/fresh-cache"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }
start_stub; trap stop_stub EXIT
canaries(){ (cd "$APP" && ls CANARY-* worker-configuration.d.ts 2>/dev/null | tr '\n' ' '); }
no_canary(){ local c; c=$(canaries); [ -z "$c" ]; check $? "$1: no canary (found: ${c:-none})"; }
clear_canaries(){ rm -f "$APP"/CANARY-* "$APP/worker-configuration.d.ts"; }
# p <label> <pnpm args...>: pnpm in the copy only, never in studio/.
p(){ local label="$1"; shift; inside "$APP" "$STUDIO" && { echo "REFUSED: pnpm cwd inside studio/" >&2; exit 2; }
  ( cd "$APP" && pnpm "$@" ) > "$EVID/pnpm-$label.log" 2>&1 < /dev/null; }

log "# P34 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP | pnpm $(pnpm --version) | node $(node --version)"
rm -rf "$ROOT"; mkdir -p "$ROOT"
log "copy: $(copy_source "$APP")"
rm -f "$APP/worker-configuration.d.ts" "$APP"/CANARY-*      # a git-ignored file the worktree source may carry
node -e 'const f=process.argv[1],fs=require("fs");const j=JSON.parse(fs.readFileSync(f,"utf8"));
const w=(n)=>`node -e "require(\x27fs\x27).writeFileSync(\x27CANARY-${n}\x27,\x27\x27)"`;
j.scripts.preinstall=w("preinstall"); j.scripts.prepare=w("prepare");
if(!/wrangler types/.test(j.scripts.postinstall||""))process.exit(3);fs.writeFileSync(f,JSON.stringify(j,null,"\t")+"\n")' "$APP/package.json" \
  || { log "FAIL could not add canaries (postinstall is no longer wrangler types?)"; exit 1; }
PNPMFILE='require("fs").writeFileSync(__dirname + "/CANARY-pnpmfile", ""); module.exports = { hooks: {} };'
printf '%s\n' "$PNPMFILE" > "$APP/.pnpmfile.cjs"
log "canaries: preinstall, prepare, postinstall (wrangler types), .pnpmfile.cjs"

log ""; log "## 1. clean install, fresh store and cache, --ignore-scripts --ignore-pnpmfile"
p install install --frozen-lockfile --ignore-scripts --ignore-pnpmfile --store-dir "$FSTORE" --cache-dir "$FCACHE"; code=$?
check $code "install exits 0 (exit=$code)"
last=$(strip < "$EVID/pnpm-install.log" | grep -oE 'reused [0-9]+, downloaded [0-9]+' | tail -1)   # the last progress line
case "$last" in "reused 0, downloaded "[1-9]*) check 0 "the store was fresh ($last)";; *) check 1 "the store was fresh (last progress line: ${last:-none})";; esac
no_canary "after install"
WR="$APP/node_modules/.bin/wrangler"
ls "$APP"/node_modules/.pnpm/@cloudflare+workerd-*/node_modules/@cloudflare/workerd-*/bin/workerd >/dev/null 2>&1; check $? "the workerd binary is present (from the platform package, no postinstall)"

log ""; log "## 2. ./node_modules/.bin only: build, versions upload --dry-run, secret list, d1 migrations list"
build_env "$APP" production p34; check $? "CLOUDFLARE_ENV=production ./node_modules/.bin/react-router build exits 0"
( cd "$APP" && w versions upload --env production --message p34 --dry-run ) > "$EVID/upload.log" 2>&1; code=$?
[ $code = 0 ] && strip < "$EVID/upload.log" | grep -q 'Using redirected'; check $? "wrangler versions upload --env production --dry-run exits 0 and follows the redirect (exit=$code)"
: > "$STUB_LOG"; ( cd "$APP" && w secret list --env production ) > "$EVID/secret-list.log" 2>&1 < /dev/null
grep -q 'workers/scripts/cimelia-inventory/secrets' "$STUB_LOG" && ! grep -qi 'cannot find module\|ERR_MODULE_NOT_FOUND' "$EVID/secret-list.log"; check $? "wrangler secret list --env production reaches scripts/cimelia-inventory/secrets, no missing module"
: > "$STUB_LOG"; ( cd "$APP" && w d1 migrations list cimelia-inventory --remote --env production ) > "$EVID/d1-remote.log" 2>&1 < /dev/null
grep -q 'd1/database/05c0a961-c0ff-4c19-a34d-f433ce7bee49/' "$STUB_LOG" && ! grep -qi 'cannot find module\|ERR_MODULE_NOT_FOUND' "$EVID/d1-remote.log"; check $? "wrangler d1 migrations list --remote --env production reaches the production D1 id, no missing module"
( cd "$APP" && w d1 migrations list cimelia-inventory --local --env production --persist-to "$ROOT/d1" ) > "$EVID/d1-local.log" 2>&1 < /dev/null; code=$?
check $code "wrangler d1 migrations list --local exits 0: workerd runs without its postinstall (exit=$code)"
no_canary "after the ./node_modules/.bin calls"

log ""; log "## 3. pnpm exec, no pnpmfile present"
mv "$APP/.pnpmfile.cjs" "$ROOT/pnpmfile.cjs.aside"
p exec-verify-off --config.verify-deps-before-run=false exec wrangler --version; code=$?
check $code "pnpm --config.verify-deps-before-run=false exec wrangler --version exits 0 (exit=$code)"
no_canary "after verify-deps-before-run=false"
p exec-plain exec wrangler --version; code=$?
log "  pnpm exec wrangler --version: exit=$code | canaries now: $(canaries)"
c=$(canaries); case "$c" in *CANARY-preinstall*CANARY-prepare*worker-configuration.d.ts*) check 0 "pnpm exec re-installed and ran preinstall, prepare and postinstall";; *) check 1 "pnpm exec should run the lifecycle scripts (found: ${c:-none})";; esac
clear_canaries

log ""; log "## 4. pnpm exec with .pnpmfile.cjs present"
mv "$ROOT/pnpmfile.cjs.aside" "$APP/.pnpmfile.cjs"
p exec-pnpmfile exec wrangler --version; code=$?
log "  exit=$code | canaries: $(canaries) | $(strip < "$EVID/pnpm-exec-pnpmfile.log" | grep -m1 -oE 'ERR_PNPM_[A-Z_]+')"
[ -e "$APP/CANARY-pnpmfile" ]; check $? "the pnpmfile ran under pnpm exec"
[ $code != 0 ] && grep -q 'ERR_PNPM_LOCKFILE_CONFIG_MISMATCH' "$EVID/pnpm-exec-pnpmfile.log"; check $? "pnpm exec then fails with ERR_PNPM_LOCKFILE_CONFIG_MISMATCH"
[ -d "$APP/node_modules" ] && log "  node_modules still present" || log "  node_modules was removed (as in 0d)"
clear_canaries
p exec-ignore-pnpmfile --ignore-pnpmfile exec wrangler --version; code=$?
[ $code != 0 ] && grep -qi 'unknown option' "$EVID/pnpm-exec-ignore-pnpmfile.log"; check $? "pnpm --ignore-pnpmfile exec is rejected: $(strip < "$EVID/pnpm-exec-ignore-pnpmfile.log" | grep -m1 -i 'unknown option' | cut -c1-80)"
log "  canaries after the rejected call: $(canaries)"
clear_canaries

log ""; log "## 5. install without --ignore-pnpmfile"
p install-with-pnpmfile install --frozen-lockfile --ignore-scripts --store-dir "$FSTORE" --cache-dir "$FCACHE"; code=$?
log "  exit=$code | canaries: $(canaries) | $(strip < "$EVID/pnpm-install-with-pnpmfile.log" | grep -m1 -oE 'ERR_PNPM_[A-Z_]+')"
[ $code != 0 ] && [ -e "$APP/CANARY-pnpmfile" ]; check $? "exits non-zero and the pnpmfile ran"

log ""
[ $FAILS = 0 ] && log "VERDICT PASS" || log "VERDICT FAIL ($FAILS checks)"
log "done $(date -u +%FT%TZ)"
exit $([ $FAILS = 0 ] && echo 0 || echo 1)
