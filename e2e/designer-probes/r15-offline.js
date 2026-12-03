async (page) => {
  // Rows 15, 15a and 29a (designer-2a.smoke.md): offline autosave, after a page load (15) and after client
  // navigation from the /designs card with a remount in between (15a; at 375 px that is 29a, per its note).
  // Viewport: whatever browser_resize set; set BASE and EVIDENCE_DIR in the SET ME block.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  // EVIDENCE_DIR: absolute path of the screenshot folder, normally <repo>/studio/e2e/evidence/<YYYY-MM-DD>.
  // run_code has no __dirname or fs, and a relative path would resolve against the Playwright MCP server's cwd.
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<')) throw new Error('r15-offline.js: set BASE and EVIDENCE_DIR at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const { width: W, height: H } = page.viewportSize(); // set it with browser_resize first
  const ctx = page.context();
  const log = [];
  const onResp = (r) => { if (/\/save$/.test(new URL(r.url()).pathname)) log.push(`${r.request().method()} ${r.status()}`); };
  const onFail = (r) => { if (/\/save$/.test(new URL(r.url()).pathname)) log.push(`${r.request().method()} FAILED ${r.failure()?.errorText}`); };
  const onCons = (m) => { if (m.type() === 'error') log.push(`CONSOLE ${m.text().slice(0, 160)}`); };
  page.on('response', onResp); page.on('requestfailed', onFail); page.on('console', onCons);
  await page.setViewportSize({ width: W, height: H });
  const RUN = Date.now().toString(36);
  const mkDesign = async (name) => {
    const r = await page.request.post(BASE + '/designs/new', { form: { intent: 'create', name, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
    const id = r.headers()['location'].split('/').pop();
    const g = await (await page.request.get(`${BASE}/designs/${id}/save`)).json();
    const s = await page.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: Array.from({ length: 200 }, (_, i) => String(i % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
    if (s.status() !== 200) throw new Error('seed save ' + s.status());
    return { id, name };
  };
  // Status: accessible text (title) and whether the text is visible (not sr-only).
  const status = () => page.evaluate(() => {
    const el = document.querySelector('[role=status][title]');
    if (!el) return null;
    const span = el.querySelector('span.truncate');
    const r = span?.getBoundingClientRect();
    return { title: el.title, textVisible: !!r && r.width > 2 && getComputedStyle(span).position !== 'absolute' };
  });
  const waitTitle = async (want, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const s = await status(); if (s?.title === want) return { ...s, ms: Date.now() - t0 }; await page.waitForTimeout(150); }
    return { timeout: true, last: await status() };
  };
  const eraseRow = async (row) => {
    await page.getByRole('radio', { name: 'Eraser' }).click();
    const m = await page.locator('canvas[aria-label^="Bead grid"]').getAttribute('aria-label');
    const [, cols, rows] = m.match(/(\d+) columns by (\d+) rows/).map(Number);
    await page.evaluate(([row, rows]) => {
      const f = document.querySelector('[role=region][aria-label]:has([data-grid-drawing])');
      const d = document.querySelector('[data-grid-drawing]');
      f.scrollTop = Math.max(0, d.offsetTop + 24 + ((d.offsetHeight - 48) / rows) * row - f.clientHeight / 2);
    }, [row, rows]);
    await page.waitForTimeout(100);
    const PAD = 24; // FRAME_PAD: a stroke must start inside the grid
    const b = await page.locator('[data-grid-drawing]').boundingBox();
    const gw = b.width - 2 * PAD, gh = b.height - 2 * PAD, ch = gh / rows, cw = gw / cols, y = b.y + PAD + ch * (row + 0.5);
    await page.mouse.move(b.x + PAD + cw * 0.5, y); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(b.x + PAD + cw * 0.5 + (gw - cw) * i / 12, y); await page.waitForTimeout(16); }
    await page.mouse.up();
  };
  const openByCard = async (name) => {
    await page.locator('a[href^="/designs/"]').filter({ hasText: name }).first().click();
    await page.waitForSelector('canvas[aria-label^="Bead grid"]'); await page.waitForTimeout(600);
  };
  const shot = (n) => page.screenshot({ path: `${EVIDENCE_DIR}/${n}-${W}.png` });
  const res = { viewport: `${W}x${H}` };
  try {
    // Row 15: page load, offline, paint, online.
    const A = await mkDesign(`E2E r15 A ${RUN}`);
    await page.goto(`${BASE}/designs/${A.id}`); await page.waitForSelector('canvas[aria-label^="Bead grid"]'); await page.waitForTimeout(600);
    res.r15_open = await status();
    await ctx.setOffline(true);
    await eraseRow(2);
    res.r15_offline = await waitTitle('Offline – will save when back online');
    await shot('r15-offline');
    await ctx.setOffline(false);
    res.r15_online = await waitTitle('Saved');

    // Row 15a / 29a: /designs (page load) -> card (client nav) -> /designs (client nav, online) -> card again
    // (remount) -> offline, paint -> online.
    const B = await mkDesign(`E2E r15a B ${RUN}`);
    await page.goto(`${BASE}/designs`); await openByCard(B.name);
    res.r15a_firstOpen = await status();
    await eraseRow(1);
    res.r15a_savedBeforeLeave = await waitTitle('Saved');
    await page.locator('a[href="/designs"]').filter({ visible: true }).first().click();
    await page.waitForURL(/\/designs$/); await openByCard(B.name);
    res.r15a_afterRemount = await status();
    log.push('--- offline');
    await ctx.setOffline(true);
    await eraseRow(4);
    res.r15a_justAfterStroke = await status();
    res.r15a_offline = await waitTitle('Offline – will save when back online');
    await shot('r15a-offline');
    await page.waitForTimeout(2500);
    res.r15a_offlineAfterWait = await status(); // must not drift to "Unsaved changes"
    await ctx.setOffline(false);
    res.r15a_online = await waitTitle('Saved');
    await page.waitForTimeout(2500);
    res.r15a_afterSavedWait = await status(); // no stale problem text after "Saved"
    await shot('r15a-saved');
    res.r15a_empty = (await page.locator('p', { hasText: /empty cell/ }).first().innerText()).match(/(\d+) empty/)[1];
    await page.reload(); await page.waitForSelector('canvas[aria-label^="Bead grid"]'); await page.waitForTimeout(500);
    res.r15a_emptyAfterReload = (await page.locator('p', { hasText: /empty cell/ }).first().innerText()).match(/(\d+) empty/)[1];
  } catch (e) { res.error = String(e).slice(0, 300); await ctx.setOffline(false); }
  page.off('response', onResp); page.off('requestfailed', onFail); page.off('console', onCons);
  return { res, log };
}
