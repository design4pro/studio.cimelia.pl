async (page) => {
  // Row 21 (designer-2a.smoke.md): the three design pages at phone/tablet width with Chrome touch emulation.
  // No horizontal page scroll; one-finger drag on the grid paints and does not scroll the page; the bottom
  // bar's Palette and Materials buttons open a bottom sheet; every tap target >= 44 px.
  // Viewport: whatever browser_resize set; set BASE and EVIDENCE_DIR in the SET ME block. Touch emulation is cleared at the end.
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
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<') || TRUSTED_ORIGIN.includes('<')) throw new Error('r21-phone.js: set BASE, EVIDENCE_DIR and TRUSTED_ORIGIN at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || !LOCAL.test(TRUSTED_ORIGIN)) throw new Error('BASE and TRUSTED_ORIGIN must be local origins');
  const { width: W, height: H } = page.viewportSize();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
  const errors = [];
  const onCons = (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); };
  const onResp = (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); };
  page.on('console', onCons); page.on('response', onResp);
  const shot = (n) => page.screenshot({ path: `${EVIDENCE_DIR}/${n}-${W}.png` });
  // Small tap targets, measured by what a finger hits: sample elementFromPoint on a 2 px grid around each
  // visible control and keep the points that resolve to it. A hit counts when the top element is the control,
  // inside it, a ::after overlay of it (that resolves to the control itself), a <label> whose .control is it,
  // or an input group holding it. The hit box is the bounding box of those points.
  const small = () => page.evaluate(() => {
    const sel = 'button, a[href], [role=radio], [role=tab], [role=checkbox], [role=combobox], input:not([type=hidden]), select, textarea';
    const owns = (el, top) => {
      if (!top) return false;
      if (el === top || el.contains(top)) return true;
      const lab = top.closest('label');
      if (lab && lab.control === el) return true;
      const g = top.closest('[data-slot=input-group]');
      return !!g && g.contains(el);
    };
    return [...document.querySelectorAll(sel)].flatMap((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') return [];
      if (r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) return [];
      if (!owns(el, document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return []; // covered
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const M = 40;
      for (let y = Math.max(0, r.top - M); y <= Math.min(innerHeight - 1, r.bottom + M); y += 2)
        for (let x = Math.max(0, r.left - M); x <= Math.min(innerWidth - 1, r.right + M); x += 2)
          if (owns(el, document.elementFromPoint(x, y))) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const w = Math.round(x1 - x0 + 2), h = Math.round(y1 - y0 + 2);
      const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || `${el.tagName}[${el.getAttribute('data-slot') ?? ''}${el.getAttribute('title') ?? ''}]`).trim().slice(0, 40);
      return w < 44 || h < 44 ? [`${name} hit ${w}x${h} (box ${Math.round(r.width)}x${Math.round(r.height)})`] : [];
    });
  });
  // Hit box of one locator (same rule as small()), for the corner taps.
  const hitBox = (loc) => loc.evaluate((el) => {
    const owns = (top) => !!top && (el === top || el.contains(top) || top.closest('label')?.control === el || !!top.closest('[data-slot=input-group]')?.contains(el));
    const r = el.getBoundingClientRect(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = Math.max(0, r.top - 40); y <= Math.min(innerHeight - 1, r.bottom + 40); y += 1)
      for (let x = Math.max(0, r.left - 40); x <= Math.min(innerWidth - 1, r.right + 40); x += 2)
        if (owns(document.elementFromPoint(x, y))) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
  });
  const tap = async (x, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const hscroll = () => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  // The probe uses English accessible names: set the user's locale to en (as r23-polish.js sets pl).
  await page.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale: 'en' } });
  const res = { viewport: `${W}x${H}` };
  res.coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  try {
    // /designs
    await page.goto(`${BASE}/designs`); await page.waitForTimeout(800);
    res.list = { hscroll: await hscroll(), small: await small() }; await shot('r21-designs');
    // Corner taps: card link (bottom-right corner of its hit box, far from the text) must navigate.
    const card = page.locator('a[href^="/designs/"]:not([href="/designs/new"])').filter({ visible: true }).first();
    const cb = await hitBox(card); const href = await card.getAttribute('href');
    res.cardTap = { hit: cb, at: [cb.x1 - 3, cb.y1 - 3] };
    await tap(cb.x1 - 3, cb.y1 - 3); await page.waitForTimeout(1200);
    res.cardTap.navigated = new URL(page.url()).pathname === href;
    await page.goto(`${BASE}/designs`); await page.waitForTimeout(800);
    // Search: tap the far-left corner of the group (the icon side); the input must get focus.
    const search = page.locator('input[type=search], [data-slot=input-group] input').filter({ visible: true }).first();
    if (await search.count()) {
      const sb = await hitBox(search); res.searchTap = { hit: sb, at: [sb.x0 + 2, sb.y1 - 2] };
      await tap(sb.x0 + 2, sb.y1 - 2); await page.waitForTimeout(300);
      res.searchTap.focused = await search.evaluate((el) => document.activeElement === el);
    }
    // /designs/new
    await page.goto(`${BASE}/designs/new`); await page.waitForTimeout(800);
    res.newPage = { hscroll: await hscroll(), small: await small() }; await shot('r21-new');
    // Radio: tap the far-right corner of the second radio's label row; it must become checked.
    const radio = page.getByRole('radio').filter({ visible: true }).nth(1);
    const rb = await hitBox(radio); res.radioTap = { hit: rb, at: [rb.x1 - 2, rb.y1 - 2], before: await radio.getAttribute('aria-checked') };
    await tap(rb.x1 - 2, rb.y1 - 2); await page.waitForTimeout(300);
    res.radioTap.after = await radio.getAttribute('aria-checked');
    // Editor: a fresh 10 x 20 design.
    const name = `E2E r21 ${Date.now().toString(36)}`;
    const r = await page.request.post(BASE + '/designs/new', { form: { intent: 'create', name, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
    const id = r.headers()['location'].split('/').pop();
    const g = await (await page.request.get(`${BASE}/designs/${id}/save`)).json();
    await page.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: '1'.repeat(200), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }], revision: g.revision } });
    await page.goto(`${BASE}/designs/${id}`); await page.waitForSelector('[data-grid-drawing]'); await page.waitForTimeout(800);
    res.editor = { hscroll: await hscroll(), small: await small() }; await shot('r21-editor');
    // One-finger drag on the grid, with colour A (pencil) over a grid of colour B.
    const pencil = page.getByRole('radio', { name: 'Pencil' }).filter({ visible: true }).first();
    res.pencilBox = await pencil.boundingBox();
    if ((await pencil.getAttribute('aria-checked')) !== 'true') await pencil.click({ timeout: 4000 });
    const b = await page.locator('[data-grid-drawing]').boundingBox();
    const fr = await page.locator('[role=region][aria-label="Bead grid"]').boundingBox();
    const x0 = b.x + 24 + 8, y0 = Math.max(b.y + 24 + 8, fr.y + 8), y1 = Math.min(y0 + 200, fr.y + fr.height - 8);
    const before = await page.evaluate(() => ({ win: scrollY, fr: document.querySelector('[role=region][aria-label="Bead grid"]').scrollTop, stats: document.querySelector('[role=region][aria-label="Bead grid"]').parentElement.parentElement.querySelector('p')?.innerText }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= 15; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0, y: y0 + (y1 - y0) * i / 15, id: 1 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    const statsText = async () => (await page.locator('p', { hasText: /empty cell/ }).first().textContent()) ?? '';
    res.drag = { before, after: await page.evaluate(() => ({ win: scrollY, fr: document.querySelector('[role=region][aria-label="Bead grid"]').scrollTop })), stats: await statsText(), undoEnabled: !(await page.getByRole('button', { name: 'Undo' }).isDisabled()) };
    // Bottom bar: Palette and Materials open a bottom sheet.
    const sheetSide = () => page.evaluate(() => { const d = document.querySelector('[role=dialog]'); if (!d) return null; const r = d.getBoundingClientRect(); return { side: d.getAttribute('data-side') ?? d.className.match(/bottom|top|left|right/)?.[0], top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), tab: d.querySelector('[role=tab][aria-selected=true]')?.textContent }; });
    // Bottom bar: "Palette: <active colour>" and "Materials" (accessible names).
    const bottomBtn = (n) => page.getByRole('button', { name: new RegExp(`^${n}(:|$)`) }).filter({ visible: true }).last();
    res.paletteBtn = await bottomBtn('Palette').boundingBox().catch(() => null);
    res.materialsBtn = await bottomBtn('Materials').boundingBox().catch(() => null);
    await bottomBtn('Palette').click({ timeout: 4000 }); await page.waitForTimeout(500);
    res.paletteSheet = await sheetSide(); res.paletteSheetSmall = await small(); await shot('r21-palette-sheet');
    // A dialog from the sheet (add colour), to measure the Dialog close button.
    const add = page.locator('[role=dialog]').getByRole('button', { name: /add/i }).first();
    if (await add.count()) {
      await add.click({ timeout: 4000 }); await page.waitForTimeout(500);
      res.dialogSmall = await small(); res.dialogTitle = await page.locator('[role=dialog] h2').last().textContent().catch(() => null);
      await shot('r21-add-colour-dialog');
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    await bottomBtn('Materials').click({ timeout: 4000 }); await page.waitForTimeout(500);
    res.materialsSheet = await sheetSide(); res.sheetSmall = await small(); await shot('r21-materials-sheet');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  } catch (e) { res.error = String(e).slice(0, 300); }
  page.off('console', onCons); page.off('response', onResp);
  await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await page.setViewportSize({ width: W, height: H });
  await cdp.detach();
  res.errors = errors;
  return res;
}
