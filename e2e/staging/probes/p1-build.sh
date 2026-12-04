#!/usr/bin/env bash
# P1, P43 and A4 (plan docs/plans/studio-staging.md §5 A3/A4, §6.1 T6, §7.1; first run by hand in step 0b, then 0d P20b).
# Claims:
#   P1  : CLOUDFLARE_ENV=<env> at build gives the flattened config with that env's name, bindings, routes and
#         targetEnvironment; a failed build leaves the old build/ (and the old redirect) in place.
#   P43 : the built wrangler.json has no_bundle true, no build/alias/define, and exactly the key set in
#         .github/scripts/built-config-keys.json; the redirect file is exactly
#         {"configPath":"../../build/server/wrangler.json","auxiliaryWorkers":[]}.
#   A3/A4: build:staging names cimelia-inventory-staging with staging host, D1 and bucket only; build:production
#         names cimelia-inventory with production hosts, D1 and bucket only; a plain `build` records no target.
# Near misses: CLOUDFLARE_ENV=Staging (wrong case) must fail the build and leave the previous build/ untouched;
#   the production build must not name preview-studio.cimelia.pl, and the staging build must not name the
#   route studio.cimelia.pl (a substring of the staging host, so routes are compared exactly).
# LOCAL ONLY: builds under PROBE_ROOT; no wrangler call reaches any API (no stub needed: nothing but builds).
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] \
#          bash e2e/staging/probes/p1-build.sh        (from the studio root)
# Use PROBE_SOURCE=worktree until step 1 (env blocks, build:* scripts) is committed.
# Evidence: e2e/.tmp/probes/p1/   Verdict: the last line is "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p1
APP="$PROBE_ROOT/p1/app"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }

log "# P1/P43/A4 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP"
log "copy: $(copy_source "$APP")"
grep -q '"build:staging"' "$APP/package.json" || { log "FAIL the copy has no build:staging script (use PROBE_SOURCE=worktree before step 1 is committed)"; exit 1; }
install_deps "$APP" || { log "FAIL install (see install log)"; exit 1; }
log "wrangler $("$APP/node_modules/.bin/wrangler" --version 2>/dev/null | tail -1) | react-router $(node -p 'require(process.argv[1]).version' "$APP/node_modules/@react-router/dev/package.json") | vite-plugin $(node -p 'require(process.argv[1]).version' "$APP/node_modules/@cloudflare/vite-plugin/package.json")"

# The checker: reads the copy's source wrangler.jsonc (the independent source of truth) and the built output.
cat > "$PROBE_ROOT/p1-check.cjs" <<'JS'
const fs = require("node:fs"), path = require("node:path");
const [app, want] = process.argv.slice(2);           // want: staging | production | plain
const jsonc = (f) => { const src = fs.readFileSync(f, "utf8"); let o = "", i = 0, s = false;
  while (i < src.length) { const c = src[i], n = src[i + 1];
    if (s) { o += c; if (c === "\\") { o += n; i += 2; continue; } if (c === '"') s = false; i++; continue; }
    if (c === '"') { s = true; o += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
    o += c; i++; }
  return JSON.parse(o.replace(/,(\s*[}\]])/g, "$1")); };
const src = jsonc(path.join(app, "wrangler.jsonc"));
const built = JSON.parse(fs.readFileSync(path.join(app, "build/server/wrangler.json"), "utf8"));
const redirect = fs.readFileSync(path.join(app, ".wrangler/deploy/config.json"), "utf8").trim();
const keysFile = JSON.parse(fs.readFileSync(path.join(app, ".github/scripts/built-config-keys.json"), "utf8"));
const out = []; const ok = (cond, msg) => out.push(`${cond ? "PASS" : "FAIL"} ${msg}`);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const srcEnv = want === "plain" ? src : src.env[want];
const wantName = { staging: "cimelia-inventory-staging", production: "cimelia-inventory", plain: "cimelia-inventory" }[want];
console.log(`INFO name=${built.name} targetEnvironment=${JSON.stringify(built.targetEnvironment)} topLevelName=${built.topLevelName} definedEnvironments=${JSON.stringify(built.definedEnvironments)} routes=${JSON.stringify((built.routes||[]).map(r=>r.pattern))} D1=${JSON.stringify((built.d1_databases||[]).map(d=>d.database_name+"/"+d.database_id))} R2=${JSON.stringify((built.r2_buckets||[]).map(b=>b.bucket_name))} APP_ENV=${built.vars&&built.vars.APP_ENV} workers_dev=${built.workers_dev} preview_urls=${built.preview_urls}`);
ok(built.name === wantName, `name is ${wantName} (got ${built.name})`);
if (want === "plain") ok(!("targetEnvironment" in built) || built.targetEnvironment == null, `A4 plain build records no target (targetEnvironment ${JSON.stringify(built.targetEnvironment)})`);
else ok(built.targetEnvironment === want, `targetEnvironment is "${want}"`);
ok(eq(built.vars, srcEnv.vars), `vars equal the source ${want === "plain" ? "top level" : "env." + want}.vars`);
ok(eq((built.d1_databases||[]).map(d => [d.binding, d.database_name, d.database_id]), srcEnv.d1_databases.map(d => [d.binding, d.database_name, d.database_id])), "D1 binding, name and id equal the source, and nothing else");
ok(eq((built.r2_buckets||[]).map(b => [b.binding, b.bucket_name]), srcEnv.r2_buckets.map(b => [b.binding, b.bucket_name])), "R2 bucket equals the source, and nothing else");
ok(eq((built.routes||[]).map(r => [r.pattern, !!r.custom_domain]), srcEnv.routes.map(r => [r.pattern, !!r.custom_domain])), `routes are exactly ${JSON.stringify(srcEnv.routes.map(r=>r.pattern))}`);
ok(built.workers_dev === srcEnv.workers_dev && built.preview_urls === srcEnv.preview_urls, `workers_dev ${srcEnv.workers_dev}, preview_urls ${srcEnv.preview_urls}`);
const text = JSON.stringify({ vars: built.vars, routes: built.routes, d1: built.d1_databases, r2: built.r2_buckets });
if (want === "staging") {
  ok(!(built.routes||[]).some(r => r.pattern === "studio.cimelia.pl" || r.pattern === "inventory.cimelia.pl"), "near miss: no production route (studio.cimelia.pl is a substring of the staging host; compared exactly)");
  ok(!/cimelia-inventory(-images)?"/.test(text) && !text.includes("05c0a961"), "no production D1 or bucket anywhere in vars/routes/bindings");
} else {
  ok(!text.includes("preview-studio") && !text.includes("cimelia-studio-staging") && !text.includes("ACCESS_"), "no staging host, D1, bucket or ACCESS_* var");
}
ok(!("env" in built), "no env key (flattened)");
ok(built.no_bundle === true, "P43 no_bundle is true");
ok(!("build" in built) && !("alias" in built) && !("define" in built), "P43 no build, alias or define key");
const keys = Object.keys(built).sort(), pinned = [...keysFile.keys].sort();
const extra = keys.filter(k => !pinned.includes(k)), missing = pinned.filter(k => !keys.includes(k));
if (want === "plain") console.log(`INFO P43 key set vs built-config-keys.json (plain build, informational): extra=${JSON.stringify(extra)} missing=${JSON.stringify(missing)}`);
else ok(extra.length === 0 && missing.length === 0, `P43 key set equals built-config-keys.json (${keys.length} keys; extra=${JSON.stringify(extra)} missing=${JSON.stringify(missing)})`);
ok(redirect === '{"configPath":"../../build/server/wrangler.json","auxiliaryWorkers":[]}', `P43 redirect file is exact (${redirect})`);
ok(path.isAbsolute(built.configPath || "") && path.isAbsolute(built.userConfigPath || ""), `configPath/userConfigPath are absolute (P47 note): ${built.configPath}`);
out.forEach(l => console.log(l));
JS

# build <label> <CLOUDFLARE_ENV value or "-" for unset>: clean build by the local binary.
build(){
  ( cd "$APP" && rm -rf build .wrangler/deploy && if [ "$2" = - ]; then env -u CLOUDFLARE_ENV ./node_modules/.bin/react-router build;
      else CLOUDFLARE_ENV="$2" ./node_modules/.bin/react-router build; fi ) > "$EVID/build-$1.log" 2>&1
}
verify(){ # $1 label/want
  node "$PROBE_ROOT/p1-check.cjs" "$APP" "$1" > "$EVID/check-$1.txt" 2>&1 || { log "  FAIL checker crashed: $(tail -2 "$EVID/check-$1.txt")"; FAILS=$((FAILS+1)); return; }
  while IFS= read -r l; do case "$l" in PASS*) check 0 "${l#PASS }";; FAIL*) check 1 "${l#FAIL }";; *) log "  $l";; esac; done < "$EVID/check-$1.txt"
}

for T in staging production; do
  log ""; log "## CLOUDFLARE_ENV=$T react-router build (build:$T)"
  build "$T" "$T"; check $? "build:$T exits 0"
  verify "$T"
  (cd "$APP/build" && find . -type f | sort) > "$EVID/tree-$T.txt"
  cp "$APP/build/server/wrangler.json" "$EVID/built-$T.wrangler.json"
done

log ""; log "## plain build, CLOUDFLARE_ENV unset (A4)"
build plain -; check $? "plain build exits 0"
verify plain
cp "$APP/build/server/wrangler.json" "$EVID/built-plain.wrangler.json"

log ""; log "## a failed build leaves the old build/ (P1); near miss CLOUDFLARE_ENV=Staging"
build staging-again staging; check $? "staging build again exits 0"
H1=$(cd "$APP" && shasum -a 256 build/server/wrangler.json .wrangler/deploy/config.json | shasum -a 256)
N1=$(cd "$APP/build" && find . -type f | wc -l | tr -d ' ')
( cd "$APP" && CLOUDFLARE_ENV=Staging ./node_modules/.bin/react-router build ) > "$EVID/build-typo.log" 2>&1; code=$?
[ $code -ne 0 ]; check $? "CLOUDFLARE_ENV=Staging build exits non-zero (exit=$code)"
msg=$(strip < "$EVID/build-typo.log" | grep -m1 -oE 'No environment found in configuration with name "[^"]*"')
[ -n "$msg" ]; check $? "  ...because: ${msg:-<no 'No environment found' line>}"
H2=$(cd "$APP" && shasum -a 256 build/server/wrangler.json .wrangler/deploy/config.json | shasum -a 256)
N2=$(cd "$APP/build" && find . -type f | wc -l | tr -d ' ')
[ "$H1" = "$H2" ] && [ "$N1" = "$N2" ]; check $? "old build/ and redirect unchanged after the failed build ($N1 -> $N2 files, hash equal: $([ "$H1" = "$H2" ] && echo yes || echo no))"
log "  still built: $(built_summary "$APP")"

log ""
[ $FAILS = 0 ] && log "VERDICT PASS" || log "VERDICT FAIL ($FAILS checks)"
log "done $(date -u +%FT%TZ)"
exit $([ $FAILS = 0 ] && echo 0 || echo 1)
