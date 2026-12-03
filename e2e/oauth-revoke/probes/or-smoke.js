async (page) => {
  // Smoke rows S1–S6 of docs/plans/oauth-revoke-tokens.md §6.3 (run log: e2e/oauth-revoke.smoke.md).
  // Run with Playwright MCP `browser_run_code_unsafe` from a filled copy in e2e/.tmp/ (never edit this file's SET ME
  // block in place). Sign in first with e2e/designer-login.js, same LABEL; this probe only uses that tagged context.
  //
  // - A test app is connected through the REAL consent page (authorize with PKCE + `resource`, click Allow); the
  //   loopback callback is intercepted with page.route, so nothing listens on 127.0.0.1:33418.
  // - Tokens stay inside the Playwright process (on the context object); the return holds only ids, statuses,
  //   counts, texts and evidence file names. Never cookies, tokens or passwords.
  // - Console errors, page errors, failed requests and 4xx/5xx responses are collected for every page it opens.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';            // your own dev server
  const TRUSTED_ORIGIN = 'http://localhost:<PORT>';  // its BETTER_AUTH_URL
  const LABEL = '<label>';                           // the label designer-login.js tagged
  const ROW = '<row>';                               // 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6'
  const WIDTH = 0;                                   // 1280 or 375 (height 800 / 812)
  const LOCALES = [];                                // S4 only: e.g. ['en', 'pl']
  const EVIDENCE = '<dir>';                          // e.g. 'studio/e2e/evidence/oauth-revoke' (git-ignored)
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if ([BASE, TRUSTED_ORIGIN, LABEL, ROW, EVIDENCE].some((v) => v.includes('<')) || !WIDTH) throw new Error('or-smoke.js: fill the SET ME block first');
  if (!LOCAL.test(BASE) || !LOCAL.test(TRUSTED_ORIGIN)) throw new Error('BASE and TRUSTED_ORIGIN must be local origins');
  if (!/^S[1-6]$/.test(ROW)) throw new Error('ROW must be S1..S6');

  const browser = page.context().browser();
  const ctx = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}: run e2e/designer-login.js first`);
  ctx.__or = ctx.__or ?? {};
  const HEIGHT = WIDTH <= 400 ? 812 : 800;
  const CB = 'http://127.0.0.1:33418/callback';
  const MCP = BASE + '/mcp';
  const tag = `${ROW.toLowerCase()}-${WIDTH}`;
  const out = { row: ROW, width: WIDTH, evidence: [], console: [], failed: [] };

  // ── helpers ──
  const b64url = (buf) => Buffer.from(buf).toString('base64url');
  function watch(p, name) {
    p.on('console', (m) => { if (m.type() === 'error') out.console.push(`${name}: ${m.text().replace(/\s+/g, ' ').slice(0, 1200)} on page ${p.url().replace(BASE, '').split('?')[0]}`); });
    p.on('pageerror', (e) => out.console.push(`${name} pageerror: ${String(e).slice(0, 200)}`));
    p.on('requestfailed', (r) => { if (!r.url().startsWith('http://127.0.0.1:33418/')) out.failed.push(`${name}: ${r.method()} ${r.url().replace(BASE, '')} ${r.failure()?.errorText}`); });
    p.on('response', (r) => { if (r.status() >= 400) out.failed.push(`${name}: ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
    return p;
  }
  async function shot(p, name) {
    const file = `${EVIDENCE}/${name}.png`;
    await p.screenshot({ path: file, scale: 'css' });
    out.evidence.push(file.split('/').slice(-2).join('/'));
  }
  async function title(p) {
    if (!/Cimelia/.test(await p.title())) throw new Error(`not Cimelia on ${BASE}`);
  }
  const listed = (p, name) => p.locator('span.font-medium', { hasText: name }).count();
  const rowOf = (p, name) =>
    p.locator('div', { has: p.locator('span.font-medium', { hasText: name }) })
      .filter({ has: p.locator('button[name="intent"][value="revoke"]') })
      .last();
  async function setLocale(locale) {
    const r = await ctx.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale } });
    if (r.status() !== 200) throw new Error(`update-user: HTTP ${r.status()}`);
  }

  /** The MCP client's own calls: Node fetch, no browser cookies (a real client has none; with the session cookie and
   *  no Origin, Better Auth's CSRF check answers 403, seen in the first S1 attempt). */
  async function client(path, form) {
    const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    const text = await r.text();
    let body = {};
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, body };
  }
  /** Registers (or reuses) a client and connects it through the real consent page. Returns statuses only. */
  async function connect(c, p, name, clientId) {
    if (!clientId) {
      const reg = await c.request.post(BASE + '/api/auth/oauth2/register', {
        headers: { origin: TRUSTED_ORIGIN },
        data: { client_name: name, application_type: 'native', redirect_uris: [CB], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
      });
      if (reg.status() >= 300) throw new Error(`register: HTTP ${reg.status()}`);
      clientId = (await reg.json()).client_id;
    }
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: CB, scope: 'openid profile email offline_access', state: 's', code_challenge: challenge, code_challenge_method: 'S256', resource: MCP });
    let callback = null;
    await p.route('http://127.0.0.1:33418/**', (route) => { if (route.request().url().startsWith(CB)) callback = route.request().url(); return route.fulfill({ status: 200, contentType: 'text/plain', body: 'callback reached' }); });
    await p.goto(BASE + '/api/auth/oauth2/authorize?' + q);
    const consentUrl = new URL(p.url());
    const consentPage = consentUrl.pathname === '/oauth/consent';
    if (consentPage) {
      await p.locator('button[name="decision"][value="allow"]').click();
      await p.waitForURL((u) => u.href.startsWith(CB), { timeout: 15000 });
    }
    await p.unroute('http://127.0.0.1:33418/**');
    const code = callback ? new URL(callback).searchParams.get('code') : null;
    if (!code) return { clientId, consentPage, code: false, token: null };
    const tok = await client('/api/auth/oauth2/token', { grant_type: 'authorization_code', code, redirect_uri: CB, client_id: clientId, code_verifier: verifier, resource: MCP });
    ctx.__or[name] = { clientId, refresh: tok.body.refresh_token, access: tok.body.access_token };
    return { clientId, consentPage, code: true, token: tok.status, jwt: (tok.body.access_token ?? '').split('.').length === 3 };
  }
  async function refreshStatus(c, name) {
    const g = ctx.__or[name];
    const r = await client('/api/auth/oauth2/token', { grant_type: 'refresh_token', refresh_token: g.refresh, client_id: g.clientId });
    if (r.status === 200) g.refresh = r.body.refresh_token;
    return { status: r.status, error: r.body.error ?? null };
  }
  async function mcpStatus(c, name) {
    const r = await fetch(MCP, {
      method: 'POST',
      headers: { authorization: `Bearer ${ctx.__or[name].access}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    await r.arrayBuffer();
    return r.status;
  }
  /** Clicks Disconnect for `name` and waits for the POST answer. */
  async function disconnect(p, name) {
    const [res] = await Promise.all([
      p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.startsWith('/settings'), { timeout: 15000 }),
      rowOf(p, name).locator('button[name="intent"][value="revoke"]').click(),
    ]);
    await p.waitForLoadState('networkidle');
    return { status: res.status(), path: new URL(res.url()).pathname };
  }
  async function overflow(p) {
    return p.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  }

  // ── rows ──
  if (ROW === 'S1' || ROW === 'S2') {
    const p = watch(await ctx.newPage(), 'tab');
    await p.setViewportSize({ width: WIDTH, height: HEIGHT });
    const name = `${ROW} app ${WIDTH} ${Date.now()}`;
    out.connect = await connect(ctx, p, name);
    await p.goto(BASE + '/settings');
    await title(p);
    out.listedBefore = await listed(p, name);
    out.mcpBefore = await mcpStatus(ctx, name);
    await shot(p, `${tag}-before`);
    out.post = await disconnect(p, name);
    out.listedAfter = await listed(p, name);
    out.alertAfter = await p.locator('[role="alert"]').count();
    out.overflow = await overflow(p);
    await shot(p, `${tag}-after`);
    out.refreshAfter = await refreshStatus(ctx, name);
    out.mcpAfter = await mcpStatus(ctx, name);
    ctx.__or.lastS1 = name;
    ctx.__or.lastS1Page = p; // S6 reloads this page
    return out;
  }

  if (ROW === 'S6') {
    const name = ctx.__or.lastS1;
    const p = ctx.__or.lastS1Page;
    if (!name || !p || p.isClosed()) throw new Error('S6 needs S1 (or S2) run first in this context');
    watch(p, 'tab');
    await p.setViewportSize({ width: WIDTH, height: HEIGHT });
    await p.reload();
    out.app = name.replace(/\d{10,}/, '<ts>');
    out.listedAfterReload = await listed(p, name);
    await shot(p, `${tag}-reload`);
    // Remount through client navigation: away to /designs by the sidebar link, then Back.
    const link = p.locator('a[href="/designs"]:visible').first();
    if (await link.count()) {
      await link.click();
      await p.waitForURL(/\/designs$/);
      await p.goBack();
      await p.waitForURL(/\/settings$/);
      out.remount = 'link to /designs, then Back';
    } else {
      await p.goto(BASE + '/designs');
      await p.goto(BASE + '/settings');
      out.remount = 'page loads /designs then /settings (no visible sidebar link)';
    }
    out.listedAfterRemount = await listed(p, name);
    await shot(p, `${tag}-remount`);
    await p.close();
    delete ctx.__or.lastS1Page;
    return out;
  }

  if (ROW === 'S3') {
    const off = await browser.newContext({ javaScriptEnabled: false, viewport: { width: WIDTH, height: HEIGHT } });
    try {
      await off.addCookies(await ctx.cookies()); // the LABEL context's own session, never the default page's
      const p = watch(await off.newPage(), 'nojs');
      const name = `S3 app ${WIDTH} ${Date.now()}`;
      out.connect = await connect(off, p, name);
      await p.goto(BASE + '/settings');
      await title(p);
      // Playwright's evaluate runs even with page JS off, so check the page's own inline script instead: with JS off it
      // never sets window.__reactRouterContext. Blocked module scripts show up in `failed` as `csp`.
      out.jsOff = (await p.evaluate(() => typeof window.__reactRouterContext)) === 'undefined' ? 'JS disabled' : 'page script ran (unexpected)';
      out.listedBefore = await listed(p, name);
      await shot(p, `${tag}-before`);
      const [res] = await Promise.all([
        p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.startsWith('/settings')),
        rowOf(p, name).locator('button[name="intent"][value="revoke"]').click(),
      ]);
      await p.waitForLoadState('load');
      out.post = { status: res.status(), path: new URL(res.url()).pathname + new URL(res.url()).search, type: res.request().resourceType() };
      out.urlAfter = new URL(p.url()).pathname;
      out.listedAfter = await listed(p, name);
      await shot(p, `${tag}-after`);
      out.refreshAfter = await refreshStatus(off, name);
      return out;
    } finally {
      await off.close();
    }
  }

  if (ROW === 'S4') {
    if (!LOCALES.length) throw new Error('S4 needs LOCALES');
    out.locales = {};
    for (const locale of LOCALES) {
      await setLocale(locale);
      const t1 = watch(await ctx.newPage(), `tab1-${locale}`);
      const t2 = watch(await ctx.newPage(), `tab2-${locale}`);
      for (const p of [t1, t2]) await p.setViewportSize({ width: WIDTH, height: HEIGHT });
      const name = `S4 app ${locale} ${WIDTH} ${Date.now()}`;
      const r = { connect: await connect(ctx, t1, name) };
      await t1.goto(BASE + '/settings');
      await t2.goto(BASE + '/settings');
      await title(t2);
      r.lang = await t2.evaluate(() => document.documentElement.lang);
      r.listedTab2Before = await listed(t2, name);
      r.post1 = await disconnect(t1, name);
      r.listedTab1After = await listed(t1, name);
      r.post2 = await disconnect(t2, name);
      const alert = t2.locator('[role="alert"]');
      // The action answer arrives before React renders it: wait for the alert (first run counted 0 while the
      // screenshot taken a moment later showed it).
      r.alertWaitMs = await (async () => { const t0 = Date.now(); try { await alert.first().waitFor({ state: 'visible', timeout: 5000 }); return Date.now() - t0; } catch { return 'timeout 5000'; } })();
      r.alertCount = await alert.count();
      r.alertText = r.alertCount ? (await alert.first().innerText()).trim() : null;
      r.alertBox = r.alertCount ? await alert.first().boundingBox() : null;
      r.alertColor = r.alertCount ? await alert.first().evaluate((el) => getComputedStyle(el).color) : null;
      r.listedTab2After = await listed(t2, name);
      r.overflow = await overflow(t2);
      if (r.alertCount) await alert.first().scrollIntoViewIfNeeded();
      await shot(t2, `${tag}-${locale}-tab2`);
      // Remount: reload tab 2. The alert belongs to the failed POST, so it should be gone; the app stays gone.
      await t2.reload();
      r.alertAfterReload = await t2.locator('[role="alert"]').count();
      r.listedTab2AfterReload = await listed(t2, name);
      out.locales[locale] = r;
      await t1.close();
      await t2.close();
    }
    await setLocale('en');
    return out;
  }

  if (ROW === 'S5') {
    const p = watch(await ctx.newPage(), 'tab');
    await p.setViewportSize({ width: WIDTH, height: HEIGHT });
    const name = `S5 app ${WIDTH} ${Date.now()}`;
    out.first = await connect(ctx, p, name);
    const oldRefresh = ctx.__or[name].refresh;
    await p.goto(BASE + '/settings');
    await title(p);
    out.listedFirst = await listed(p, name);
    out.post = await disconnect(p, name);
    out.listedAfterDisconnect = await listed(p, name);
    out.again = await connect(ctx, p, name, out.first.clientId);
    await p.goto(BASE + '/settings');
    out.listedAgain = await listed(p, name);
    await shot(p, `${tag}-again`);
    out.mcpNew = await mcpStatus(ctx, name);
    out.refreshNew = await refreshStatus(ctx, name);
    const g = ctx.__or[name];
    const newRefresh = g.refresh;
    g.refresh = oldRefresh;
    out.refreshOld = await refreshStatus(ctx, name);
    g.refresh = newRefresh;
    out.overflow = await overflow(p);
    await p.close();
    return out;
  }
}
