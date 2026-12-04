#!/usr/bin/env bash
# P48c (security re-check fix 1 for e2e/staging/setup/secret-pipe.sh; plan App. A8, rows Y8, Y8b). Run by `tester`.
# Claim, with real wrangler 4.170.0 and the wrangler argv secret-pipe.sh uses. secret-pipe.sh (rev 7.6) runs it as:
#   wr:                ( scrub; CLOUDFLARE_ACCOUNT_ID=<literal> WRANGLER_LOG_PATH=<mktemp> WRANGLER_SEND_METRICS=false
#                        exec ./node_modules/.bin/wrangler <args> --config wrangler.jsonc --env-file /dev/null )
#   token_deployments: ( scrub; CLOUDFLARE_API_TOKEN="$T" <same three> exec ./node_modules/.bin/wrangler deployments list
#                        --env <e> --config wrangler.jsonc --env-file /dev/null )
#   (`scrub` unexports every variable except PATH HOME USER LOGNAME TMPDIR LANG TERM, CLOUDFLARE_ENV included.)
#   This probe's runner (form wr / form tok below) still drops CLOUDFLARE_ENV with `env -u` instead of `scrub`. The
#   claim is about config-file lookup, which depends on the argv and the cwd, and both are the same in the two forms.
#   (a) `--config wrangler.jsonc` stops the parent-folder lookup: a wrangler.json in the PARENT folder names another
#       Worker; without --config wrangler reads it (control), with --config every request names the cwd config's Worker.
#   (b) the `.wrangler/deploy/config.json` redirect: without --config `deploy --dry-run` follows it (control); with
#       --config it does not. The script's own commands (secret list/put, deployments list, whoami) never follow it.
# Source read (cli.js): resolveWranglerConfigPath (~:3236) returns the --config path as is, with redirected=false;
#   findWranglerConfig (~:3248) tries file("wrangler.json") up every parent before "wrangler.jsonc"; only commands with
#   behaviour.useConfigRedirectIfAvailable (deploy, versions upload/deploy, triggers deploy, preview) read the redirect.
#
# LOCAL ONLY. No real token or account, no Cloudflare call:
# - the Cloudflare API is a 127.0.0.1 stub written into the fixture dir. It logs METHOD + path only and answers one
#   account for /memberships and /accounts, 404 code 10007 for everything else.
# - every wrangler call runs under `sandbox-exec`: all outbound connections denied except loopback (self-check first).
# - the fixture tree is made with `mktemp -d` and removed by the EXIT trap. In each fixture app,
#   ./node_modules/.bin/wrangler is a wrapper that sets CLOUDFLARE_API_BASE_URL itself and execs the worktree's own
#   wrangler (secret-pipe.sh refuses that variable from outside, fix 3). Nothing is installed.
# - the "secret" piped to `secret put` is a fake literal.
#
# Usage, from anywhere:  bash e2e/staging/probes/p48c-config.sh
# Evidence: e2e/.tmp/probes/p48c/ (git-ignored).  Verdict: last line "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
set -u
set -o pipefail
PROBES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
STUDIO="$(cd "$PROBES_DIR/../../.." && pwd -P)"
[ -f "$STUDIO/wrangler.jsonc" ] && [ -f "$STUDIO/package.json" ] || { echo "REFUSED: cannot find the studio root from $PROBES_DIR" >&2; exit 2; }
inside(){ case "$1/" in "$2"/*) return 0;; *) return 1;; esac; }
EVID="$STUDIO/e2e/.tmp/probes/p48c"; rm -rf "$EVID"; mkdir -p "$EVID"; OUT="$EVID/p48c.out"; : > "$OUT"
log(){ printf '%s\n' "$*" | tee -a "$OUT"; }
strip(){ sed -E 's/\x1b\[[0-9;]*m//g'; }
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }
ok_if(){ if "$@"; then echo 0; else echo 1; fi; }
# t <cmd...> [AND <cmd...>]...: prints 0 when every command holds, else 1 (as in p48-secret-pipe.sh; a plain `&&`
# inside $(ok_if ...) would bind outside ok_if).
t(){
  local -a seg=(); local a
  for a in "$@" END; do
    if [ "$a" = AND ] || [ "$a" = END ]; then "${seg[@]}" || { echo 1; return; }; seg=()
    else seg+=("$a"); fi
  done
  echo 0
}
info(){ log "  INFO $*"; }

command -v sandbox-exec > /dev/null || { log "REFUSED: sandbox-exec is missing; it blocks every non-loopback connection"; exit 2; }
SB='(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))'
WR="$STUDIO/node_modules/.bin/wrangler"
[ -x "$WR" ] || { log "REFUSED: $WR missing (this probe installs nothing)"; exit 2; }
unset CLOUDFLARE_ENV CLOUDFLARE_API_BASE_URL CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID WRANGLER_CACHE_DIR WRANGLER_LOG
export CI=1 WRANGLER_SEND_METRICS=false

T="$(mktemp -d "${TMPDIR:-/tmp}/p48c.XXXXXX")"; T="$(cd "$T" && pwd -P)"
STUB_PID=""
trap '[ -n "$STUB_PID" ] && kill "$STUB_PID" 2>/dev/null; rm -rf "$T"' EXIT
inside "$T" "$STUDIO" && { log "REFUSED: fixture dir $T is inside the studio root"; exit 2; }
inside "$STUDIO" "$T" && { log "REFUSED: fixture dir $T is a parent of the studio root"; exit 2; }

ACCOUNT=6cfdf3b5143cddc631383a4c14736c3a   # secret-pipe.sh's literal; only the stub sees it
FAKE_TOKEN=p48c-fake-api-token-000000000000000000000

# ---------------------------------------------------------------- stub
SLOG="$EVID/stub.log"
cat > "$T/stub.mjs" <<'JS'
import http from "node:http"; import fs from "node:fs";
const [log, account] = process.argv.slice(2);
const s = http.createServer((req, res) => {
  req.resume(); req.on("end", () => {
    const path = req.url.split("?")[0].replace(/^\/client\/v4/, "");
    fs.appendFileSync(log, `${req.method} ${path}\n`);
    const send = (code, result, errors = [], extra = {}) => { res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: !errors.length, errors, messages: [], result, ...extra })); };
    const acc = [{ id: account, name: "p48c" }]; const ri = { page: 1, per_page: 50, count: 1, total_count: 1, total_pages: 1 };
    if (path === "/user/tokens/verify") return send(200, { id: "p48c", status: "active" });
    if (path === "/user") return send(200, { id: "u", email: "probe@example.test" });
    if (path === "/accounts") return send(200, acc, [], { result_info: ri });
    if (path === "/memberships") return send(200, acc.map((a) => ({ id: "m" + a.id, account: a, status: "accepted" })), [], { result_info: ri });
    send(404, null, [{ code: 10007, message: "workers.api.error.script_not_found" }]);
  });
});
s.listen(0, "127.0.0.1", () => fs.writeFileSync(log + ".port", String(s.address().port)));
JS
rm -f "$SLOG" "$SLOG.port"
node "$T/stub.mjs" "$SLOG" "$ACCOUNT" & STUB_PID=$!
for _ in $(seq 50); do [ -s "$SLOG.port" ] && break; sleep 0.1; done
API="http://127.0.0.1:$(cat "$SLOG.port")/client/v4"
case "$API" in http://127.0.0.1:[0-9]*) ;; *) log "REFUSED: stub is not on 127.0.0.1"; exit 2;; esac
touch "$SLOG"

log "# P48c run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD 2>/dev/null || echo none) (worktree files) | fixtures $T"
log "wrangler $("$WR" --version 2>/dev/null | tail -1) (the worktree's node_modules, through a wrapper in each fixture app) | stub $API"

log "## sandbox self-check"
e=$(sandbox-exec -p "$SB" node -e 'const s=require("net").connect(9,"192.0.2.1");s.setTimeout(3000);s.on("error",e=>{console.log(e.code);process.exit(0)});s.on("timeout",()=>{console.log("timeout");process.exit(0)});s.on("connect",()=>{console.log("connected");process.exit(0)})')
check "$(ok_if [ "$e" = EPERM ])" "a connect to 192.0.2.1:9 inside the sandbox is denied (got $e)"
r=$(sandbox-exec -p "$SB" node -e 'fetch(process.argv[1]+"/user/tokens/verify").then(r=>console.log(r.status),e=>console.log("error "+e.cause?.code))' "$API")
check "$(ok_if [ "$r" = 200 ])" "the loopback stub answers inside the sandbox (got $r)"

# ---------------------------------------------------------------- fixtures
# mkapp <dir> <real|mini>: an app dir with ./node_modules/.bin/wrangler (wrapper). real = the worktree's wrangler.jsonc
# (the file secret-pipe.sh reads); mini = a minimal config with the same names (cimelia-inventory, env.staging without
# a name, env.production named) and a one-line src.js, so `deploy --dry-run` can bundle with no node_modules.
mkapp(){
  mkdir -p "$1/node_modules/.bin"
  printf '#!/bin/sh\nCLOUDFLARE_API_BASE_URL="%s"; export CLOUDFLARE_API_BASE_URL\nexec "%s" "$@"\n' "$API" "$WR" > "$1/node_modules/.bin/wrangler"
  chmod +x "$1/node_modules/.bin/wrangler"
  if [ "$2" = real ]; then cp "$STUDIO/wrangler.jsonc" "$1/wrangler.jsonc"
  else
    printf 'export default { fetch() { return new Response("p48c"); } };\n' > "$1/src.js"
    printf '{\n\t"name": "cimelia-inventory",\n\t"main": "src.js",\n\t"compatibility_date": "2025-01-01",\n\t"env": { "staging": {}, "production": { "name": "cimelia-inventory" } }\n}\n' > "$1/wrangler.jsonc"
  fi
}
# A config that names another Worker, with the same env names (so --env staging resolves in it too).
stray(){ printf '{ "name": "%s", "main": "src.js", "compatibility_date": "2025-01-01", "env": { "staging": {}, "production": {} } }\n' "$2" > "$1"; }

# P: parent folder holds a stray wrangler.json; the app (cwd) holds the real wrangler.jsonc.
mkdir -p "$T/p"; stray "$T/p/wrangler.json" p48c-parent; mkapp "$T/p/app" real
# PT: parent holds a stray wrangler.toml (near miss: only wrangler.json is tried before the cwd's .jsonc).
mkdir -p "$T/pt"; printf 'name = "p48c-parent-toml"\nmain = "src.js"\ncompatibility_date = "2025-01-01"\n[env.staging]\n[env.production]\n' > "$T/pt/wrangler.toml"; mkapp "$T/pt/app" real
# R: the app holds .wrangler/deploy/config.json -> redirect/wrangler.json naming p48c-redirect (as a build would write).
mkapp "$T/r/app" mini; mkdir -p "$T/r/app/.wrangler/deploy" "$T/r/app/redirect"
printf '{"configPath":"../../redirect/wrangler.json","auxiliaryWorkers":[]}\n' > "$T/r/app/.wrangler/deploy/config.json"
printf '{ "name": "p48c-redirect", "main": "../src.js", "compatibility_date": "2025-01-01" }\n' > "$T/r/app/redirect/wrangler.json"
# RP: the redirect sits in the PARENT folder (a stray left from another build), the app has only its wrangler.jsonc.
mkapp "$T/rp/app" mini; mkdir -p "$T/rp/.wrangler/deploy" "$T/rp/redirect"
printf '{"configPath":"../../redirect/wrangler.json","auxiliaryWorkers":[]}\n' > "$T/rp/.wrangler/deploy/config.json"
printf '{ "name": "p48c-redirect-parent", "main": "../app/src.js", "compatibility_date": "2025-01-01" }\n' > "$T/rp/redirect/wrangler.json"
# RR: real config + app redirect, for the script's own commands (secret list/put, deployments list).
mkapp "$T/rr/app" real; mkdir -p "$T/rr/app/.wrangler/deploy" "$T/rr/app/redirect"; cp "$T/r/app/.wrangler/deploy/config.json" "$T/rr/app/.wrangler/deploy/"
cp "$T/r/app/redirect/wrangler.json" "$T/rr/app/redirect/"; printf 'export default {};\n' > "$T/rr/app/src.js"

# ---------------------------------------------------------------- runner
# run <label> <app dir> <form> <args...>: one sandboxed non-TTY call from the app dir, stdin /dev/null unless form=put.
#   form wr   : env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler <args> [--config wrangler.jsonc] --env-file /dev/null
#               (as secret-pipe.sh `wr`; args carry --config or not)
#   form tok  : CLOUDFLARE_API_TOKEN=<fake> CLOUDFLARE_ACCOUNT_ID=<literal> env -u CLOUDFLARE_ENV ... (token_deployments)
#   form put  : `wr` with a fake literal on stdin (put_auth_secret)
# The token is fake; `wr` gets it from the env too (the deployer's login is not modelled; the names are the point).
# Sets R_EXIT, R_NAMES (the Worker names in stub paths, sorted, comma-joined), R_WORKER (deploy output file
# worker_name), R_REDIR (1 when the output says it used a redirected config), R_ERR (first error line).
N=0
run(){
  local label="$1" app="$2" form="$3"; shift 3; N=$((N+1)); local f="$EVID/$(printf '%02d' $N).log" of="$T/of-$N"
  mkdir -p "$of" "$T/home-$N"; : > "$SLOG"
  local -a base=(sandbox-exec -p "$SB" env -i PATH="$PATH" HOME="$T/home-$N" TMPDIR="$T" CI=1 WRANGLER_SEND_METRICS=false
    WRANGLER_LOG_PATH="$T/wlog-$N" WRANGLER_OUTPUT_FILE_DIRECTORY="$of" CLOUDFLARE_API_TOKEN="$FAKE_TOKEN")
  [ "$form" = tok ] && base+=(CLOUDFLARE_ACCOUNT_ID="$ACCOUNT")
  base+=(env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler "$@" --env-file /dev/null)
  if [ "$form" = put ]; then ( cd "$app" && printf 'p48c-fake-value' | "${base[@]}" ) > "$f" 2>&1
  else ( cd "$app" && "${base[@]}" < /dev/null ) > "$f" 2>&1; fi
  R_EXIT=$?
  R_NAMES=$(grep -oE '/workers/scripts/[^/ ]+' "$SLOG" | sed 's#.*/##' | sort -u | paste -sd, -); R_NAMES=${R_NAMES:--}
  R_WORKER=$(cat "$of"/* 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const w=s.trim().split("\n").filter(Boolean).map(l=>{try{return JSON.parse(l)}catch{return {}}}).filter(o=>o.worker_name).map(o=>o.worker_name);console.log([...new Set(w)].join(",")||"-")})')
  if strip < "$f" | grep -qi 'redirected'; then R_REDIR=1; else R_REDIR=0; fi
  R_ERR=$(strip < "$f" | grep -m1 -E 'ERROR|✘|Unknown argument|code: ' | cut -c1-160)
  log "[$N] $label | cwd ${app#$T/} | wrangler $* --env-file /dev/null | exit $R_EXIT | stub Worker names: $R_NAMES | deploy worker_name: $R_WORKER | redirected msg: $R_REDIR | ${R_ERR:-no error line}"
  sed 's/^/    stub: /' "$SLOG" | tee -a "$OUT" > /dev/null
}
C=(--config wrangler.jsonc)

log "## (a) a wrangler.json in the PARENT folder (fixture P: p/wrangler.json names p48c-parent; p/app/wrangler.jsonc is the real one)"
run "control: wr form without --config" "$T/p/app" wr secret list --format json --env staging
check "$(t [ "$R_NAMES" = p48c-parent-staging ])" "control: without --config, secret list reads the parent wrangler.json (names $R_NAMES), so the attack path is real"
run "fixed: wr secret list (pre-secret / readback)" "$T/p/app" wr secret list --format json --env staging "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ])" "with --config wrangler.jsonc, secret list names only cimelia-inventory-staging ($R_NAMES)"
run "fixed: wr secret put (put_auth_secret, fake value on stdin)" "$T/p/app" put secret put BETTER_AUTH_SECRET --env staging "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ])" "with --config wrangler.jsonc, secret put names only cimelia-inventory-staging ($R_NAMES)"
run "fixed: wr whoami --json (whoami step)" "$T/p/app" wr whoami --json --env staging "${C[@]}"
check "$(t [ "$R_EXIT" = 0 ] AND [ "$R_NAMES" = - ])" "with --config wrangler.jsonc, whoami runs (exit $R_EXIT) and touches no Worker ($R_NAMES)"
run "control: token_deployments form without --config" "$T/p/app" tok deployments list --env staging
check "$(t [ "$R_NAMES" = p48c-parent-staging ])" "control: without --config, deployments list reads the parent wrangler.json too ($R_NAMES)"
run "fixed: token_deployments staging" "$T/p/app" tok deployments list --env staging "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ])" "with --config wrangler.jsonc, deployments list --env staging names only cimelia-inventory-staging ($R_NAMES)"
run "fixed: token_deployments production" "$T/p/app" tok deployments list --env production "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory ])" "with --config wrangler.jsonc, deployments list --env production names only cimelia-inventory ($R_NAMES)"
run "near miss: parent wrangler.toml, no --config" "$T/pt/app" wr secret list --format json --env staging
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ])" "near miss: a parent wrangler.toml does not win even without --config (only wrangler.json is searched before the cwd's .jsonc) ($R_NAMES)"

log "## (b) the .wrangler/deploy/config.json redirect"
run "control: deploy --dry-run, app redirect, no --config" "$T/r/app" wr deploy --dry-run --env staging
check "$(t [ "$R_WORKER" = p48c-redirect ] AND [ "$R_REDIR" = 1 ])" "control: without --config, deploy follows the redirect (worker_name $R_WORKER, redirected message $R_REDIR), so the fixture is live"
run "deploy --dry-run, app redirect, --config" "$T/r/app" wr deploy --dry-run --env staging "${C[@]}"
check "$(t [ "$R_EXIT" = 0 ] AND [ "$R_WORKER" = cimelia-inventory-staging ] AND [ "$R_REDIR" = 0 ])" "with --config wrangler.jsonc, deploy ignores the redirect (exit $R_EXIT, worker_name $R_WORKER, redirected message $R_REDIR)"
run "versions upload --dry-run, app redirect, --config" "$T/r/app" wr versions upload --dry-run --env staging "${C[@]}"
check "$(t [ "$R_WORKER" = cimelia-inventory-staging ] AND [ "$R_REDIR" = 0 ])" "with --config wrangler.jsonc, versions upload ignores the redirect too (worker_name $R_WORKER, redirected message $R_REDIR)"
run "control: deploy --dry-run, redirect in the PARENT, no --config" "$T/rp/app" wr deploy --dry-run --env staging
check "$(t [ "$R_EXIT" != 0 ] AND [ "$R_WORKER" = - ])" "control: without --config, a parent redirect next to a cwd wrangler.jsonc makes deploy fail closed (exit $R_EXIT, worker_name $R_WORKER)"
info "parent-redirect error text: $(strip < "$EVID/$(printf '%02d' $N).log" | grep -m1 -E 'do not share the same base path|redirect' | cut -c1-140)"
run "deploy --dry-run, redirect in the PARENT, --config" "$T/rp/app" wr deploy --dry-run --env staging "${C[@]}"
check "$(t [ "$R_EXIT" = 0 ] AND [ "$R_WORKER" = cimelia-inventory-staging ] AND [ "$R_REDIR" = 0 ])" "with --config wrangler.jsonc, the parent redirect is not read (exit $R_EXIT, worker_name $R_WORKER)"
log "### the script's own commands with an app redirect (real wrangler.jsonc + redirect naming p48c-redirect)"
run "secret list, app redirect, no --config" "$T/rr/app" wr secret list --format json --env staging
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ] AND [ "$R_REDIR" = 0 ])" "secret list never follows the redirect, even without --config ($R_NAMES)"
run "secret list, app redirect, --config" "$T/rr/app" wr secret list --format json --env staging "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ] AND [ "$R_REDIR" = 0 ])" "secret list with --config: cimelia-inventory-staging ($R_NAMES)"
run "secret put, app redirect, --config" "$T/rr/app" put secret put BETTER_AUTH_SECRET --env staging "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory-staging ] AND [ "$R_REDIR" = 0 ])" "secret put with --config: cimelia-inventory-staging ($R_NAMES)"
run "deployments list, app redirect, --config" "$T/rr/app" tok deployments list --env production "${C[@]}"
check "$(t [ "$R_NAMES" = cimelia-inventory ] AND [ "$R_REDIR" = 0 ])" "deployments list --env production with --config: cimelia-inventory ($R_NAMES)"

if [ "$FAILS" = 0 ]; then log "VERDICT PASS"; exit 0; else log "VERDICT FAIL ($FAILS checks)"; exit 1; fi
