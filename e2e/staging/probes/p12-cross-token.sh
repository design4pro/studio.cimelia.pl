#!/usr/bin/env bash
# P12 (plan docs/plans/studio-staging.md §3.5, §6.1 T6, §7.1; by hand in 0b with e2e/staging/p12/, a scratch folder).
# Claim: an MCP access token issued by one instance gets 401 on the other instance's /mcp. Each environment has its
#   own D1 (so its own JWKS signing keys), its own auth secret and its own issuer (BETTER_AUTH_URL).
# Two local instances A and B of the same tree (react-router dev, the vite plugin, local D1/R2 state per instance,
#   a throwaway auth secret per instance made here and never printed). Per instance, over HTTP like a real MCP
#   client: sign up a throwaway e2e+p12-...@example.test user, register a public native client, authorize with PKCE
#   (resource <base>/mcp), consent, token. Then POST /mcp tools/list with each token on each instance.
# Expected: A->A and B->B 200 with tools (controls); A->B and B->A 401; near misses: no token 401, a token with its
#   last character changed 401.
# LOCAL ONLY: both servers listen on 127.0.0.1; passwords are made inside the client and never leave it; the output
#   holds only statuses, the token's iss/aud claims and a tool count. No wrangler API call.
#
# Usage: PROBE_ROOT=<abs dir outside studio/> [STORE_DIR=<pnpm store>] [PROBE_SOURCE=head|worktree] \
#          [P12_PORT_A=5391] [P12_PORT_B=5392] bash e2e/staging/probes/p12-cross-token.sh
# Evidence: e2e/.tmp/probes/p12/   Verdict: the last lines are "VERDICT PASS" or "VERDICT FAIL (<n> checks)".
source "$(dirname "$0")/lib.sh"
evid_init p12
PA="${P12_PORT_A:-5391}"; PB="${P12_PORT_B:-5392}"
ROOT="$PROBE_ROOT/p12"; APP="$ROOT/app"; CFG="$APP/e2e/staging/p12-probe"
FAILS=0
check(){ if [ "$1" = 0 ]; then log "  PASS $2"; else log "  FAIL $2"; FAILS=$((FAILS+1)); fi; }
PIDS=""
cleanup(){ for p in $PIDS; do kill "$p" 2>/dev/null; done
  for port in "$PA" "$PB"; do for q in $(lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null); do kill "$q" 2>/dev/null; done; done; }
trap cleanup EXIT
for port in "$PA" "$PB"; do lsof -ti "tcp:$port" -sTCP:LISTEN >/dev/null 2>&1 && { echo "FAIL port $port is busy" >&2; exit 1; }; done

log "# P12 run $(date -u +%FT%TZ) | studio HEAD $(git -C "$STUDIO" rev-parse --short HEAD) | source $PROBE_SOURCE | app copy $APP | A :$PA, B :$PB"
log "copy: $(copy_source "$APP")"
install_deps "$APP" || { log "FAIL install (see install log)"; exit 1; }
log "wrangler $("$APP/node_modules/.bin/wrangler" --version 2>/dev/null | tail -1)"

# ---------- probe-only config in the copy (as 0b's e2e/staging/p12/): no secrets file, vars and secret from env.
mkdir -p "$CFG"
cat > "$CFG/wrangler.jsonc" <<'JSON'
// PROBE COPY ONLY (P12). Never deployed: no routes, no workers_dev. BETTER_AUTH_SECRET and the vars come from env.
{
	"name": "cimelia-inventory-e2e-p12",
	"compatibility_date": "2026-11-29",
	"compatibility_flags": ["nodejs_compat"],
	"main": "../../../workers/app.ts",
	"vars": { "APP_ENV": "production", "BETTER_AUTH_URL": "http://localhost:5391", "AUTH_EXTRA_ORIGINS": "", "REDIRECT_HOSTS": "", "SIGNUP_OPEN": "true" },
	"secrets": { "required": ["BETTER_AUTH_SECRET"] },
	"d1_databases": [{ "binding": "DB", "database_name": "cimelia-inventory", "database_id": "00000000-0000-4000-8000-0000000000c1", "migrations_dir": "../../../migrations" }],
	"r2_buckets": [{ "binding": "IMAGES", "bucket_name": "p12-probe-images" }]
}
JSON
cat > "$CFG/vite.config.ts" <<'TS'
// PROBE COPY ONLY (P12): the app's vite config, with local state from P12_STATE so A and B never share a database.
import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import base from "../../../vite.config";
const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const STATE = process.env.P12_STATE;
if (!STATE) throw new Error("P12_STATE is not set");
export default defineConfig({
  root: ROOT,
  cacheDir: STATE + "/vite-cache",
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" }, configPath: ROOT + "e2e/staging/p12-probe/wrangler.jsonc", persistState: { path: STATE } }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: base.resolve,
  server: { ...base.server, cors: false },
});
TS
cat > "$ROOT/p12-client.mjs" <<'JS'
// P12 client. Tokens and passwords stay in this process; prints statuses, iss/aud and PASS/FAIL lines only.
const [BASE_A, BASE_B] = process.argv.slice(2);
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
for (const b of [BASE_A, BASE_B]) if (!LOCAL.test(b)) throw new Error(`not a local origin: ${b}`);
if (BASE_A === BASE_B) throw new Error("A and B must differ");
const CB = "http://127.0.0.1:33418/callback";
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const cookieOf = (res) => res.headers.getSetCookie().filter((c) => !/;\s*Max-Age=0/i.test(c)).map((c) => c.split(";")[0]).join("; ");
async function issue(base) {
  const creds = { email: `e2e+p12-${Date.now()}-${crypto.randomUUID().slice(0, 8)}@example.test`, password: `p12-${crypto.randomUUID()}` };
  const su = await fetch(`${base}/api/auth/sign-up/email`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ name: "P12 probe", ...creds }) });
  if (su.status !== 200) throw new Error(`${base} sign-up: HTTP ${su.status}`);
  const cookie = cookieOf(su);
  const reg = await fetch(`${base}/api/auth/oauth2/register`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "P12 probe", application_type: "native", redirect_uris: [CB], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) });
  if (reg.status >= 300) throw new Error(`${base} register: HTTP ${reg.status}`);
  const clientId = (await reg.json()).client_id;
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CB, scope: "openid profile email offline_access", state: "s", code_challenge: challenge, code_challenge_method: "S256", resource: `${base}/mcp` });
  const az = await fetch(`${base}/api/auth/oauth2/authorize?${q}`, { headers: { cookie }, redirect: "manual" });
  let loc = az.headers.get("location") ?? "";
  if (az.status === 200 && (az.headers.get("content-type") ?? "").includes("json")) loc = (await az.json()).url ?? "";
  if (![200, 302].includes(az.status) || !loc.includes("/oauth/consent")) throw new Error(`${base} authorize: HTTP ${az.status} -> ${loc.split("?")[0]}`);
  const cs = await fetch(`${base}/api/auth/oauth2/consent`, { method: "POST", headers: { "content-type": "application/json", origin: base, cookie }, body: JSON.stringify({ accept: true, oauth_query: new URL(loc, base).search.slice(1) }) });
  if (cs.status !== 200) throw new Error(`${base} consent: HTTP ${cs.status}`);
  const code = new URL((await cs.json()).url).searchParams.get("code");
  const tk = await fetch(`${base}/api/auth/oauth2/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CB, client_id: clientId, code_verifier: verifier, resource: `${base}/mcp` }).toString() });
  const body = await tk.json();
  if (tk.status !== 200 || !body.access_token) throw new Error(`${base} token: HTTP ${tk.status} ${body.error ?? ""}`);
  const parts = body.access_token.split(".");
  const claims = parts.length === 3 ? JSON.parse(Buffer.from(parts[1], "base64url").toString()) : null;
  return { access: body.access_token, jwt: parts.length === 3, iss: claims?.iss, aud: claims?.aud };
}
async function mcp(base, token) {
  const headers = { accept: "application/json, text/event-stream", "content-type": "application/json" };
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  const r = await fetch(`${base}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const text = await r.text();
  return { status: r.status, wwwAuth: r.headers.get("www-authenticate")?.slice(0, 70) ?? null, tools: r.status === 200 ? (text.match(/"name"\s*:/g) ?? []).length : null };
}
const a = await issue(BASE_A), b = await issue(BASE_B);
console.log(`INFO token A: jwt=${a.jwt} iss=${a.iss} aud=${JSON.stringify(a.aud)}`);
console.log(`INFO token B: jwt=${b.jwt} iss=${b.iss} aud=${JSON.stringify(b.aud)}`);
const flip = (t) => t.slice(0, -1) + (t.endsWith("A") ? "B" : "A");
const cases = [
  ["A token -> A /mcp (control)", BASE_A, a.access, 200],
  ["B token -> B /mcp (control)", BASE_B, b.access, 200],
  ["A token -> B /mcp", BASE_B, a.access, 401],
  ["B token -> A /mcp", BASE_A, b.access, 401],
  ["no token -> B /mcp (near miss)", BASE_B, undefined, 401],
  ["A token, last char changed -> A /mcp (near miss)", BASE_A, flip(a.access), 401],
];
let fails = 0;
for (const [label, base, tok, want] of cases) {
  const r = await mcp(base, tok);
  const ok = r.status === want && (want !== 200 || r.tools > 0);
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${r.status} (want ${want})${r.tools != null ? ` tools=${r.tools}` : ""}${r.wwwAuth ? ` www-authenticate: ${r.wwwAuth}` : ""}`);
}
const issOk = a.iss && b.iss && a.iss !== b.iss;
console.log(`${issOk ? "PASS" : "FAIL"} the issuers differ (${a.iss} vs ${b.iss})`);
process.exit(fails || !issOk ? 1 : 0);
JS

# ---------- start A and B
start(){ # $1 A|B $2 port
  local st="$ROOT/state-$1"; rm -rf "$st"; mkdir -p "$st"
  (umask 077; openssl rand -hex 32 > "$ROOT/auth-secret-$1")
  ( cd "$APP" && env -u CLOUDFLARE_ENV ./node_modules/.bin/wrangler d1 migrations apply DB --local -c e2e/staging/p12-probe/wrangler.jsonc --persist-to "$st" ) > "$EVID/migrate-$1.log" 2>&1 < /dev/null \
    || { log "FAIL migrate $1"; exit 1; }
  ( cd "$APP" && export P12_STATE="$st" BETTER_AUTH_SECRET="$(cat "$ROOT/auth-secret-$1")" BETTER_AUTH_URL="http://localhost:$2" \
      AUTH_EXTRA_ORIGINS="" REDIRECT_HOSTS="" APP_ENV=production && unset CLOUDFLARE_ENV && \
      exec ./node_modules/.bin/react-router dev . --config e2e/staging/p12-probe/vite.config.ts --port "$2" --strictPort --host 127.0.0.1 ) \
    > "$EVID/dev-$1.log" 2>&1 &
  PIDS="$PIDS $!"
}
start A "$PA"; start B "$PB"
for port in "$PA" "$PB"; do
  up=no; for _ in $(seq 120); do curl -s -o /dev/null --max-time 5 -w '%{http_code}' "http://127.0.0.1:$port/login" | grep -q '^200$' && { up=yes; break; }; sleep 1; done
  [ $up = yes ]; check $? "server on :$port answers GET /login 200"
done
[ $FAILS = 0 ] || { log "VERDICT FAIL (servers did not start; see dev-*.log)"; exit 1; }

log ""; log "## cross-token matrix"
node "$ROOT/p12-client.mjs" "http://localhost:$PA" "http://localhost:$PB" > "$EVID/client.out" 2>&1; code=$?
while IFS= read -r l; do case "$l" in PASS*) check 0 "${l#PASS }";; FAIL*) check 1 "${l#FAIL }";; *) log "  ${l:0:220}";; esac; done < "$EVID/client.out"
[ $code = 0 ] || [ $FAILS -gt 0 ] || check 1 "client exited $code (see client.out)"

log ""
[ $FAILS = 0 ] && log "VERDICT PASS" || log "VERDICT FAIL ($FAILS checks)"
log "done $(date -u +%FT%TZ)"
exit $([ $FAILS = 0 ] && echo 0 || echo 1)
