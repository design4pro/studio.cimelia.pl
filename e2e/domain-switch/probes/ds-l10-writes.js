async (page) => {
  // Row L10 (AC23, U19, plan §3.14): the app's own writes still pass the same-origin check on the dev server.
  // Server: e2e/domain-switch/dev.sh 127.0.0.1 (canonical BASE, OLD redirects). Fresh contexts made here:
  //   JS on  (LABEL):        sign-up form, sign-out, sign-in form, theme + language (/preferences fetcher), create a
  //                          location, catalog create (manual), design create + autosave, OAuth consent "Allow",
  //                          Settings revoke. After hydration these are .data / fetch requests.
  //   JS off (LABEL + '-nojs'): sign-up, sign-out, sign-in, create a location: real document form POSTs.
  // Every non-GET request the browser sends is logged with its Origin header, the request URL's origin and the status.
  // Then: a write to OLD (the redirected host) from the page that ds-l9-backoff.js left open on OLD (OLD_PAGE_LABEL,
  // optional) and from this context's `request` with foreign Origins: expect 308 on OLD, 403 on BASE.
  // Passwords are made inside this function and never returned. Returns ids, statuses and origins only.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const OLD = 'http://127.0.0.1:<PORT>';
  const LABEL = '<label>';
  const OLD_PAGE_LABEL = '<label or empty>'; // the ds-l9 context whose page B is still open on OLD, or ''
  const VIEWPORT = { width: 0, height: 0 }; // 375x812 or 1280x800
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  const EVIDENCE_DIR = 'studio/e2e/evidence/domain-switch'; // relative to the MCP server's cwd (project root)
  if ([BASE, OLD, LABEL, OLD_PAGE_LABEL].some((v) => v.includes('<')) || !VIEWPORT.width) throw new Error('ds-l10-writes.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  if (!LOCAL.test(OLD)) throw new Error('OLD must be a local origin');
  const browser = page.context().browser();
  const W = VIEWPORT.width;
  const pw = () => { const b = new Uint8Array(18); crypto.getRandomValues(b); return 'e2e-' + Buffer.from(b).toString('hex'); };

  const writes = [];
  const watch = (ctx, tag) => {
    ctx.on('requestfinished', async (q) => {
      if (q.method() === 'GET' || q.method() === 'HEAD' || q.method() === 'OPTIONS') return;
      const u = new URL(q.url());
      if (u.pathname.startsWith('/@') || u.pathname.startsWith('/node_modules')) return;
      const origin = (await q.allHeaders())['origin'] ?? null;
      const res = await q.response();
      writes.push({ ctx: tag, step: ctx.__step, method: q.method(), path: u.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>'), urlOrigin: u.origin, origin, same: origin === u.origin, status: res?.status() ?? null });
    });
    ctx.on('requestfailed', (q) => { if (q.method() !== 'GET') writes.push({ ctx: tag, step: ctx.__step, method: q.method(), path: new URL(q.url()).pathname, failed: q.failure()?.errorText }); });
  };
  const newCtx = async (label, opts) => {
    for (const c of browser.contexts().filter((c) => c.__e2eLabel === label)) await c.close(); // a leftover of an earlier try of this row
    const ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'en-US', ...opts }); // English UI: the probe finds menus by their English names
    ctx.__e2eLabel = label;
    await ctx.routeWebSocket(/.*/, () => {}); // no HMR reloads mid-row
    return ctx;
  };
  const submitIn = (p, sel) => p.locator(sel).locator('xpath=ancestor::form').locator('button[type=submit]').last().click();
  const out = { viewport: `${W}x${VIEWPORT.height}` };

  // ── JS on ──
  const ctx = await newCtx(LABEL, {});
  watch(ctx, 'js');
  const p = await ctx.newPage();
  const email = `e2e+${LABEL}-${Date.now()}@example.test`;
  const password = pw();
  ctx.__step = 'sign-up';
  await p.goto(BASE + '/signup');
  if (!/Cimelia/.test(await p.title())) throw new Error(`not Cimelia on ${BASE}`);
  await p.waitForLoadState('networkidle');
  await p.fill('#name', `E2E ${LABEL}`); await p.fill('#email', email); await p.fill('#password', password);
  await submitIn(p, '#email');
  await p.waitForURL((u) => !u.pathname.startsWith('/signup'), { timeout: 15000 });
  out.afterSignUp = new URL(p.url()).pathname;

  ctx.__step = 'sign-out';
  await p.waitForLoadState('networkidle');
  if (W >= 768) await p.locator('form[action="/logout"] button').first().waitFor({ state: 'visible', timeout: 15000 });
  let signOut = p.locator('form[action="/logout"] button').filter({ visible: true }).first();
  if (!(await signOut.count())) { await p.getByRole('button', { name: /toggle sidebar/i }).first().click(); await p.waitForTimeout(400); signOut = p.locator('form[action="/logout"] button').filter({ visible: true }).first(); }
  await signOut.click();
  await p.waitForURL((u) => u.pathname === '/login', { timeout: 15000 });
  out.afterSignOut = new URL(p.url()).pathname;

  ctx.__step = 'sign-in';
  await p.waitForLoadState('networkidle');
  await p.fill('#email', email); await p.fill('#password', password);
  await submitIn(p, '#email');
  await p.waitForURL((u) => u.pathname !== '/login', { timeout: 15000 });
  out.afterSignIn = new URL(p.url()).pathname;

  ctx.__step = 'preferences (theme)';
  await p.getByRole('button', { name: 'Theme' }).filter({ visible: true }).first().click();
  await p.getByRole('menuitem', { name: 'Dark' }).click();
  await p.waitForTimeout(800);
  ctx.__step = 'preferences (language)';
  await p.getByRole('button', { name: 'Language' }).filter({ visible: true }).first().click();
  await p.getByRole('menuitem', { name: 'English' }).click();
  await p.waitForTimeout(800);

  ctx.__step = 'location create';
  await p.goto(BASE + '/locations');
  await p.waitForLoadState('networkidle');
  const locName = `E2E L10 loc ${Date.now().toString(36)}`;
  await p.fill('#loc-name', locName);
  await submitIn(p, '#loc-name');
  await p.getByText(locName).first().waitFor({ timeout: 10000 });

  ctx.__step = 'catalog create';
  await p.goto(BASE + '/catalog/new?tab=manual');
  await p.waitForLoadState('networkidle');
  await p.fill('#bead-name', `E2E L10 bead ${Date.now().toString(36)}`);
  await submitIn(p, '#bead-name');
  await p.waitForURL((u) => /^\/catalog\/[^/]+$/.test(u.pathname) && u.pathname !== '/catalog/new', { timeout: 15000 });
  out.afterCatalogCreate = new URL(p.url()).pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, '<id>');

  ctx.__step = 'design create';
  await p.goto(BASE + '/designs/new');
  await p.waitForLoadState('networkidle');
  await p.fill('input[name="name"]', `E2E L10 design ${Date.now().toString(36)}`);
  await submitIn(p, 'input[name="name"]');
  await p.waitForSelector('canvas[aria-label^="Bead grid"]', { timeout: 15000 });
  ctx.__step = 'design autosave';
  // A new design has no palette (pencil disabled) and an empty grid (eraser does nothing). Seed it as ds-l6-open.js
  // does, through the context's request (setup, not a measured write), then reload and erase.
  const designId = new URL(p.url()).pathname.split('/').pop();
  const g = await (await ctx.request.get(`${BASE}/designs/${designId}/save`)).json();
  const seeded = await ctx.request.post(`${BASE}/designs/${designId}/save`, { data: { cols: g.cols ?? 10, rows: g.rows ?? 20, grid: Array.from({ length: (g.cols ?? 10) * (g.rows ?? 20) }, (_, i) => String(i % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
  if (seeded.status() !== 200) throw new Error('seed save ' + seeded.status());
  await p.reload();
  await p.waitForSelector('canvas[aria-label^="Bead grid"]', { timeout: 15000 });
  await p.waitForTimeout(800);
  await p.getByRole('radio', { name: 'Eraser' }).click();
  const b = await p.locator('[data-grid-drawing]').boundingBox();
  await p.mouse.move(b.x + 30, b.y + 30); await p.mouse.down();
  for (let i = 1; i <= 8; i++) { await p.mouse.move(b.x + 30 + (b.width - 60) * i / 8, b.y + 30); await p.waitForTimeout(16); }
  await p.mouse.up();
  const saveRes = await p.waitForResponse((r) => r.request().method() === 'POST' && /\/designs\/[^/]+\/save$/.test(new URL(r.url()).pathname), { timeout: 15000 });
  out.autosavePost = saveRes.status();
  await p.waitForFunction(() => document.querySelector('[role=status][title]')?.title === 'Saved', null, { timeout: 15000 }).catch(() => {});
  out.autosaveStatus = await p.evaluate(() => document.querySelector('[role=status][title]')?.title ?? null);
  await p.screenshot({ path: `${EVIDENCE_DIR}/l10-autosave-${W}.png` });

  ctx.__step = 'oauth consent';
  const REDIRECT_URI = 'http://127.0.0.1:33418/callback';
  await ctx.route('http://127.0.0.1:33418/**', (r) => r.fulfill({ status: 200, body: 'callback' }));
  // Setup, not a measured write: the context's request carries the session cookie, so Better Auth wants an Origin.
  const reg = await ctx.request.post(BASE + '/api/auth/oauth2/register', { headers: { origin: BASE }, data: { client_name: `E2E L10 ${W}`, application_type: 'native', redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] } });
  const clientId = (await reg.json()).client_id;
  if (!clientId) throw new Error('register: HTTP ' + reg.status());
  const vb = new Uint8Array(32); crypto.getRandomValues(vb);
  const verifier = Buffer.from(vb).toString('base64url');
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: REDIRECT_URI, scope: 'openid profile email offline_access', state: 'l10', code_challenge: challenge, code_challenge_method: 'S256', resource: BASE + '/mcp' });
  await p.goto(`${BASE}/api/auth/oauth2/authorize?${q}`);
  await p.waitForURL((u) => u.pathname === '/oauth/consent', { timeout: 15000 });
  await p.waitForLoadState('networkidle');
  await p.locator('button[name="decision"][value="allow"]').click();
  await p.waitForURL((u) => u.origin === 'http://127.0.0.1:33418', { timeout: 15000 });
  out.consentRedirectHasCode = new URL(p.url()).searchParams.has('code');

  ctx.__step = 'settings revoke';
  await p.goto(BASE + '/settings');
  await p.waitForLoadState('networkidle');
  const revokeButtons = p.locator('button[name="intent"][value="revoke"]');
  out.appsBeforeRevoke = await revokeButtons.count();
  await revokeButtons.first().click();
  await p.waitForFunction((n) => document.querySelectorAll('button[name="intent"][value="revoke"]').length < n, out.appsBeforeRevoke, { timeout: 10000 }).catch(() => {});
  out.appsAfterRevoke = await revokeButtons.count();
  await p.screenshot({ path: `${EVIDENCE_DIR}/l10-settings-after-revoke-${W}.png` });

  // ── JS off: document form POSTs ──
  const nctx = await newCtx(LABEL + '-nojs', { javaScriptEnabled: false });
  watch(nctx, 'nojs');
  const np = await nctx.newPage();
  const nemail = `e2e+${LABEL}-nojs-${Date.now()}@example.test`;
  const npassword = pw();
  nctx.__step = 'sign-up (no JS)';
  await np.goto(BASE + '/signup');
  await np.fill('#name', `E2E ${LABEL} nojs`); await np.fill('#email', nemail); await np.fill('#password', npassword);
  await Promise.all([np.waitForNavigation(), submitIn(np, '#email')]);
  out.nojsAfterSignUp = new URL(np.url()).pathname;
  nctx.__step = 'sign-out (no JS)';
  // At phone width with JS off the sidebar sheet cannot open, so the button is hidden (a no-JS phone user cannot
  // sign out: pre-existing, not a domain-switch effect). Then submit the form natively: still a document POST
  // whose Origin the browser sets.
  const nSignOut = np.locator('form[action="/logout"] button').first();
  out.nojsSignOutVia = (await nSignOut.isVisible()) ? 'button click' : 'form.submit() (button hidden)';
  await Promise.all([np.waitForNavigation(), out.nojsSignOutVia === 'button click' ? nSignOut.click() : np.locator('form[action="/logout"]').first().evaluate((f) => f.submit())]);
  out.nojsAfterSignOut = new URL(np.url()).pathname;
  nctx.__step = 'sign-in (no JS)';
  await np.fill('#email', nemail); await np.fill('#password', npassword);
  await Promise.all([np.waitForNavigation(), submitIn(np, '#email')]);
  out.nojsAfterSignIn = new URL(np.url()).pathname;
  nctx.__step = 'location create (no JS)';
  await np.goto(BASE + '/locations');
  await np.fill('#loc-name', `E2E L10 nojs ${Date.now().toString(36)}`);
  await Promise.all([np.waitForNavigation(), submitIn(np, '#loc-name')]);
  out.nojsAfterLocation = new URL(np.url()).pathname;

  // ── Writes to the redirected host, and foreign Origins on BASE ──
  const raw = [];
  const tryPost = async (url, origin) => {
    const r = await ctx.request.post(url, { form: { name: 'x' }, headers: origin ? { origin } : {}, maxRedirects: 0 });
    raw.push({ url: url.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>'), origin, status: r.status(), location: r.headers()['location'] ?? null });
  };
  await tryPost(OLD + '/locations', OLD);
  await tryPost(OLD + '/locations', 'https://evil.example.test');
  await tryPost(BASE + '/locations', OLD); // near miss: the redirected host's origin is foreign on BASE
  await tryPost(BASE + '/locations', 'http://localhost:5282');
  await tryPost(BASE + '/locations', 'null');
  out.requestApi = raw;
  if (OLD_PAGE_LABEL) {
    const oc = browser.contexts().find((c) => c.__e2eLabel === OLD_PAGE_LABEL);
    const B = oc?.pages().find((x) => x.__dsRole === 'B');
    if (!B) throw new Error(`no page B in ${OLD_PAGE_LABEL}`);
    const seen = [];
    const onRes = async (r) => { if (r.request().method() === 'POST' && new URL(r.url()).pathname === '/locations.data') seen.push({ url: r.url(), origin: (await r.request().allHeaders())['origin'] ?? null, status: r.status(), location: r.headers()['location'] ?? null }); };
    B.on('response', onRes);
    out.browserOnOld = { pageOrigin: new URL(B.url()).origin, fetch: await B.evaluate(async () => { try { const r = await fetch('/locations.data', { method: 'POST', body: new URLSearchParams({ name: 'x' }), redirect: 'manual' }); return { type: r.type, status: r.status }; } catch (e) { return { error: String(e) }; } }) };
    await B.waitForTimeout(500);
    B.off('response', onRes);
    out.browserOnOld.seen = seen;
  }

  out.writes = writes;
  out.non403 = writes.every((w) => w.status !== 403);
  out.allSameOrigin = writes.filter((w) => w.origin !== null).every((w) => w.same);
  await ctx.close(); await nctx.close();
  return out;
}
