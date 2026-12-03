async (page) => {
  // Two checks at 1280 px with a mouse (pointer: fine), both from the Phase 2a fix round:
  // (1) Row 21's tap-target change is touch-only: desktop controls keep their compact sizes.
  // (2) Extra row: a stroke that starts in the 24 px margin (FRAME_PAD) around the grid and is dragged onto
  //     the cells paints them. Near misses: a press and release in the margin, and a drag that stays in the
  //     margin, paint nothing and leave Undo disabled.
  // Viewport: set 1280 x 800 with browser_resize first. Set BASE and EVIDENCE_DIR in the SET ME block. Uses English names (sets en).
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  // EVIDENCE_DIR: absolute path of the screenshot folder, normally <repo>/studio/e2e/evidence/<YYYY-MM-DD>.
  // run_code has no __dirname or fs, and a relative path would resolve against the Playwright MCP server's cwd.
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // TRUSTED_ORIGIN: an origin Better Auth trusts for this server (its BETTER_AUTH_URL, the user's dev origin).
  // Better Auth refuses /api/auth calls from any other Origin (probe S3: :518x gets 403 "Invalid origin").
  const TRUSTED_ORIGIN = 'http://localhost:<AUTH_PORT>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<') || TRUSTED_ORIGIN.includes('<')) throw new Error('r21-desktop-margin.js: set BASE, EVIDENCE_DIR and TRUSTED_ORIGIN at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || !LOCAL.test(TRUSTED_ORIGIN)) throw new Error('BASE and TRUSTED_ORIGIN must be local origins');
  const PAD = 24;
  const { width: W } = page.viewportSize();
  const errors = [];
  const onCons = (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); };
  page.on('console', onCons);
  await page.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale: 'en' } });
  const res = { viewport: W };
  const mkDesign = async () => {
    const r = await page.request.post(BASE + '/designs/new', { form: { intent: 'create', name: `E2E margin ${Date.now().toString(36)}`, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
    const id = r.headers()['location'].split('/').pop();
    const g = await (await page.request.get(`${BASE}/designs/${id}/save`)).json();
    await page.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: '1'.repeat(200), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
    return id;
  };
  const sizes = () => page.evaluate(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
    const byLabel = (re) => [...document.querySelectorAll('button[aria-label], a[aria-label]')].find((b) => re.test(b.getAttribute('aria-label')) && b.getBoundingClientRect().width > 0);
    return {
      coarse: matchMedia('(pointer: coarse)').matches,
      toggleSidebar: box(byLabel(/^Toggle Sidebar$|sidebar/i)),
      language: box(byLabel(/^Language$/i)),
      theme: box(byLabel(/^Theme$/i)),
      search: box([...document.querySelectorAll('input')].find((i) => i.getBoundingClientRect().width > 0 && /search/i.test(i.type + i.placeholder + (i.getAttribute('aria-label') ?? '')))),
      cardLink: box(document.querySelector('a[href^="/designs/"]:not([href="/designs/new"])')),
      sidebarLink: box([...document.querySelectorAll('[data-sidebar=menu-button]')].find((a) => a.getBoundingClientRect().width > 0)),
    };
  });
  const status = async () => ({
    stats: (await page.locator('p', { hasText: /empty cell/ }).first().innerText()),
    undoDisabled: await page.getByRole('button', { name: 'Undo' }).filter({ visible: true }).first().isDisabled(),
    perColour: await page.evaluate(() => (document.querySelector('aside')?.innerText.match(/[\d\u00a0 ,]+ beads?\b/g) ?? []).map((t) => t.trim())),
  });
  const grid = async () => {
    const m = await page.locator('canvas[aria-label^="Bead grid"]').getAttribute('aria-label');
    const [, cols, rows] = m.match(/(\d+) columns by (\d+) rows/).map(Number);
    const b = await page.locator('[data-grid-drawing]').boundingBox();
    return { b, cols, rows, cw: (b.width - 2 * PAD) / cols, ch: (b.height - 2 * PAD) / rows };
  };
  const drag = async (pts) => {
    await page.mouse.move(...pts[0]); await page.mouse.down();
    for (const p of pts.slice(1)) { await page.mouse.move(...p, { steps: 6 }); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(300);
  };
  const open = async (id) => {
    await page.goto(`${BASE}/designs/${id}`); await page.waitForSelector('[data-grid-drawing]'); await page.waitForTimeout(700);
    const pencil = page.getByRole('radio', { name: 'Pencil' }).filter({ visible: true }).first();
    if ((await pencil.getAttribute('aria-checked')) !== 'true') await pencil.click();
  };
  try {
    // (1) Desktop sizes.
    await page.goto(`${BASE}/designs`); await page.waitForLoadState('networkidle');
    res.desktopDesigns = await sizes();
    await page.goto(`${BASE}/designs/new`); await page.waitForLoadState('networkidle');
    res.desktopNew = await page.evaluate(() => [...document.querySelectorAll('[role=radio], [role=combobox], input:not([type=hidden])')].filter((e) => e.getBoundingClientRect().width > 0).slice(0, 8).map((e) => `${e.getAttribute('role') ?? e.tagName}:${e.id || e.name} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));

    // (2a) Near miss: press and release in the left margin, on a row's height. Nothing painted, Undo disabled.
    const id1 = await mkDesign(); await open(id1);
    let g = await grid();
    const yRow = g.b.y + PAD + g.ch * 3.5;
    res.fresh = await status();
    await drag([[g.b.x + PAD / 2, yRow]]);
    res.pressReleaseInMargin = await status();
    // (2b) Near miss: a drag that stays inside the top margin, across the full width.
    await drag([[g.b.x + PAD + 2, g.b.y + PAD / 2], [g.b.x + g.b.width - PAD - 2, g.b.y + PAD / 2]]);
    res.dragWithinMargin = await status();
    // (2c) Margin onto cells: start in the left margin, drag right across row 3 to the 5th column.
    await drag([[g.b.x + PAD / 2, yRow], [g.b.x + PAD + g.cw * 4.5, yRow]]);
    res.marginOntoCells = await status();
    await page.screenshot({ path: `${EVIDENCE_DIR}/margin-stroke-${W}.png` });
    // (2d) Same from the top margin down a column (start above the grid, drag down 4 rows in column 7).
    const xCol = g.b.x + PAD + g.cw * 6.5;
    await drag([[xCol, g.b.y + PAD / 2], [xCol, g.b.y + PAD + g.ch * 3.5]]);
    res.topMarginOntoCells = await status();
    // Persisted after autosave: reload and read the summary.
    await page.waitForTimeout(2500);
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await page.waitForTimeout(500);
    res.afterReload = await status();
  } catch (e) { res.error = String(e).slice(0, 300); }
  page.off('console', onCons);
  res.errors = errors;
  return res;
}
