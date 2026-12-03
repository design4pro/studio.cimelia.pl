async (page) => {
  // Rows 14a, 21a and 29 of designer-2a.smoke.md (plan rev 4, F6, step 2b.0a). Run with Playwright MCP
  // browser_run_code_unsafe in the tester's own signed-in context (English locale), after browser_resize.
  // 14a runs at any width; 21a and 29 are phone rows (run at 375 x 812; at 1280 they report "n/a").
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the dev server or preview you started (`pnpm --dir studio dev --port <N> --strictPort`).
  // EVIDENCE_DIR: screenshot folder, relative to the Playwright MCP server's cwd (the repo root), e.g.
  //   studio/e2e/evidence/<YYYY-MM-DD>. Never commit it (git-ignored).
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = 'studio/e2e/evidence/<YYYY-MM-DD>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<')) throw new Error('f6-rows-14a-21a-29.js: set BASE and EVIDENCE_DIR at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const { width: W, height: H } = page.viewportSize();
  const ctx = page.context();
  const RUN = Date.now().toString(36);
  const log = [];
  const watch = (p, tab) => {
    p.on('response', (r) => { const u = new URL(r.url()); if (/\/save$/.test(u.pathname)) log.push(`${tab} ${r.request().method()} ${r.status()}`); else if (r.status() >= 400) log.push(`${tab} HTTP ${r.status()} ${u.pathname}`); });
    p.on('requestfailed', (r) => { if (/\/save$/.test(new URL(r.url()).pathname)) log.push(`${tab} ${r.request().method()} FAILED ${r.failure()?.errorText}`); });
    p.on('console', (m) => { if (m.type() === 'error') log.push(`${tab} CONSOLE ${m.text().slice(0, 200)}`); });
    p.on('pageerror', (e) => log.push(`${tab} PAGEERROR ${String(e).slice(0, 200)}`));
  };
  const mkDesign = async (name) => {
    const r = await page.request.post(BASE + '/designs/new', { form: { intent: 'create', name, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
    const id = r.headers()['location'].split('?')[0].split('/').pop();
    const g = await (await page.request.get(`${BASE}/designs/${id}/save`)).json();
    const s = await page.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: Array.from({ length: 200 }, (_, i) => String(i % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
    if (s.status() !== 200) throw new Error('seed save ' + s.status());
    return { id, name };
  };
  const status = (p) => p.evaluate(() => {
    const el = document.querySelector('[role=status][title]');
    if (!el) return null;
    const span = el.querySelector('span.truncate');
    const r = span?.getBoundingClientRect();
    return { title: el.title, textVisible: !!r && r.width > 2 && getComputedStyle(span).position !== 'absolute' };
  });
  const waitTitle = async (p, want, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const s = await status(p); if (s?.title === want) return { ...s, ms: Date.now() - t0 }; await p.waitForTimeout(100); }
    return { timeout: true, last: await status(p) };
  };
  const banners = (p) => p.getByText('This design was changed somewhere else').count();
  const empty = async (p) => (await p.locator('p', { hasText: /empty cell/ }).first().innerText()).match(/(\d+) empty/)[1];
  const openEditor = async (p, id) => { await p.goto(`${BASE}/designs/${id}`); await p.waitForSelector('[data-grid-drawing]'); await p.waitForTimeout(600); };
  const openByCard = async (p, name) => { await p.locator('a[href^="/designs/"]').filter({ hasText: name }).first().click(); await p.waitForSelector('[data-grid-drawing]'); await p.waitForTimeout(600); };
  // Client navigation to /designs through the sidebar link (opens the phone sidebar sheet first if needed).
  const sidebarDesigns = async (p) => {
    let link = p.locator('a[href="/designs"]').filter({ visible: true }).first();
    if (!(await link.count())) { await p.locator('[data-sidebar=trigger]').filter({ visible: true }).first().click(); await p.waitForTimeout(400); link = p.locator('a[href="/designs"]').filter({ visible: true }).first(); }
    await link.click();
  };
  const eraseRow = async (p, row) => {
    await p.getByRole('radio', { name: 'Eraser' }).filter({ visible: true }).first().click();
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
    for (let i = 1; i <= 12; i++) { await p.mouse.move(b.x + PAD + cw * 0.5 + (gw - cw) * i / 12, y); await p.waitForTimeout(16); }
    await p.mouse.up();
  };
  const shot = (p, n) => p.screenshot({ path: `${EVIDENCE_DIR}/${n}-${W}.png` });
  const res = { viewport: `${W}x${H}` };
  watch(page, 't1');

  // ── Row 14a: conflict in tab 2, then the sidebar "Designs" link, then open the design again ────────
  const t2 = await ctx.newPage(); await t2.setViewportSize({ width: W, height: H }); watch(t2, 't2');
  try {
    const A = await mkDesign(`E2E f6 14a ${RUN}`);
    await openEditor(page, A.id); await openEditor(t2, A.id);
    await eraseRow(page, 0); res.r14a_t1Saved = await waitTitle(page, 'Saved');
    await eraseRow(t2, 5); res.r14a_t2Conflict = await waitTitle(t2, 'Changed elsewhere');
    res.r14a_bannersBefore = await banners(t2);
    res.r14a_t2EmptyBeforeLeave = await empty(t2);
    await sidebarDesigns(t2);
    await t2.waitForTimeout(1200);
    res.r14a_pathAfterClick = new URL(t2.url()).pathname;
    res.r14a_leaveDialog = await t2.getByRole('alertdialog').count();
    if (res.r14a_leaveDialog) {
      await shot(t2, 'f6-14a-leave-dialog');
      await t2.getByRole('button', { name: 'Stay' }).click();
      await t2.waitForTimeout(500);
      res.r14a_afterStay = { path: new URL(t2.url()).pathname, banners: await banners(t2), status: await status(t2), empty: await empty(t2) };
      // Leave this time, then open the design again (the remount): the server's grid, one status, no banner.
      await sidebarDesigns(t2); await t2.waitForTimeout(800);
      await t2.getByRole('button', { name: 'Leave' }).click();
      await t2.waitForURL(/\/designs$/);
      await openByCard(t2, A.name);
      res.r14a_afterLeaveAndReopen = { banners: await banners(t2), status: await status(t2), empty: await empty(t2), t1Empty: await empty(page) };
    } else {
      // No dialog: the navigation happened. Reopening must show the banner again (the change is not dropped).
      if (/\/designs$/.test(t2.url())) await openByCard(t2, A.name);
      await t2.waitForTimeout(1500);
      res.r14a_afterRemount = { banners: await banners(t2), status: await status(t2), empty: await empty(t2) };
    }
    await shot(t2, 'f6-14a-after');
  } catch (e) { res.r14a_error = String(e).slice(0, 300); }
  await t2.close();

  // ── Row 21a: phone only. Palette sheet open/close, /designs and back, open Materials ──────────────
  if (W < 768) {
    try {
      const B = await mkDesign(`E2E f6 21a ${RUN}`);
      await page.goto(`${BASE}/designs`); await openByCard(page, B.name);
      const bottomBtn = (n) => page.getByRole('button', { name: new RegExp(`^${n}(:|$)`) }).filter({ visible: true }).last();
      const sheet = () => page.evaluate(() => { const d = document.querySelector('[role=dialog]'); if (!d) return null; return { tab: d.querySelector('[role=tab][aria-selected=true]')?.textContent, text: d.innerText.replace(/\s+/g, ' ').slice(0, 160) }; });
      await bottomBtn('Palette').click(); await page.waitForTimeout(500);
      res.r21a_paletteOpen = await sheet();
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      res.r21a_afterClose = await sheet();
      await sidebarDesigns(page); await page.waitForURL(/\/designs$/); await page.waitForTimeout(500);
      res.r21a_dialogsOnList = await page.locator('[role=dialog]').count();
      await openByCard(page, B.name);
      res.r21a_dialogsAfterBack = await page.locator('[role=dialog]').count();
      res.r21a_emptyOnEditor = await empty(page).catch(() => null);
      await bottomBtn('Materials').click(); await page.waitForTimeout(500);
      res.r21a_materialsOpen = await sheet();
      await shot(page, 'f6-21a-materials');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    } catch (e) { res.r21a_error = String(e).slice(0, 300); }
  } else res.r21a = 'n/a at this width (bottom sheet is phone only)';

  // ── Row 29: status through saved, saving, unsaved, then offline ─────────────────────────────────
  try {
    const C = await mkDesign(`E2E f6 29 ${RUN}`);
    await openEditor(page, C.id);
    // Record every status change (title + whether the text is visible) from inside the page.
    await page.evaluate(() => {
      window.__f6 = [];
      const read = () => { const el = document.querySelector('[role=status][title]'); if (!el) return; const s = el.querySelector('span.truncate'); const r = s?.getBoundingClientRect(); const v = !!r && r.width > 2 && getComputedStyle(s).position !== 'absolute'; const last = window.__f6.at(-1); if (!last || last.title !== el.title || last.textVisible !== v) window.__f6.push({ title: el.title, textVisible: v, t: Math.round(performance.now()) }); };
      read(); new MutationObserver(read).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    // Slow the save down so "saving" is visible for a while.
    await page.route('**/save', async (route) => { if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await eraseRow(page, 3);
    await page.waitForTimeout(300); await shot(page, 'f6-29-unsaved');
    res.r29_savedAfterStroke = await waitTitle(page, 'Saved', 10000);
    await page.unroute('**/save');
    await ctx.setOffline(true);
    await eraseRow(page, 6);
    res.r29_offline = await waitTitle(page, 'Offline – will save when back online', 10000);
    await shot(page, 'f6-29-offline');
    await ctx.setOffline(false);
    res.r29_backOnline = await waitTitle(page, 'Saved', 10000);
    res.r29_sequence = await page.evaluate(() => window.__f6);
    res.r29_a11y = await page.locator('[role=status][title]').evaluate((el) => ({ title: el.title, text: el.textContent }));
  } catch (e) { res.r29_error = String(e).slice(0, 300); await ctx.setOffline(false); }
  return { res, log };
}
