async (page) => {
  // Row L6 (U9), phase 1 of 2. Server: e2e/domain-switch/dev.sh "" (no redirect host yet).
  // Run e2e/designer-login.js first with BASE = OLD (http://127.0.0.1:<PORT>), TRUSTED_ORIGIN = the canonical
  // origin, and LABEL below, so the context holds a session on the OLD host (a host-only cookie on 127.0.0.1).
  //
  // Vite's dev client reloads the page when its HMR socket drops, and phase 2 restarts the server. A production
  // tab has no HMR socket and is never reloaded by a deploy. So, before any page opens here, every WebSocket in this
  // context is answered by a Playwright mock (routeWebSocket without connectToServer): the page sees an open socket
  // that never closes, and the restart cannot reload it. Without this the row would test Vite, not the app.
  //
  // Opens two pages on the OLD host, both on the same design editor: A (for the in-app link and the reload) and
  // B (for the autosave). Tags them `__dsRole` so phase 2 finds them. Returns only ids.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const OLD = 'http://127.0.0.1:<PORT>';
  const LABEL = '<label>';
  const VIEWPORT = { width: 0, height: 0 }; // 375x812 or 1280x800
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  const EVIDENCE_DIR = 'studio/e2e/evidence/domain-switch'; // relative to the MCP server's cwd (project root)
  const BASE = OLD;
  if ([BASE, LABEL].some((v) => v.includes('<')) || !VIEWPORT.width) throw new Error('ds-l6-open.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}: run e2e/designer-login.js first`);
  for (const old of ctx.pages()) await old.close(); // the login page opened before the WebSocket mock
  await ctx.routeWebSocket(/.*/, () => {}); // mock every socket: never connects to the server, never closes

  const r = await ctx.request.post(BASE + '/designs/new', { form: { intent: 'create', name: `E2E ds L6 ${VIEWPORT.width} ${Date.now().toString(36)}`, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
  const id = r.headers()['location']?.split('/').pop();
  if (!id) throw new Error('create design: HTTP ' + r.status());
  const g = await (await ctx.request.get(`${BASE}/designs/${id}/save`)).json();
  const s = await ctx.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: Array.from({ length: 200 }, (_, i) => String(i % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
  if (s.status() !== 200) throw new Error('seed save ' + s.status());

  const out = { designId: id, pages: {} };
  for (const role of ['A', 'B']) {
    const p = await ctx.newPage();
    await p.setViewportSize(VIEWPORT);
    p.__dsRole = role;
    p.__dsLog = [];
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') p.__dsLog.push(`CONSOLE ${m.type()} ${m.text().slice(0, 200)}`); });
    p.on('requestfailed', (q) => p.__dsLog.push(`FAILED ${q.method()} ${q.url()} ${q.failure()?.errorText}`));
    p.on('response', (q) => { const u = new URL(q.url()); if (/\.data$|\/save$|\/login|\/designs/.test(u.pathname) && q.request().resourceType() !== 'script') p.__dsLog.push(`${q.request().method()} ${q.url()} ${q.status()}`); });
    p.on('framenavigated', (f) => { if (f === p.mainFrame()) p.__dsLog.push(`NAVIGATED ${f.url()}`); });
    await p.goto(`${BASE}/designs/${id}`);
    await p.waitForSelector('canvas[aria-label^="Bead grid"]');
    await p.waitForTimeout(800);
    out.pages[role] = { url: p.url(), title: await p.title(), status: await p.evaluate(() => document.querySelector('[role=status][title]')?.title ?? null) };
  }
  await ctx.pages().find((p) => p.__dsRole === 'A').screenshot({ path: `${EVIDENCE_DIR}/l6-0-editor-before-${VIEWPORT.width}.png` });
  return out;
}
