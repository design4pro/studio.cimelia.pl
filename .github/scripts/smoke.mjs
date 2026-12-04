// Smoke check after a deploy (plan docs/plans/studio-staging.md App. A1.6). No token, no Access credentials.
// List L. Imports only node: built-ins and a sibling (A2 rule 7). Each check retries for up to a minute
// while the new version spreads.
// usage: node .github/scripts/smoke.mjs <staging|production>
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { TARGETS } from "./wrangler-config-check.mjs";

const TRIES = 12;
const WAIT_MS = 5000;

async function get(url) {
  const res = await fetch(url, { redirect: "manual", headers: { "user-agent": "deploy-smoke" }, signal: AbortSignal.timeout(10000) });
  const body = await res.text();
  return { status: res.status, headers: res.headers, body };
}

const noindex = (r) => /noindex/i.test(r.headers.get("x-robots-tag") ?? "");

/** Checks for one target: [description, path, predicate(res) -> problem string or null]. */
export function checksFor(target) {
  const t = TARGETS[target];
  if (!t) throw new Error(`unknown target "${target}"`);
  const issuer = `${t.site}/api/auth`;
  const metadata = (r) => {
    if (r.status !== 200) return `status ${r.status}, expected 200`;
    let j;
    try { j = JSON.parse(r.body); } catch { return "body is not JSON"; }
    if (j.issuer !== issuer) return `issuer ${JSON.stringify(j.issuer)}, expected ${issuer}`;
    if (target === "staging" && !noindex(r)) return "X-Robots-Tag lacks noindex";
    if (target === "production" && r.headers.has("x-robots-tag")) return "production must not send X-Robots-Tag";
    return null;
  };
  const status = (code) => (r) => (r.status === code ? null : `status ${r.status}, expected ${code}`);
  const mcp401 = (r) => (r.status !== 401 ? `status ${r.status}, expected 401`
    : r.headers.has("www-authenticate") ? null : "401 without WWW-Authenticate");

  if (target === "staging") {
    const toAccess = (r) => {
      if (r.status !== 302) return `status ${r.status}, expected 302 to Access`;
      let host = "";
      try { host = new URL(r.headers.get("location") ?? "").hostname; } catch { /* empty */ }
      return host === t.accessLoginHost ? null : `redirects to ${JSON.stringify(host)}, expected ${t.accessLoginHost}`;
    };
    return [
      ["auth server metadata", "/.well-known/oauth-authorization-server/api/auth", metadata],
      ["protected resource metadata", "/.well-known/oauth-protected-resource/mcp", status(200)],
      ["/mcp without a token", "/mcp", mcp401],
      ["robots.txt disallow-all", "/robots.txt", (r) => (r.status === 200 && /^Disallow: \/\s*$/m.test(r.body) ? null : `status ${r.status} or no "Disallow: /"`)],
      ["/ behind Access", "/", toAccess],
      ["/signup behind Access", "/signup", toAccess],
      ["/favicon.ico behind Access", "/favicon.ico", toAccess],
    ];
  }
  const noRobots = (inner) => (r) => (r.headers.has("x-robots-tag") ? "production must not send X-Robots-Tag" : inner(r));
  return [
    ["/ answers", "/", noRobots((r) => (r.status === 200 || r.status === 302 ? null : `status ${r.status}, expected 200 or 302`))],
    ["auth server metadata", "/.well-known/oauth-authorization-server/api/auth", metadata],
    ["protected resource metadata", "/.well-known/oauth-protected-resource/mcp", status(200)],
    ["/mcp without a token", "/mcp", mcp401],
    ["/favicon.ico", "/favicon.ico", noRobots(status(200))],
  ];
}

async function run(target) {
  const site = TARGETS[target].site;
  let failed = 0;
  for (const [name, path, check] of checksFor(target)) {
    let problem = "not run";
    for (let i = 0; i < TRIES; i++) {
      try { problem = check(await get(site + path)); } catch (e) { problem = e instanceof Error ? e.message : String(e); }
      if (problem === null) break;
      await sleep(WAIT_MS);
    }
    if (problem === null) console.log(`ok ${name} (${path})`);
    else { failed++; console.error(`::error::smoke ${name} (${path}): ${problem}`); }
  }
  if (failed) process.exit(1);
  console.log(`smoke ok: ${site}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv[2]).catch((e) => { console.error(`::error::smoke: ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
}
