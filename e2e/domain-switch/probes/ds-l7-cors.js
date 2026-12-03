async (page) => {
  // Row L7 (U10): a browser fetch from another origin to <OLD>/.well-known/oauth-protected-resource/mcp, while OLD
  // answers 308 (server: e2e/domain-switch/dev.sh 127.0.0.1). Does the browser follow the 308 with the Worker's
  // CORS headers on it? Controls show what happens to a cross-origin 308 WITHOUT CORS headers.
  // Needs the helper page server: node e2e/domain-switch/cors-helper.mjs (HELPER below).
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';      // canonical origin (BETTER_AUTH_URL of the e2e server)
  const OLD = 'http://127.0.0.1:<PORT>';       // the redirected host, same port
  const HELPER = 'http://localhost:<HELPER_PORT>';  // page origin, served by cors-helper.mjs
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, OLD, HELPER].some((v) => v.includes('<'))) throw new Error('ds-l7-cors.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || !LOCAL.test(OLD) || !LOCAL.test(HELPER)) throw new Error('BASE, OLD and HELPER must be local origins');
  const LABEL = 'tester-ds-l7';
  const browser = page.context().browser();
  const prev = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (prev) await prev.close();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  ctx.__e2eLabel = LABEL;
  const p = await ctx.newPage();
  const consoleErrors = [];
  p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 220)); });
  const hops = [];
  p.on('response', (r) => { if (!r.url().startsWith(HELPER + '/') || r.url() !== HELPER + '/') hops.push(`${r.request().method()} ${r.url()} ${r.status()} acao=${r.headers()['access-control-allow-origin'] ?? '-'}`); });
  await p.goto(HELPER + '/');
  const helperAlt = HELPER.replace('localhost', '127.0.0.1'); // same server, a different origin from the page

  const cases = {
    a_direct_canonical: [BASE + '/.well-known/oauth-protected-resource/mcp', {}],
    b_old_protected_resource: [OLD + '/.well-known/oauth-protected-resource/mcp', {}],
    c_old_auth_server_metadata: [OLD + '/.well-known/oauth-authorization-server/api/auth', {}],
    d_control_308_without_cors: [helperAlt + '/nocors-308', {}],
    e_control_old_login_no_cors: [OLD + '/login', {}],
    f_old_mcp_post_simple: [OLD + '/mcp', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }],
    g_old_mcp_post_preflighted: [OLD + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer not-a-real-token' }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' }],
  };
  const out = { pageOrigin: new URL(p.url()).origin, cases: {} };
  for (const [name, [url, init]] of Object.entries(cases)) {
    hops.push(`--- ${name}`);
    out.cases[name] = await p.evaluate(async ([url, init]) => {
      try {
        const r = await fetch(url, init);
        let resource = null;
        try { const j = await r.clone().json(); resource = j.resource ?? j.issuer ?? null; } catch {}
        return { ok: r.ok, status: r.status, redirected: r.redirected, finalUrl: r.url, resourceOrIssuer: resource, wwwAuthenticate: r.headers.get('www-authenticate') };
      } catch (e) {
        return { error: `${e.name}: ${e.message}` };
      }
    }, [url, init]);
  }
  out.hops = hops;
  out.consoleErrors = consoleErrors;
  await ctx.close();
  return out;
}
