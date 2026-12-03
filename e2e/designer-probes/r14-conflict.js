async (page) => {
  // Rows 14 and 14b (designer-2a.smoke.md): conflict between two tabs of one design, opened by client
  // navigation from the /designs card. Creates two fresh designs with no empty cells, so the stats line
  // ("N empty cells") tells the grids apart. Set BASE and EVIDENCE_DIR in the SET ME block.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  // EVIDENCE_DIR: absolute path of the screenshot folder, normally <repo>/studio/e2e/evidence/<YYYY-MM-DD>.
  // run_code has no __dirname or fs, and a relative path would resolve against the Playwright MCP server's cwd.
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<')) throw new Error('r14-conflict.js: set BASE and EVIDENCE_DIR at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const { width: W, height: H } = page.viewportSize(); // set it with browser_resize first
  const ctx = page.context();
  const log = [];
  const watch = (p, tab) => {
    p.on('response', (r) => { if (/\/save$/.test(new URL(r.url()).pathname)) log.push(`${tab} ${r.request().method()} ${r.status()}`); });
    p.on('dialog', (d) => { log.push(`${tab} dialog ${d.type()}`); d.accept(); });
    p.on('console', (m) => { if (m.type() === 'error') log.push(`${tab} CONSOLE ${m.text().slice(0, 200)}`); });
  };
  const openByCard = async (p, name) => {
    await p.goto(BASE + '/designs');
    await p.locator('a[href^="/designs/"]').filter({ hasText: name }).first().click();
    await p.waitForSelector('canvas[aria-label^="Bead grid"]');
    await p.waitForTimeout(600);
  };
  // A fresh, fully painted 10 × 20 design per run, so each eraser row really changes cells.
  const mkDesign = async (name) => {
    const r = await page.request.post(BASE + '/designs/new', { form: { intent: 'create', name, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
    const id = r.headers()['location'].split('/').pop();
    const g = await (await page.request.get(`${BASE}/designs/${id}/save`)).json();
    const s = await page.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: Array.from({ length: 200 }, (_, i) => String(i % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
    if (s.status() !== 200) throw new Error('seed save ' + s.status());
    return name;
  };
  const RUN = Date.now().toString(36);
  const status = (p) => p.locator('[role=status]').first().getAttribute('title');
  const stats = async (p) => (await p.locator('p', { hasText: /empty cell/ }).first().innerText()).match(/(\d+) empty/)[1];
  const banners = (p) => p.getByText('This design was changed somewhere else').count();
  // One horizontal eraser stroke along `row`, on the pointer layer (`[data-grid-drawing]`), scrolled into view.
  const eraseRow = async (p, row, tool = 'Eraser') => {
    await p.getByRole('radio', { name: tool }).click();
    const m = await p.locator('canvas[aria-label^="Bead grid"]').getAttribute('aria-label');
    const [, cols, rows] = m.match(/(\d+) columns by (\d+) rows/).map(Number);
    await p.evaluate(([row, rows]) => {
      const f = document.querySelector('[role=region][aria-label]:has([data-grid-drawing])');
      const d = document.querySelector('[data-grid-drawing]');
      const ch = (d.offsetHeight - 48) / rows;
      f.scrollTop = Math.max(0, d.offsetTop + 24 + ch * row - f.clientHeight / 2);
    }, [row, rows]);
    await p.waitForTimeout(100);
    // The drawing layer has FRAME_PAD (24 px) around the grid. A stroke that starts in that padding paints
    // nothing (see the run log), so start inside the first cell.
    const PAD = 24;
    const b = await p.locator('[data-grid-drawing]').boundingBox();
    const gw = b.width - 2 * PAD, gh = b.height - 2 * PAD;
    const ch = gh / rows, cw = gw / cols, y = b.y + PAD + ch * (row + 0.5);
    await p.mouse.move(b.x + PAD + cw * 0.5, y);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) { await p.mouse.move(b.x + PAD + cw * 0.5 + (gw - cw) * i / 12, y); await p.waitForTimeout(16); }
    await p.mouse.up();
  };
  const waitStatus = async (p, want, ms = 6000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if ((await status(p)) === want) return true; await p.waitForTimeout(150); }
    return false;
  };
  await page.setViewportSize({ width: W, height: H });
  const t1 = page; const t2 = await ctx.newPage();
  await t2.setViewportSize({ width: W, height: H });
  watch(t1, 't1'); watch(t2, 't2');
  const res = {};
  try {

  // Row 14 part 1: conflict, then Reload.
  const A = await mkDesign(`E2E r14 A ${RUN}`);
  await openByCard(t1, A); await openByCard(t2, A);
  await eraseRow(t1, 0); await eraseRow(t1, 1);
  res.t1Saved = await waitStatus(t1, 'Saved');
  await eraseRow(t2, 5);
  res.t2Conflict = await waitStatus(t2, 'Changed elsewhere');
  res.t2Banners = await banners(t2);
  res.t2DialogOpen = await t2.locator('[role=alertdialog]').count();
  await eraseRow(t2, 7); // still paints
  res.t2EmptyAfterPaintInConflict = await stats(t2);
  res.t2StatusAfterPaintInConflict = await status(t2);
  await t2.getByRole('button', { name: 'Reload' }).click({ timeout: 5000 });
  await t2.waitForTimeout(1500);
  res.t1Empty = await stats(t1);
  res.t2EmptyAfterReload = await stats(t2); // must equal t1Empty
  res.t2StatusAfterReload = await status(t2);
  res.t2BannersAfterReload = await banners(t2);

  // Row 14b second half: after "Reload", cause a second conflict.
  await eraseRow(t1, 10); res.t1Saved2 = await waitStatus(t1, 'Saved');
  await eraseRow(t2, 12);
  res.secondConflict = await waitStatus(t2, 'Changed elsewhere');
  res.secondBanners = await banners(t2);
  await t2.waitForTimeout(2500);
  res.secondStatusAfterWait = await status(t2); // must not drift to "Unsaved changes"

  // Row 14 part 2: Keep mine, on a fresh design. Leaving tab 2 while in conflict raises beforeunload (accepted).
  log.push('--- keep mine');
  const B = await mkDesign(`E2E r14 B ${RUN}`);
  await openByCard(t1, B); await openByCard(t2, B);
  await eraseRow(t1, 0); await eraseRow(t1, 1); res.k_t1Saved = await waitStatus(t1, 'Saved');
  await eraseRow(t2, 5); res.k_t2Conflict = await waitStatus(t2, 'Changed elsewhere');
  log.push('--- click keep mine');
  await t2.getByRole('button', { name: 'Keep mine' }).click({ timeout: 5000 });
  res.k_t2SavedAfterKeep = await waitStatus(t2, 'Saved');
  await t1.reload(); await t1.waitForSelector('canvas[aria-label^="Bead grid"]'); await t1.waitForTimeout(500);
  res.k_t1EmptyAfterReload = await stats(t1); // must equal k_t2Empty
  res.k_t2Empty = await stats(t2);
  await t2.screenshot({ path: `${EVIDENCE_DIR}/r14-keepmine-${W}.png` });
  } catch (e) { res.error = String(e).slice(0, 300); res.t2Status = await status(t2).catch(() => null); }
  await t2.close();
  return { res, log };
}
