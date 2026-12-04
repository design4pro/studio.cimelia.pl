#!/usr/bin/env bash
# P48 (plan docs/plans/studio-staging.md §7.1 P48, step 6b, §9 Y6; App. A8). Run by `tester`.
# Claim: `openssl rand -base64 32 | tr -d '\n' | wrangler secret put <N> --env staging` in a non-TTY shell
#   - creates the stub Worker when it is missing, without a prompt that reads stdin;
#   - stores exactly the piped bytes;
#   - prints no part of them to stdout, stderr or any file under WRANGLER_LOG_PATH;
#   - sends CLOUDFLARE_API_TOKEN from the env as the bearer even when an OAuth login exists.
# Plus the Y6 call itself: `e2e/staging/setup/secret-pipe.sh auth-secret staging` end to end against the stub
#   (expected lines App. A7 Y6), and its rerun (`fail pre-secret exists`, no second put).
# Since the security re-check (2026-12-04): the stub URL reaches wrangler only through the copy's wrapper (fix 3 makes
#   the script refuse CLOUDFLARE_API_BASE_URL from outside); J runs Y6 with a stray wrangler.json in the copy's parent
#   folder (fix 1); K shows the script refuses the variable when it is set from outside.
# Since review loop 1 (2026-12-04): the script refuses CLOUDFLARE_API_TOKEN from outside and runs every wrangler call
#   in a scrubbed subshell with CLOUDFLARE_ACCOUNT_ID pinned, so G..J run on the OAuth login in the scratch HOME (the
#   Y6 credential), I (two accounts) must now pass on the literal account, K2 shows the token refusal, K3 shows the
#   deprecated CF_API_BASE_URL really redirects wrangler 4.170.0 (control) and is refused, L shows an outside
#   CLOUDFLARE_ENV=production does not reach wrangler.
#
# Source read (wrangler 4.170.0 wrangler-dist/cli.js, secretPutCommand): stdin is read whole when
#   `process.stdin.isTTY` is false (readFromStdin), trailing whitespace trimmed, then PUT .../scripts/<n>/secrets;
#   on code 10007/10090 createDraftWorker asks `confirm(...)`, which in a non-interactive shell logs the question and
#   returns its fallback `true` without reading stdin, PUTs a draft script, and puts the secret again.
#
# LOCAL ONLY. No real token, no Cloudflare call:
# - the Cloudflare API is a stateful 127.0.0.1 stub (written below into PROBE_ROOT). It logs method, path, which
#   bearer it got (a class word: env-token | oauth-token | none | other, never the header) and, for a secret PUT,
#   the length, a 12-hex sha256 prefix, newline and shape flags and whether it equals the canary. Never the value.
# - every wrangler call and the secret-pipe.sh run go through `sandbox-exec`, which denies all outbound connections
#   except loopback (checked first: a connect to 192.0.2.1 gives EPERM; the stub answers inside the sandbox).
# - the token and the OAuth login are fake literals; the OAuth login lives in a scratch HOME only.
# - the canary is made at run time (random), so no file holds it before the run; leaks are searched for the whole
#   canary and every 12-char slice of it.
# Scratch: lib.sh copy_source (PROBE_SOURCE=worktree: rsync with the secrets-file excludes) into PROBE_ROOT. Nothing
#   is installed. The copy gets ./node_modules/.bin/wrangler as a two-line wrapper that execs the studio's own
#   wrangler (a file, not a link into studio/), because secret-pipe.sh only runs ./node_modules/.bin/wrangler (D19).
#
# Usage, from the studio root:
#   PROBE_ROOT=<abs dir outside studio/, e.g. ../cimelia-scratch/p48-secret-pipe> PROBE_SOURCE=worktree \
#     bash e2e/staging/probes/p48-secret-pipe.sh
# Evidence: e2e/.tmp/probes/p48-secret-pipe/   Verdict: last line "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p48-secret-pipe
BASEDIR="$PROBE_ROOT/p48-secret-pipe"; APP="$BASEDIR/app"; HOMEDIR="$BASEDIR/home"; TMPD="$BASEDIR/tmp"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }
ok_if(){ if "$@"; then echo 0; else echo 1; fi; }
# t <cmd...> [AND [NOT] <cmd...>]...: prints 0 when every command holds (NOT inverts one), else 1. Plain `&&` inside
# $(ok_if ...) would bind outside ok_if, so compound conditions use this.
t(){
  local -a seg=(); local neg=0 a
  for a in "$@" END; do
    if [ "$a" = AND ] || [ "$a" = END ]; then
      if [ "$neg" = 1 ]; then if "${seg[@]}"; then echo 1; return; fi; else if ! "${seg[@]}"; then echo 1; return; fi; fi
      seg=(); neg=0
    elif [ "${#seg[@]}" = 0 ] && [ "$a" = NOT ]; then neg=1
    else seg+=("$a"); fi
  done
  echo 0
}
info(){ log "  INFO $*"; }

command -v sandbox-exec > /dev/null || { log "REFUSED: sandbox-exec is missing; it blocks every non-loopback connection"; exit 2; }
SB='(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))'
WR="$STUDIO/node_modules/.bin/wrangler"
[ -x "$WR" ] || { log "REFUSED: $WR missing (this probe installs nothing)"; exit 2; }
OPENSSL="$(command -v openssl)" || { log "REFUSED: openssl missing"; exit 2; }
NODE_DIR="$(dirname "$(command -v node)")"
SAFE_PATH="$NODE_DIR:$(dirname "$OPENSSL"):/usr/bin:/bin:/usr/sbin:/sbin"

ENV_TOKEN=p48-fake-env-api-token-0000000000000000      # fake; the bearer the claim wants
OAUTH_TOKEN=p48-fake-oauth-login-token-000000000000     # fake; must never be sent while ENV_TOKEN is set
ACCOUNT=6cfdf3b5143cddc631383a4c14736c3a                # secret-pipe.sh's literal (plan §9); only the stub sees it
CANARY="P48xCanary$(openssl rand -hex 16)Q="            # 44 chars, base64 alphabet, random per run
CANARY_SHA="$(printf '%s' "$CANARY" | shasum -a 256 | cut -c1-64)"
SLICES="$BASEDIR/canary-slices"                         # outside every scanned dir

# ---------------------------------------------------------------- stateful stub
STUB="$BASEDIR/p48-stub.mjs"; STATE="$BASEDIR/stub-state.json"; SLOG="$EVID/stub.log"
mkdir -p "$BASEDIR"
cat > "$STUB" <<'JS'
import http from "node:http"; import fs from "node:fs"; import crypto from "node:crypto";
const [log, statePath, envTok, oauthTok, canarySha, account] = process.argv.slice(2);
const st = () => JSON.parse(fs.readFileSync(statePath, "utf8"));
const save = (s) => fs.writeFileSync(statePath, JSON.stringify(s));
const out = (l) => fs.appendFileSync(log, l + "\n");
const env = (res, code, result, errors = [], extra = {}) => { res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify({ success: !errors.length, errors, messages: [], result, ...extra })); };
const notFound = (res) => env(res, 404, null, [{ code: 10007, message: "workers.api.error.script_not_found" }]);
const s = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => {
    const body = Buffer.concat(chunks); const path = req.url.split("?")[0].replace(/^\/client\/v4/, "");
    const h = req.headers.authorization || ""; const tok = h.replace(/^Bearer /, "");
    const auth = !h ? "none" : tok === envTok ? "env-token" : tok === oauthTok ? "oauth-token" : "other";
    out(`${req.method} ${path} auth=${auth}`);
    const S = st(); let m;
    const accounts = Array.from({ length: S.accounts }, (_, i) => ({ id: i ? "1".repeat(32) : account, name: `probe-${i}` }));
    const ri = { page: 1, per_page: 50, count: accounts.length, total_count: accounts.length, total_pages: 1 };
    if (path === "/user/tokens/verify") return env(res, 200, { id: "p48", status: "active" });
    if (path === "/user") return env(res, 200, { id: "u", email: "probe@example.test" });
    if (path === "/accounts") return env(res, 200, accounts, [], { result_info: ri });
    if (path === "/memberships") return env(res, 200, accounts.map((a) => ({ id: "m" + a.id, account: a, status: "accepted" })), [], { result_info: ri });
    if ((m = path.match(/^\/accounts\/([^/]+)\/workers\/scripts\/([^/]+)\/secrets$/))) {
      const w = m[2]; if (!S.workers.includes(w)) return notFound(res);
      if (req.method === "GET") return env(res, 200, Object.keys(S.secrets[w] || {}).map((name) => ({ name, type: "secret_text" })));
      if (req.method === "PUT") {
        let j = {}; try { j = JSON.parse(body.toString("utf8")); } catch {}
        const t = typeof j.text === "string" ? j.text : ""; const sha = crypto.createHash("sha256").update(t, "utf8").digest("hex");
        out(`SECRET-PUT worker=${w} name=${j.name} len=${Buffer.byteLength(t)} sha12=${sha.slice(0, 12)} nl=${/[\r\n]/.test(t) ? 1 : 0} ` +
            `b64shape=${/^[A-Za-z0-9+/]{43}=$/.test(t) ? 1 : 0} canary=${sha === canarySha ? 1 : 0} account=${m[1] === account ? "literal" : "other"}`);
        (S.secrets[w] ||= {})[j.name] = sha.slice(0, 12); save(S);
        return env(res, 200, { name: j.name, type: "secret_text" });
      }
    }
    if ((m = path.match(/^\/accounts\/([^/]+)\/workers\/scripts\/([^/]+)$/)) && req.method === "PUT") {
      out(`SCRIPT-PUT worker=${m[2]} ct=${/^multipart\/form-data/.test(req.headers["content-type"] || "") ? "multipart" : "other"}`);
      if (!S.workers.includes(m[2])) S.workers.push(m[2]); save(S);
      return env(res, 200, { id: m[2], etag: "p48" });
    }
    env(res, 400, null, [{ code: 9999, message: "p48 stub: route not modelled" }]);
  });
});
s.listen(0, "127.0.0.1", () => fs.writeFileSync(log + ".port", String(s.address().port)));
JS
reset_state(){ printf '{"accounts":%s,"workers":%s,"secrets":{}}' "${1:-1}" "${2:-[]}" > "$STATE"; : > "$SLOG"; }
reset_state
rm -f "$SLOG.port"
node "$STUB" "$SLOG" "$STATE" "$ENV_TOKEN" "$OAUTH_TOKEN" "$CANARY_SHA" "$ACCOUNT" & STUB_PID=$!
trap 'kill "$STUB_PID" 2>/dev/null; rm -f "$SLICES"' EXIT
for _ in $(seq 50); do [ -s "$SLOG.port" ] && break; sleep 0.1; done
API="http://127.0.0.1:$(cat "$SLOG.port")/client/v4"
case "$API" in http://127.0.0.1:[0-9]*) ;; *) log "REFUSED: stub is not on 127.0.0.1"; exit 2;; esac

log "# P48 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD 2>/dev/null || echo none) | source $PROBE_SOURCE | copy $APP"
log "wrangler $("$WR" --version 2>/dev/null | tail -1) (studio's node_modules, through a wrapper in the copy) | openssl $("$OPENSSL" version | cut -d' ' -f1-2) | stub $API"
log "copy: $(copy_source "$APP")"
inside "$APP" "$PROBE_ROOT" && ! inside "$APP" "$STUDIO" || { log "REFUSED: $APP is not under PROBE_ROOT or is inside studio/"; exit 2; }
mkdir -p "$APP/node_modules/.bin"
# The wrapper sets CLOUDFLARE_API_BASE_URL itself (2026-12-04): secret-pipe.sh refuses that variable from outside
# (security re-check fix 3), so G, G2, H, I, J reach the stub only through the wrapper, as wrangler's own env.
printf '#!/bin/sh\nCLOUDFLARE_API_BASE_URL="%s"; export CLOUDFLARE_API_BASE_URL\nexec "%s" "$@"\n' "$API" "$WR" > "$APP/node_modules/.bin/wrangler"; chmod +x "$APP/node_modules/.bin/wrangler"
n_env=$(ls -A "$APP" | grep -c '^\.env' || true)
check "$(ok_if [ "$n_env" = 0 ])" "the copy holds no dotenv file ($n_env)"

# canary slices (12 chars each) for the leak search
: > "$SLICES"; i=0; while [ $((i + 12)) -le ${#CANARY} ]; do printf '%s\n' "${CANARY:$i:12}" >> "$SLICES"; i=$((i + 1)); done
# leaks <path...>: prints the number of files under the paths that hold the canary or a slice of it
leaks(){ local n=0 p; for p in "$@"; do [ -e "$p" ] || continue; n=$((n + $(grep -rlF -f "$SLICES" "$p" 2>/dev/null | wc -l))); done; echo "$n"; }

fresh_home(){   # $1 = with-oauth | no-oauth
  rm -rf "$HOMEDIR" "$TMPD"; mkdir -p "$HOMEDIR/.wrangler/config" "$TMPD"
  rm -rf "$APP/node_modules/.cache" "$APP/.wrangler"
  if [ "$1" = with-oauth ]; then
    printf 'oauth_token = "%s"\nexpiration_time = "2099-01-01T00:00:00.000Z"\nrefresh_token = "p48-fake-refresh"\nscopes = [ "account:read", "user:read", "workers:write" ]\n' \
      "$OAUTH_TOKEN" > "$HOMEDIR/.wrangler/config/default.toml"
  fi
}

log "## sandbox self-check"
e=$(sandbox-exec -p "$SB" node -e 'const s=require("net").connect(9,"192.0.2.1");s.setTimeout(3000);s.on("error",e=>{console.log(e.code);process.exit(0)});s.on("timeout",()=>{console.log("timeout");process.exit(0)});s.on("connect",()=>{console.log("connected");process.exit(0)})')
check "$(ok_if [ "$e" = EPERM ])" "a connect to 192.0.2.1:9 inside the sandbox is denied (got $e)"
r=$(sandbox-exec -p "$SB" node -e 'fetch(process.argv[1]+"/user/tokens/verify").then(r=>console.log(r.status),e=>console.log("error "+e.cause?.code))' "$API")
check "$(ok_if [ "$r" = 200 ])" "the loopback stub answers inside the sandbox (got $r)"
: > "$SLOG"

# runw <case> <token|-> <stdin-source> <wrangler args...>: one sandboxed, non-TTY wrangler call from the copy.
# stdin-source: canary | canary-nl | openssl | none. Output (stdout+stderr) -> $EVID/<case>.out (scanned, not printed).
runw(){
  local c="$1" tok="$2" src="$3"; shift 3; WLOG="$BASEDIR/wlog-$c"; rm -rf "$WLOG"; mkdir -p "$WLOG"
  local -a tokv=(); [ "$tok" = - ] || tokv=("CLOUDFLARE_API_TOKEN=$tok")
  local -a cmd=(sandbox-exec -p "$SB" env -i PATH="$SAFE_PATH" HOME="$HOMEDIR" TMPDIR="$TMPD" WRANGLER_LOG_PATH="$WLOG"
    WRANGLER_SEND_METRICS=false CLOUDFLARE_API_BASE_URL="$API" ${tokv[@]+"${tokv[@]}"} ./node_modules/.bin/wrangler "$@" --env-file /dev/null)
  ( cd "$APP" && case "$src" in
      canary) printf '%s' "$CANARY" | tr -d '\n' | "${cmd[@]}" ;;
      canary-nl) printf '%s\n' "$CANARY" | "${cmd[@]}" ;;
      openssl) "$OPENSSL" rand -base64 32 | tr -d '\n' | "${cmd[@]}" ;;
      none) "${cmd[@]}" < /dev/null ;;
    esac ) > "$EVID/$c.out" 2>&1
  R_EXIT=$?
  log "[$c] wrangler $* --env-file /dev/null | stdin $src | token ${tok/#$ENV_TOKEN/env} | exit $R_EXIT | log files $(find "$WLOG" -type f | wc -l | tr -d ' ')"
  sed 's/^/    stub: /' "$SLOG" | tee -a "$OUT" > /dev/null
}
stub_has(){ grep -qE "$1" "$SLOG"; }
auth_classes(){ grep -oE 'auth=[a-z-]+' "$SLOG" | sort -u | tr '\n' ' '; }

log "## A. worker missing, OAuth login present, token in env, canary piped (the P48 claim)"
fresh_home with-oauth; reset_state 1
runw A "$ENV_TOKEN" canary secret put BETTER_AUTH_SECRET --env staging
check "$R_EXIT" "secret put exits 0"
check "$(t [ "$(grep -cE '^(PUT|GET|POST)' "$SLOG")" -ge 3 ] AND stub_has '^SCRIPT-PUT worker=cimelia-inventory-staging ct=multipart$')" "the missing Worker is created: a draft script PUT (multipart) to cimelia-inventory-staging"
seq_ok=$(grep -E '^(PUT /accounts/[^ ]+/workers/scripts/|SECRET-PUT|SCRIPT-PUT)' "$SLOG" | sed -E 's/ auth=.*//; s/ (name|len|sha12).*//' | tr '\n' '|')
check "$(ok_if [ "$seq_ok" = "PUT /accounts/$ACCOUNT/workers/scripts/cimelia-inventory-staging/secrets|PUT /accounts/$ACCOUNT/workers/scripts/cimelia-inventory-staging|SCRIPT-PUT worker=cimelia-inventory-staging ct=multipart|PUT /accounts/$ACCOUNT/workers/scripts/cimelia-inventory-staging/secrets|SECRET-PUT worker=cimelia-inventory-staging|" ])" "order: secret PUT (10007) -> script PUT -> secret PUT ($seq_ok)"
check "$(ok_if grep -q 'Using fallback value in non-interactive context' "$EVID/A.out")" "the create-Worker question took its non-interactive fallback (no prompt read stdin)"
check "$(t [ "$(grep -c '^SECRET-PUT' "$SLOG")" = 1 ] AND stub_has "^SECRET-PUT worker=cimelia-inventory-staging name=BETTER_AUTH_SECRET len=${#CANARY} sha12=${CANARY_SHA:0:12} nl=0 b64shape=1 canary=1 account=literal$")" "exactly the piped bytes are stored, once (len ${#CANARY}, sha prefix match, no newline)"
check "$(ok_if [ "$(auth_classes)" = "auth=env-token " ])" "every request carries the env token as bearer, none the OAuth token ($(auth_classes))"
check "$(ok_if [ "$(find "$WLOG" -type f | wc -l)" -gt 0 ])" "control: wrangler wrote a log file under WRANGLER_LOG_PATH, so the next check is not empty"
check "$(ok_if [ "$(leaks "$EVID/A.out" "$WLOG" "$HOMEDIR" "$TMPD" "$APP" "$SLOG")" = 0 ])" "no part of the canary in stdout+stderr, WRANGLER_LOG_PATH, HOME, TMPDIR, the copy or the stub log"

log "## B. control: same OAuth login, no token in env (shows the fake login is read, so A's bearer check means something)"
fresh_home with-oauth; reset_state 1
runw B - none secret list --format json --env staging
check "$(ok_if stub_has 'auth=oauth-token')" "without CLOUDFLARE_API_TOKEN the OAuth login is the bearer ($(auth_classes))"

log "## C. worker exists without the secret: one secret PUT, no script PUT"
fresh_home no-oauth; reset_state 1 '["cimelia-inventory-staging"]'
runw C "$ENV_TOKEN" canary secret put BETTER_AUTH_SECRET --env staging
check "$(t [ "$R_EXIT" = 0 ] AND NOT stub_has '^SCRIPT-PUT' AND [ "$(grep -c '^SECRET-PUT.*canary=1' "$SLOG")" = 1 ])" "exit 0, no script PUT, canary stored once"

log "## D. the Y6 pipe with the real openssl: 44 base64 chars, no newline (value never leaves the stub; only flags logged)"
fresh_home no-oauth; reset_state 1
runw D "$ENV_TOKEN" openssl secret put BETTER_AUTH_SECRET --env staging
check "$(t [ "$R_EXIT" = 0 ] AND stub_has '^SECRET-PUT worker=cimelia-inventory-staging name=BETTER_AUTH_SECRET len=44 sha12=[0-9a-f]{12} nl=0 b64shape=1 canary=0')" "openssl rand -base64 32 | tr -d '\\n' stores 44 base64 chars ending '=', no newline"

log "## E. near miss: the same pipe without tr (a trailing newline) - recorded, not a claim"
fresh_home no-oauth; reset_state 1 '["cimelia-inventory-staging"]'
runw E "$ENV_TOKEN" canary-nl secret put BETTER_AUTH_SECRET --env staging
if stub_has 'canary=1'; then info "wrangler 4.170.0 trims the trailing newline (trimTrailingWhitespace): stored bytes equal the canary; tr -d '\\n' is belt and braces"; else info "the trailing newline is kept: $(grep '^SECRET-PUT' "$SLOG" | sed 's/sha12=[^ ]* //')"; fi

log "## F. near miss: WRANGLER_LOG=debug (secret-pipe.sh refuses it) - recorded, not a claim"
fresh_home no-oauth; reset_state 1 '["cimelia-inventory-staging"]'
WLOGF="$BASEDIR/wlog-F"; rm -rf "$WLOGF"; mkdir -p "$WLOGF"
( cd "$APP" && printf '%s' "$CANARY" | sandbox-exec -p "$SB" env -i PATH="$SAFE_PATH" HOME="$HOMEDIR" TMPDIR="$TMPD" WRANGLER_LOG_PATH="$WLOGF" \
    WRANGLER_SEND_METRICS=false WRANGLER_LOG=debug CLOUDFLARE_API_BASE_URL="$API" CLOUDFLARE_API_TOKEN="$ENV_TOKEN" \
    ./node_modules/.bin/wrangler secret put BETTER_AUTH_SECRET --env staging --env-file /dev/null ) > "$EVID/F.out" 2>&1
info "WRANGLER_LOG=debug: exit $?, files holding a canary part: output $(leaks "$EVID/F.out"), WRANGLER_LOG_PATH $(leaks "$WLOGF") (any non-zero is why A8 refuses WRANGLER_LOG)"
rm -rf "$WLOGF"; [ "$(leaks "$EVID/F.out")" = 0 ] || : > "$EVID/F.out"   # never keep a canary-bearing file as evidence

log "## G. Y6 end to end: secret-pipe.sh auth-secret staging (real openssl, worker missing, OAuth login present)"
fresh_home with-oauth; reset_state 1
# runpipe <case> [VAR=value...]: secret-pipe.sh in the sandbox. CLOUDFLARE_API_BASE_URL is NOT in its environment (the
# copy's wrangler wrapper sets it), nor CLOUDFLARE_API_TOKEN (refused since review loop 1): wrangler uses the OAuth
# login in the scratch HOME. Extra VAR=value words go into the script's environment (cases K, K2, K3, L).
# Review loop 3: the script runs DIRECTLY (the runbook form), so its `#!/bin/bash -p` shebang applies; `bash
# secret-pipe.sh` drops -p and is refused with `fail start other`.
runpipe(){
  local c="$1"; shift
  ( cd "$APP" && sandbox-exec -p "$SB" env -i PATH="$SAFE_PATH" HOME="$HOMEDIR" TMPDIR="$TMPD" WRANGLER_SEND_METRICS=false \
      "$@" ./e2e/staging/setup/secret-pipe.sh auth-secret staging ) > "$EVID/$c.out" 2>&1
  R_EXIT=$?
  log "[$c] secret-pipe.sh auth-secret staging | extra env: ${*:-none} | exit $R_EXIT | lines: $(tr '\n' ';' < "$EVID/$c.out")"
  sed 's/^/    stub: /' "$SLOG" | tee -a "$OUT" > /dev/null
}
runpipe G
check "$(t [ "$R_EXIT" = 0 ] AND [ "$(tr '\n' ';' < "$EVID/G.out")" = "ok start;ok source-check;ok whoami;ok pre-secret;ok put;ok readback;" ])" "exit 0 and exactly the App. A7 Y6 lines: ok start, source-check, whoami, pre-secret, put, readback"
check "$(t stub_has '^SCRIPT-PUT worker=cimelia-inventory-staging ct=multipart$' AND [ "$(grep -c '^SECRET-PUT' "$SLOG")" = 1 ] AND stub_has '^SECRET-PUT worker=cimelia-inventory-staging name=BETTER_AUTH_SECRET len=44 .* nl=0 b64shape=1 canary=0 account=literal$')" "the stub Worker is created and one 44-char base64 secret is stored on cimelia-inventory-staging"
check "$(t NOT grep -qE 'scripts/cimelia-inventory(/|$)' "$SLOG")" "no request names the production Worker cimelia-inventory"
check "$(ok_if [ "$(auth_classes)" = "auth=oauth-token " ])" "every request carries the OAuth login (the Y6 credential; no token from outside) ($(auth_classes))"
check "$(ok_if [ -z "$(ls -A "$TMPD")" ])" "secret-pipe.sh left nothing in TMPDIR (its WRANGLER_LOG_PATH is removed at exit)"

pre_out(){ grep -oE '^(ok|fail) pre-secret.*' "$EVID/$1.out" || echo none; }
info "G pre-secret on a missing Worker: $(pre_out G). wrangler 4.170.0 'secret list' turns code 10007/10090 into the UserError 'Worker \"<name>\" (env: staging) not found.' with no '[code: 10007]' (cli.js secretListCommand), so a classifier that looks for '[code: 10007]' or 'HTTP 404' reads it as 'other'"

log "## G2. Y6 with the Worker already there and no secret (the rest of the script past pre-secret)"
fresh_home with-oauth; reset_state 1 '["cimelia-inventory-staging"]'
runpipe G2
check "$(t [ "$R_EXIT" = 0 ] AND [ "$(tr '\n' ';' < "$EVID/G2.out")" = "ok start;ok source-check;ok whoami;ok pre-secret;ok put;ok readback;" ])" "exit 0 and the six ok lines when the Worker exists without the secret"
check "$(t NOT stub_has '^SCRIPT-PUT' AND [ "$(grep -c '^SECRET-PUT' "$SLOG")" = 1 ] AND stub_has '^SECRET-PUT worker=cimelia-inventory-staging name=BETTER_AUTH_SECRET len=44 .* nl=0 b64shape=1 canary=0 account=literal$')" "one 44-char base64 secret stored on cimelia-inventory-staging, no script PUT"
check "$(t NOT grep -qE 'scripts/cimelia-inventory(/|$)' "$SLOG" AND [ "$(auth_classes)" = "auth=oauth-token " ] AND [ -z "$(ls -A "$TMPD")" ])" "no production Worker request, OAuth login only, TMPDIR empty at exit"

log "## H. rerun on the same stub state: fail pre-secret exists, no second put"
: > "$SLOG"; runpipe H
check "$(t [ "$R_EXIT" = 1 ] AND [ "$(tr '\n' ';' < "$EVID/H.out")" = "ok start;ok source-check;ok whoami;fail pre-secret exists;" ] AND NOT stub_has '^SECRET-PUT')" "exit 1 at 'fail pre-secret exists', no secret PUT"

log "## I. two accounts on the login: secret-pipe.sh pins CLOUDFLARE_ACCOUNT_ID to the literal (review loop 1, finding 4)"
fresh_home with-oauth; reset_state 2; runpipe I
check "$(t [ "$R_EXIT" = 0 ] AND [ "$(tr '\n' ';' < "$EVID/I.out")" = "ok start;ok source-check;ok whoami;ok pre-secret;ok put;ok readback;" ])" "with two accounts: exit 0 and the six ok lines (before the pin: 'fail pre-secret other')"
check "$(t [ "$(grep -c '^SECRET-PUT' "$SLOG")" = 1 ] AND stub_has '^SECRET-PUT worker=cimelia-inventory-staging .* account=literal$' AND NOT grep -q "/accounts/1111" "$SLOG")" "one secret stored, on the literal account; no request names the other account"

log "## J. Y6 with a stray wrangler.json in the PARENT folder of the copy (re-check fix 1 end to end; P48c has the controls)"
fresh_home with-oauth; reset_state 1
printf '{ "name": "p48c-parent", "main": "src.js", "compatibility_date": "2025-01-01", "env": { "staging": {}, "production": {} } }\n' > "$BASEDIR/wrangler.json"
runpipe J
rm -f "$BASEDIR/wrangler.json"
check "$(t [ "$R_EXIT" = 0 ] AND [ "$(tr '\n' ';' < "$EVID/J.out")" = "ok start;ok source-check;ok whoami;ok pre-secret;ok put;ok readback;" ])" "exit 0 and the six ok lines with a parent wrangler.json naming p48c-parent"
check "$(t NOT grep -q 'p48c-parent' "$SLOG" AND stub_has '^SECRET-PUT worker=cimelia-inventory-staging name=BETTER_AUTH_SECRET len=44 ' AND [ "$(grep -oE '/workers/scripts/[^/ ]+' "$SLOG" | sort -u | tr '\n' ' ')" = "/workers/scripts/cimelia-inventory-staging " ])" "every Worker request names cimelia-inventory-staging, none the parent's p48c-parent-staging"
check "$(ok_if [ ! -e "$BASEDIR/wrangler.json" ])" "the stray parent wrangler.json is removed after J"

log "## K. CLOUDFLARE_API_BASE_URL set from outside the script (fix 3): refused before any tool runs"
fresh_home with-oauth; reset_state 1
runpipe K CLOUDFLARE_API_BASE_URL="$API"
check "$(t [ "$R_EXIT" = 1 ] AND [ "$(tr '\n' ';' < "$EVID/K.out")" = "fail start other;" ] AND [ ! -s "$SLOG" ])" "exit 1, exactly 'fail start other', and the stub got no request (the value named the live stub, so a missing guard would have reached it)"

log "## K2. CLOUDFLARE_API_TOKEN set from outside (review loop 1, finding 3a): refused before any tool runs"
fresh_home with-oauth; reset_state 1
runpipe K2 CLOUDFLARE_API_TOKEN="$ENV_TOKEN"
check "$(t [ "$R_EXIT" = 1 ] AND [ "$(tr '\n' ';' < "$EVID/K2.out")" = "fail start other;" ] AND [ ! -s "$SLOG" ])" "exit 1, exactly 'fail start other', the stub got no request"

log "## K3. CF_API_BASE_URL (deprecated name, review loop 1 finding 2)"
fresh_home no-oauth; reset_state 1 '["cimelia-inventory-staging"]'
( cd "$APP" && sandbox-exec -p "$SB" env -i PATH="$SAFE_PATH" HOME="$HOMEDIR" TMPDIR="$TMPD" WRANGLER_SEND_METRICS=false \
    CF_API_BASE_URL="$API" CLOUDFLARE_API_TOKEN="$ENV_TOKEN" "$WR" secret list --format json --env staging --config wrangler.jsonc --env-file /dev/null < /dev/null ) > "$EVID/K3c.out" 2>&1
check "$(ok_if stub_has 'workers/scripts/cimelia-inventory-staging/secrets')" "control: real wrangler 4.170.0 (no wrapper) sends requests to CF_API_BASE_URL, so the variable is a real redirect"
fresh_home with-oauth; reset_state 1
runpipe K3 CF_API_BASE_URL="$API"
check "$(t [ "$R_EXIT" = 1 ] AND [ "$(tr '\n' ';' < "$EVID/K3.out")" = "fail start other;" ] AND [ ! -s "$SLOG" ])" "secret-pipe.sh with CF_API_BASE_URL: exit 1, exactly 'fail start other', the stub got no request"

log "## L. an outside variable not on the allow-list (CLOUDFLARE_ENV=production) does not reach wrangler (scrub, finding 3b)"
fresh_home with-oauth; reset_state 1
runpipe L CLOUDFLARE_ENV=production
check "$(t [ "$R_EXIT" = 0 ] AND [ "$(tr '\n' ';' < "$EVID/L.out")" = "ok start;ok source-check;ok whoami;ok pre-secret;ok put;ok readback;" ] AND NOT grep -qE 'scripts/cimelia-inventory(/|$)' "$SLOG")" "six ok lines, every Worker request names cimelia-inventory-staging, none the production Worker"

kill "$STUB_PID" 2>/dev/null
rm -rf "$BASEDIR"/wlog-* "$HOMEDIR" "$TMPD"
check "$(ok_if [ "$(leaks "$EVID")" = 0 ])" "no evidence file holds any part of the canary"
if [ "$FAILS" = 0 ]; then log "VERDICT PASS"; exit 0; else log "VERDICT FAIL ($FAILS checks)"; exit 1; fi
