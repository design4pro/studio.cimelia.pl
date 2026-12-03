async (page) => {
  // Rows L2 and L5 (e2e/domain-switch.smoke.md), in the context e2e/designer-login.js tagged with LABEL.
  //  L2: Settings shows <BASE>/mcp and the copy command names it; measured at the page's viewport, and again after a
  //      remount (navigate to /designs and back by client navigation).
  //  L5: a design edit autosaves (POST /designs/:id/save → 200, status "Saved"); again after a remount.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const LABEL = '<label>';
  const VIEWPORT = { width: 0, height: 0 }; // 375x812 or 1280x800
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  // Relative to the Playwright MCP server's cwd, which is the project root (probed 2026-12-03). Git-ignored.
  const EVIDENCE_DIR = 'studio/e2e/evidence/domain-switch';
  if ([BASE, EVIDENCE_DIR, LABEL].some((v) => v.includes('<')) || !VIEWPORT.width) throw new Error('ds-l2-l5.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}: run e2e/designer-login.js first`);
  const p = await ctx.newPage();
  await p.setViewportSize(VIEWPORT);
  const log = [];
  p.on('console', (m) => { if (m.type() === 'error') log.push(`CONSOLE ${m.text().slice(0, 160)}`); });
  p.on('requestfailed', (r) => log.push(`FAILED ${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
  p.on('response', (r) => { if (/\/save$/.test(new URL(r.url()).pathname)) log.push(`${r.request().method()} save ${r.status()}`); });
  const shot = (n) => p.screenshot({ path: `${EVIDENCE_DIR}/${n}-${VIEWPORT.width}.png` });
  const res = { viewport: `${VIEWPORT.width}x${VIEWPORT.height}` };
  const W = VIEWPORT.width;

  // ── L2 ──
  const readSettings = () => p.evaluate(() => {
    const v = (id) => document.getElementById(id)?.value ?? document.getElementById(id)?.textContent ?? null;
    const el = document.getElementById('mcp-url');
    const r = el?.getBoundingClientRect();
    return { url: v('mcp-url'), cmd: v('mcp-cc'), urlBox: r ? { w: Math.round(r.width), right: Math.round(r.right) } : null, docOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  await p.goto(BASE + '/settings');
  await p.waitForSelector('#mcp-url');
  res.l2 = await readSettings();
  await shot('l2-settings');
  const nav = async (href) => {
    // At 375 px the links sit in the sidebar sheet: let a closing sheet finish before looking for a link.
    await p.waitForFunction(() => !document.querySelector('[data-mobile="true"][data-state="open"], [role="dialog"][data-state="closed"]'), null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(400);
    let link = p.locator(`a[href="${href}"]`).filter({ visible: true }).first();
    if (!(await link.count())) { await p.getByRole('button', { name: /toggle sidebar/i }).first().click(); link = p.locator(`a[href="${href}"]`).filter({ visible: true }).first(); }
    await link.click();
    await p.waitForURL((u) => u.pathname === href);
  };
  await nav('/designs');
  await nav('/settings');
  await p.waitForSelector('#mcp-url');
  res.l2_afterRemount = await readSettings();

  // ── L5 ──
  const status = () => p.evaluate(() => document.querySelector('[role=status][title]')?.title ?? null);
  const waitTitle = async (want, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const s = await status(); if (s === want) return { title: s, ms: Date.now() - t0 }; await p.waitForTimeout(150); }
    return { timeout: true, last: await status() };
  };
  const eraseRow = async (row) => {
    await p.getByRole('radio', { name: 'Eraser' }).click();
    const m = await p.locator('canvas[aria-label^="Bead grid"]').getAttribute('aria-label');
    const [, cols, rows] = m.match(/(\d+) columns by (\d+) rows/).map(Number);
    await p.evaluate(([row, rows]) => {
      const f = document.querySelector('[role=region][aria-label]:has([data-grid-drawing])');
      const d = document.querySelector('[data-grid-drawing]');
      f.scrollTop = Math.max(0, d.offsetTop + 24 + ((d.offsetHeight - 48) / rows) * row - f.clientHeight / 2);
    }, [row, rows]);
    await p.waitForTimeout(100);
    const PAD = 24;
    const b = await p.locator('[data-grid-drawing]').boundingBox();
    const gw = b.width - 2 * PAD, gh = b.height - 2 * PAD, ch = gh / rows, cw = gw / cols, y = b.y + PAD + ch * (row + 0.5);
    await p.mouse.move(b.x + PAD + cw * 0.5, y); await p.mouse.down();
    for (let i = 1; i <= 8; i++) { await p.mouse.move(b.x + PAD + cw * 0.5 + (gw - cw) * i / 8, y); await p.waitForTimeout(16); }
    await p.mouse.up();
  };
  const name = `E2E ds L5 ${W} ${Date.now().toString(36)}`;
  const c = await p.request.post(BASE + '/designs/new', { form: { intent: 'create', name, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
  const id = c.headers()['location']?.split('/').pop();
  if (!id) throw new Error('create design: HTTP ' + c.status());
  const g = await (await p.request.get(`${BASE}/designs/${id}/save`)).json();
  const s = await p.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: Array.from({ length: 200 }, (_, i) => String(i % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
  if (s.status() !== 200) throw new Error('seed save ' + s.status());
  res.designId = id;
  await p.goto(`${BASE}/designs/${id}`); await p.waitForSelector('canvas[aria-label^="Bead grid"]'); await p.waitForTimeout(600);
  log.push('--- L5 edit 1 (page load)');
  await eraseRow(2);
  res.l5_edit1 = await waitTitle('Saved');
  await shot('l5-saved');
  // Remount: client navigation away and back.
  await nav('/designs');
  await p.locator('a[href^="/designs/"]').filter({ hasText: name }).first().click();
  await p.waitForSelector('canvas[aria-label^="Bead grid"]'); await p.waitForTimeout(600);
  log.push('--- L5 edit 2 (after remount)');
  await eraseRow(5);
  res.l5_edit2_afterRemount = await waitTitle('Saved');
  const after = await (await p.request.get(`${BASE}/designs/${id}/save`)).json();
  res.l5_serverRevision = { before: g.revision, after: after.revision };
  res.log = log;
  await p.close();
  return res;
}
