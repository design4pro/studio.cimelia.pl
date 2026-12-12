async (page) => {
  // Step 3a.10 smoke run (plan beadbrush-parity-phase-3a §4 3a.10, §5 G1–G19, §6 smoke; run log
  // e2e/designer-3a.smoke.md). Row 4 (hits) is e2e/designer-probes/p3a-hits.js; row 15 is step 3a.9.
  // Run with Playwright MCP `browser_run_code_unsafe` or `run-node.cjs`, on the DEV server (:5281, serves /e2e/),
  // after e2e/designer-login.js signed a throwaway user up (LOCALE en) in a context tagged LABEL.
  //
  // State is read from the page: the editor's reducer state through the React fiber of the drawing element
  // (read-only), stored values through `/designs/<id>.data` (turbo-stream, decoded here). Designs are made inside
  // the page with same-origin form posts, like e2e/designer-2a-seed.mjs. Returns numbers, labels and ids only.
  // Touch rows at 375 run in a second context (hasTouch, isMobile, dpr 2) with the cookies copied inside this
  // function, so `pointer-coarse` sizes apply. Screenshots go to EVIDENCE_DIR.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const LABEL = '<label>';
  const EVIDENCE_DIR = 'studio/e2e/evidence/<dir>'; // relative to the workspace root, git-ignored
  const PARTS = []; // new, paint, resize, selection, keys, chart, copy, dialog375, dark, remount, reg, polish
  const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, EVIDENCE_DIR].some((v) => v.includes('<')) || !PARTS.length) throw new Error('s3a-smoke.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());

  const PAD = 24;
  const FRAME = '[role=region][tabindex="0"]';
  const out = { errors: [], failedRequests: [], res: {} };
  const res = out.res;
  const watch = (p) => {
    p.on('console', (m) => { if (m.type() === 'error') out.errors.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 200)}`); });
    p.on('pageerror', (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 200)));
    p.on('response', (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  };
  watch(page);
  const wait = (ms, p = page) => p.waitForTimeout(ms);
  const step = async (name, fn) => { try { return await fn(); } catch (e) { res[name + '_ERROR'] = String(e).split('\n')[0].slice(0, 300); return null; } };
  const shot = async (name, p = page) => { await p.screenshot({ path: `${EVIDENCE_DIR}/${name}.png` }); return `${name}.png`; };

  // ── data ─────────────────────────────────────────────────────────────────────────────────────────────
  /** Make a design inside the page (same-origin form post + JSON save), like designer-2a-seed.mjs. */
  const mk = async ({ name, stitch, bead = 'cyl-11', cols, rows, grid = null, palette = null, cord = null }, p = page) => {
    if (!/^\/designs/.test(new URL(p.url()).pathname) || p.url() === 'about:blank') await p.goto(BASE + '/designs');
    return p.evaluate(async ({ name, stitch, bead, cols, rows, grid, palette, cord }) => {
      const f = { intent: 'create', name, stitch, bead, cols: String(cols), rows: String(rows), wristCm: '16,5' };
      if (cord) f.cord = cord;
      const r = await fetch('/designs/new', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(f) });
      if (!r.redirected) throw new Error(`create ${name}: HTTP ${r.status}`);
      const id = new URL(r.url).pathname.split('/').pop();
      if (grid) {
        const { revision } = await (await fetch(`/designs/${id}/save`)).json();
        const s = await fetch(`/designs/${id}/save`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cols, rows, grid, mask: null, palette, revision }) });
        if (s.status !== 200) throw new Error(`save ${name}: HTTP ${s.status}`);
      }
      return id;
    }, { name, stitch, bead, cols, rows, grid, palette, cord });
  };
  const PAL3 = [
    { kind: 'custom', hex: '#111111', label: 'Black', symbol: 'A' },
    { kind: 'custom', hex: '#c0392b', label: 'Red', symbol: 'B' },
    { kind: 'custom', hex: '#2980b9', label: 'Blue', symbol: 'C' },
  ];
  /** Stored design, decoded from the route's turbo-stream `.data`. */
  const stored = async (id, p = page) => {
    const t = await (await p.request.get(`${BASE}/designs/${id}.data`)).text();
    const a = JSON.parse(t);
    const memo = new Map();
    const val = (i) => {
      if (i < 0) return null;
      if (memo.has(i)) return memo.get(i);
      const v = a[i];
      if (Array.isArray(v)) { if (v[0] === 'D') return v[1]; const o = []; memo.set(i, o); for (const j of v) o.push(val(j)); return o; }
      if (v && typeof v === 'object') { const o = {}; memo.set(i, o); for (const [k, j] of Object.entries(v)) o[a[+k.slice(1)]] = val(j); return o; }
      return v;
    };
    const d = val(0)['routes/design'].data.design;
    return { stitch: d.stitch, cols: d.cols, rows: d.rows, grid: d.grid, beadworkLengthMm: d.beadworkLengthMm, revision: d.revision, name: d.name };
  };

  // ── editor ───────────────────────────────────────────────────────────────────────────────────────────
  const open = async (id, vp, p = page, query = '') => {
    if (vp) await p.setViewportSize(vp);
    await p.goto(`${BASE}/designs/${id}${query}`);
    if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
    await p.waitForSelector('[data-grid-drawing]');
    await wait(900, p);
  };
  /** The editor's reducer state, read through the drawing element's React fiber (read-only; from s2b-smoke.js). */
  const S = (p = page) => p.evaluate(() => {
    const el = document.querySelector('[data-grid-drawing]');
    if (!el) return null;
    const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
    const editorHook = (f) => { for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) { const s = h.memoizedState; if (s && s.doc && s.doc.grid && Array.isArray(s.undo)) return s; } return null; };
    let type = null, top = null;
    for (let f = el[k]; f; f = f.return) { if (!type && editorHook(f)) type = f.type; top = f; }
    const stack = [top.stateNode.current];
    let found = null;
    while (stack.length && !found) { const f = stack.pop(); if (f.type === type && editorHook(f)) found = f; else { if (f.sibling) stack.push(f.sibling); if (f.child) stack.push(f.child); } }
    const s = found && editorHook(found);
    if (!s) return null;
    return { cols: s.doc.grid.cols, rows: s.doc.grid.rows, cells: Array.from(s.doc.grid.cells), undo: s.undo.length, redo: s.redo.length, tool: s.tool, color: s.color, sel: s.selection, clip: s.clipboard ? { fromRow: s.clipboard.fromRow } : null, sym: s.symmetry, zoom: s.zoom };
  });
  const changed = (a, b) => { const o = []; for (let i = 0; i < a.cells.length; i++) if (a.cells[i] !== b.cells[i]) o.push(i); return o; };
  /** Bead size and drawing rect for a staggered grid. */
  const geom = (stitch, cols, rows, p = page) => p.evaluate(({ PAD, stitch, cols, rows }) => {
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const f = document.querySelector('[role=region][tabindex="0"]');
    const fr = f.getBoundingClientRect();
    const bw = (d.width - 2 * PAD) / (cols + (stitch === 'brick' && rows >= 2 ? 0.5 : 0));
    const bh = (d.height - 2 * PAD) / (rows + (stitch === 'peyote' ? 0.5 : 0));
    return { d: { x: d.x, y: d.y, w: d.width, h: d.height }, f: { x: fr.x, y: fr.y, w: f.clientWidth, h: f.clientHeight }, bw, bh, stitch, cols, rows };
  }, { PAD, stitch, cols, rows });
  const center = (g, c, k) => [
    g.d.x + PAD + g.bw * (c + 0.5 + (g.stitch === 'brick' && k % 2 ? 0.5 : 0)),
    g.d.y + PAD + g.bh * (k + 0.5 + (g.stitch === 'peyote' && c % 2 ? 0.5 : 0)),
  ];
  const clickCell = async (stitch, c, k, p = page) => {
    const s = await S(p);
    const g = await geom(stitch, s.cols, s.rows, p);
    const [x, y] = center(g, c, k);
    await p.mouse.click(x, y);
    await wait(150, p);
  };
  const dragCells = async (stitch, c0, k0, c1, k1, p = page) => {
    const s = await S(p);
    const g = await geom(stitch, s.cols, s.rows, p);
    const a = center(g, c0, k0), b = center(g, c1, k1);
    await p.mouse.move(a[0], a[1]); await p.mouse.down();
    await p.mouse.move(b[0], b[1], { steps: 6 }); await p.mouse.up();
    await wait(200, p);
  };
  const visible = async (loc) => { for (const l of await loc.all()) if (await l.isVisible()) return l; return null; };
  const setTool = async (name, p = page) => {
    const r = await visible(p.getByRole('radio', { name, exact: true }));
    if (r) { await r.click(); await wait(120, p); return 'bar'; }
    await p.getByRole('button', { name: /^More tools/ }).click();
    await p.getByRole('menuitemradio', { name: new RegExp('^' + name + '(?! (rows|rectangle))') }).click();
    await wait(150, p);
    return 'menu';
  };
  /** A rail toggle at lg, a menu checkbox below lg. */
  const setOption = async (name, on, p = page) => {
    const b = await visible(p.getByRole('button', { name, exact: true }));
    if (b) { if ((await b.getAttribute('aria-pressed')) !== String(on)) await b.click(); await wait(120, p); return 'bar'; }
    await p.getByRole('button', { name: /^More tools/ }).click();
    const item = p.getByRole('menuitemcheckbox', { name });
    if ((await item.getAttribute('aria-checked')) !== String(on)) await item.click();
    await p.keyboard.press('Escape');
    await wait(150, p);
    return 'menu';
  };
  const setColor = async (i, p = page) => {
    for (let k = 0; k < 20; k++) {
      if ((await S(p)).color === i) return;
      await p.evaluate(() => document.activeElement?.blur());
      await p.keyboard.press(']');
    }
    throw new Error('setColor ' + i);
  };
  const btn = (name, p = page) => visible(p.getByRole('button', { name, exact: true }));
  const moreActions = async (item, p = page) => {
    await p.getByRole('button', { name: 'More actions' }).click();
    await p.getByRole('menuitem', { name: item }).click();
    await wait(300, p);
  };
  const waitSaved = async (p = page) => {
    // The save status settles to "Saved" (or the autosave runs) a moment after the last change.
    for (let i = 0; i < 40; i++) {
      const t = await p.evaluate(() => document.querySelector('[data-save-status], [aria-live]')?.textContent ?? '');
      await wait(250, p);
      if (i > 8 && !/Saving|Unsaved/i.test(t)) break;
    }
    await wait(800, p);
  };
  const openChart = async (p = page) => {
    const b = await visible(p.getByRole('button', { name: 'Word chart', exact: true }));
    let via;
    if (b) { await b.click(); via = 'bar'; } else { await p.getByRole('button', { name: 'More actions' }).click(); await p.getByRole('menuitem', { name: 'Word chart' }).click(); via = 'menu'; }
    await p.getByRole('dialog').waitFor();
    await wait(250, p);
    return via;
  };
  const chartState = (p = page) => p.evaluate(() => {
    const dlg = document.querySelector('[role=dialog]');
    if (!dlg) return null;
    const radios = [...dlg.querySelectorAll('[role=radio]')];
    return {
      title: dlg.querySelector('h2')?.textContent,
      corners: radios.map((r) => r.textContent.trim()),
      pressed: radios.filter((r) => r.getAttribute('aria-checked') === 'true' || r.getAttribute('data-state') === 'on').map((r) => r.textContent.trim()),
      hint: [...dlg.querySelectorAll('p')].map((e) => e.textContent).find((t) => /pick up rows|rzędy 1 i 2/i.test(t)) ?? null,
      text: dlg.querySelector('pre')?.textContent ?? null,
    };
  });
  const pickCorner = async (label, p = page) => { await p.getByRole('dialog').getByRole('radio', { name: label }).click(); await wait(200, p); };
  const closeDialog = async (p = page) => { await p.keyboard.press('Escape'); await wait(300, p); };
  const hOverflow = (p = page) => p.evaluate(() => ({ docW: document.documentElement.scrollWidth, vw: innerWidth }));
  const touchCtx = async (vp, extra = {}) => {
    const t = await page.context().browser().newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...extra });
    await t.addCookies(await ctx.cookies()); // stays inside this function; never returned
    const p = await t.newPage();
    watch(p);
    return { t, p };
  };
  const expectedSeed = (corner) => [
    'E2E peyote 6x4', 'A = Black (10)', 'B = Red (6)', 'C = Blue (7)', '_ = empty cell', '',
    ...(corner === 'bl'
      ? ['Rows 1–2 (→): 2B, 4A', 'Row 3 (←): 2A, 1C', 'Row 4 (→): 2C, 1A', 'Row 5 (←): 1_, 1C, 1B', 'Row 6 (→): 1A, 1B, 1C', 'Row 7 (←): 1C, 1B, 1A', 'Row 8 (→): 1A, 1B, 1C']
      : ['Rows 1–2 (←): 2C, 2B, 2A', 'Row 3 (→): 1A, 1B, 1C', 'Row 4 (←): 1_, 1C, 1B', 'Row 5 (→): 2C, 1A', 'Row 6 (←): 2A, 1C', 'Row 7 (→): 1B, 2A', 'Row 8 (←): 2A, 1B']),
    '',
  ].join('\n');
  const SEED_GRID = '001122' + '01122.' + '222000' + '110000';
  const seed6x4 = (name = 'E2E peyote 6x4') => mk({ name, stitch: 'peyote', cols: 6, rows: 4, grid: SEED_GRID, palette: PAL3 });

  // ── Rows 1–3 and (f): /designs/new ─────────────────────────────────────────────────────────────────
  if (PARTS.includes('new')) for (const vp of VIEWPORTS) await step('new' + vp.width, async () => {
    const R = (res['new' + vp.width] = {});
    await page.setViewportSize(vp);
    const fresh = async () => { await page.goto(BASE + '/designs/new'); await page.waitForSelector('#stitch-peyote'); await wait(400); };
    const beadText = () => page.locator('#design-bead').textContent();
    // Row 1: tiles, hints, bead switch.
    await fresh();
    R.tiles = await page.evaluate(() => ['loom', 'peyote', 'brick', 'stringing'].map((s) => { const el = document.getElementById('stitch-' + s); const lab = el?.closest('label'); return lab ? lab.textContent.trim().replace(/\s+/g, ' ') : null; }));
    R.beadStart = await beadText();
    await page.locator('#stitch-peyote').click(); await wait(150);
    R.beadAfterPeyote = await beadText();
    await page.locator('#stitch-brick').click(); await wait(150);
    R.beadAfterBrick = await beadText();
    // Chosen first: pick a bead other than the current one (a Select does not report re-picking the same value).
    await fresh();
    await page.locator('#design-bead').click();
    await page.getByRole('option', { name: 'Round 8/0' }).click(); await wait(150);
    await page.locator('#stitch-peyote').click(); await wait(150);
    R.beadChosenThenPeyote = await beadText();
    await page.locator('#stitch-brick').click(); await wait(150);
    R.beadChosenThenBrick = await beadText();
    await fresh();
    await page.locator('#stitch-peyote').click(); await wait(150);
    await page.locator('#design-bead').click();
    await page.getByRole('option', { name: 'Round 11/0' }).click(); await wait(150);
    await page.locator('#stitch-brick').click(); await wait(150);
    R.beadPeyoteRoundThenBrick = await beadText();
    await page.locator('#stitch-loom').click(); await wait(150);
    R.beadPeyoteRoundThenLoom = await beadText();
    R.overflow1 = await hOverflow();
    R.shot1 = await shot(`r1-new-${vp.width}`);

    // Row 2: count mode, peyote 10 × 20, then 21.
    await fresh();
    const name2 = `E2E r2 peyote ${vp.width} ${Date.now().toString(36)}`;
    await page.locator('#design-name').fill(name2);
    await page.locator('#stitch-peyote').click();
    await page.getByRole('tab', { name: 'By bead count' }).click();
    await page.locator('#count-cols').fill('10');
    await page.locator('#count-rows').fill('21'); await wait(200);
    R.odd = await page.evaluate(() => ({ error: document.getElementById('count-rows-error')?.textContent ?? null, createDisabled: [...document.querySelectorAll('button[type=submit]')].map((b) => b.disabled || b.getAttribute('aria-disabled')) }));
    const urlBefore = page.url();
    await page.getByRole('button', { name: 'Create design' }).click({ force: true, timeout: 3000 }).catch((e) => { R.oddClick = String(e).slice(0, 80); });
    await wait(800);
    R.oddStayed = page.url() === urlBefore;
    R.oddShot = await shot(`r2-odd-${vp.width}`);
    await page.locator('#count-rows').fill('20'); await wait(200);
    R.summary2 = await page.evaluate(() => [...document.querySelectorAll('dl')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
    await Promise.all([page.waitForURL(/\/designs\/[0-9a-f-]{36}/), page.getByRole('button', { name: 'Create design' }).click()]);
    const id2 = page.url().split('/').pop().split('?')[0];
    await page.waitForSelector('[data-grid-drawing]'); await wait(600);
    R.stored2 = await stored(id2);
    delete R.stored2.grid; delete R.stored2.revision;
    R.header2 = await page.evaluate(() => [...document.querySelectorAll('button span')].filter((s) => / × /.test(s.textContent) && !s.children.length || /·.*×/.test(s.textContent)).map((s) => ({ t: s.textContent, shown: s.getClientRects().length > 0 && getComputedStyle(s).display !== 'none' })));
    R.canvasLabel2 = await page.evaluate(() => document.querySelector('canvas[role=img]').getAttribute('aria-label'));
    R.shot2 = await shot(`r2-editor-${vp.width}`);
    await page.goto(BASE + '/designs'); await wait(600);
    R.card2 = await page.evaluate((n) => { const a = [...document.querySelectorAll('a[data-card-link]')].find((x) => x.textContent === n); return a?.parentElement.textContent.replace(/\s+/g, ' ').trim() ?? null; }, name2);

    // Row 3: wrist mode for peyote and brick (wrist 16, ease 1.5, clasp 10, width 10 columns).
    for (const st of ['peyote', 'brick']) {
      await fresh();
      const name3 = `E2E r3 ${st} ${vp.width} ${Date.now().toString(36)}`;
      await page.locator('#design-name').fill(name3);
      await page.locator('#stitch-' + st).click();
      await page.getByRole('tab', { name: 'By wrist size' }).click();
      await page.locator('#wristCm').fill('16');
      await page.locator('#easeCm').fill('1,5');
      await page.locator('#claspMm').fill('10');
      const colsToggle = await visible(page.getByRole('radio', { name: 'beads', exact: true }));
      if (colsToggle) await colsToggle.click();
      await page.locator('#design-width').fill('10'); await wait(300);
      R['summary3_' + st] = await page.evaluate(() => [...document.querySelectorAll('dl')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
      await Promise.all([page.waitForURL(/\/designs\/[0-9a-f-]{36}/), page.getByRole('button', { name: 'Create design' }).click()]);
      const id3 = page.url().split('/').pop().split('?')[0];
      await page.waitForSelector('[data-grid-drawing]'); await wait(800);
      const st3 = await stored(id3);
      R['stored3_' + st] = { cols: st3.cols, rows: st3.rows, beadworkLengthMm: st3.beadworkLengthMm };
      // Materials panel: the aside at lg; below lg the panel sheet (Materials tab).
      if (vp.width >= 1024) {
        await page.getByRole('tab', { name: 'Materials' }).first().click(); await wait(300);
        R['materials3_' + st] = await page.evaluate(() => document.querySelector('aside')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 700));
      } else {
        await page.getByRole('button', { name: /^Palette/ }).first().click(); await wait(400);
        await (await visible(page.getByRole('tab', { name: 'Materials' }))).click(); await wait(300);
        R['materials3_' + st] = await page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((d) => d.textContent).join(' ').replace(/\s+/g, ' ').trim().slice(0, 700));
        R['materialsShot3_' + st] = await shot(`r3-materials-${st}-${vp.width}`);
        await page.keyboard.press('Escape');
      }
      await page.goto(BASE + '/designs'); await wait(600);
      R['card3_' + st] = await page.evaluate((n) => { const a = [...document.querySelectorAll('a[data-card-link]')].find((x) => x.textContent === n); return a?.parentElement.textContent.replace(/\s+/g, ' ').trim() ?? null; }, name3);
    }
    R.shot3 = await shot(`r3-list-${vp.width}`);
  });

  // ── Row 5: pencil, fill through the offset neighbour, undo, redo ────────────────────────────────────
  if (PARTS.includes('paint')) for (const vp of VIEWPORTS) for (const st of ['peyote', 'brick']) await step(`paint_${st}_${vp.width}`, async () => {
    const R = (res[`paint_${st}_${vp.width}`] = {});
    // 4 × 3; cells 1 (col 1, row 0) and 4 (col 0, row 1) are colour 0 and touch only through the stagger.
    const id = await mk({ name: `E2E r5 ${st}`, stitch: st, cols: 4, rows: 3, grid: '1011' + '0111' + '1111', palette: PAL3 });
    await open(id, vp);
    const a = await S();
    await setColor(2); await setTool('Pencil');
    await clickCell(st, 3, 2);
    let b = await S();
    R.pencil = { changed: changed(a, b), undoSteps: b.undo - a.undo };
    await setTool('Fill');
    await clickCell(st, 0, 1);
    const c = await S();
    R.fill = { changed: changed(b, c), values: changed(b, c).map((i) => c.cells[i]), undoSteps: c.undo - b.undo };
    await (await btn('Undo')).click(); await wait(200);
    const d = await S();
    R.undo = { backToBefore: changed(b, d).length === 0, redo: d.redo };
    await (await btn('Redo')).click(); await wait(200);
    const e = await S();
    R.redo = { sameAsFill: changed(c, e).length === 0 };
    R.shot = await shot(`r5-${st}-${vp.width}`);
  });

  // ── Row 6, (b), (e): resize pairs, stagger kept, corner reset, reload ───────────────────────────────
  if (PARTS.includes('resize')) for (const vp of VIEWPORTS) await step('resize' + vp.width, async () => {
    const R = (res['resize' + vp.width] = {});
    const openResize = async () => { await moreActions('Resize grid'); await page.getByRole('dialog').waitFor(); };
    const dialogInfo = () => page.evaluate(() => {
      const d = document.querySelector('[role=dialog]');
      const input = d.querySelector('input[inputmode=numeric]');
      const label = input && d.querySelector(`label[for="${input.id}"]`);
      const apply = [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Resize');
      return { count: input?.value, label: label?.textContent ?? null, applyDisabled: apply?.disabled ?? null, text: d.textContent.replace(/\s+/g, ' ').match(/(At the (left|top) edge[^.]*\.)/)?.[1] ?? null, size: d.textContent.match(/New size\s*([\d,]+ × [\d,]+)/)?.[1] ?? null };
    });
    const setEdge = async (edge, change, n) => {
      const d = page.getByRole('dialog');
      await d.getByRole('radio', { name: edge }).click();
      await d.getByRole('radio', { name: change }).click();
      if (n != null) await d.locator('input[inputmode=numeric]').fill(String(n));
      await wait(150);
    };
    const apply = async () => { await page.getByRole('dialog').getByRole('button', { name: 'Resize' }).click(); await wait(400); };
    const stagger = (before, after, dc, dk) => {
      // every kept bead keeps its value at (c + dc, k + dk), and the parity of c (peyote) or k (brick) is unchanged
      let bad = 0, kept = 0;
      for (let k = 0; k < before.rows; k++) for (let c = 0; c < before.cols; c++) {
        const c2 = c + dc, k2 = k + dk;
        if (c2 < 0 || k2 < 0 || c2 >= after.cols || k2 >= after.rows) continue;
        kept++;
        if (before.cells[k * before.cols + c] !== after.cells[k2 * after.cols + c2]) bad++;
      }
      return { kept, mismatched: bad, parityKept: dc % 2 === 0 && dk % 2 === 0 };
    };

    // Peyote 6 × 4 (the seed grid).
    const pid = await seed6x4('E2E r6 peyote');
    await open(pid, vp);
    let s0 = await S();
    // (b): corners before.
    await openChart(); await pickCorner('Top right'); R.cornerPickedEven = (await chartState()).pressed; await closeDialog();
    await openResize();
    await setEdge('Top', 'Add', null);
    R.e_peyoteTop = await dialogInfo();
    await setEdge('Left', 'Add', null);
    R.e_peyoteLeftAuto = await dialogInfo(); // 1 → 2 on switching to the paired edge
    await page.getByRole('dialog').locator('input[inputmode=numeric]').fill('1'); await wait(150);
    R.peyoteLeftPlus1 = await dialogInfo();
    await page.getByRole('dialog').getByRole('button', { name: 'One more' }).click(); await wait(100);
    R.e_peyoteLeftStepper = (await dialogInfo()).count; // 1 → 2
    await page.getByRole('dialog').getByRole('button', { name: 'One more' }).click(); await wait(100);
    R.e_peyoteLeftStepper += ' → ' + (await dialogInfo()).count; // 2 → 4
    await page.getByRole('dialog').locator('input[inputmode=numeric]').fill('2'); await wait(150);
    await apply();
    let s1 = await S();
    R.peyoteLeftPlus2 = { size: `${s1.cols}x${s1.rows}`, ...stagger(s0, s1, 2, 0) };
    await openResize(); await setEdge('Right', 'Add', 1); R.peyoteRightPlus1Dialog = await dialogInfo(); await apply();
    const s2 = await S();
    R.peyoteRightPlus1 = { size: `${s2.cols}x${s2.rows}`, ...stagger(s1, s2, 0, 0) };
    await openChart(); R.b_cornersOdd = await chartState(); await closeDialog();
    // Near miss: TR is valid for even and odd, so it must survive. Now pick TL (odd only), go back to even.
    await openChart(); await pickCorner('Top left'); await closeDialog();
    await openResize(); await setEdge('Right', 'Remove', 1); await apply();
    await openChart(); R.b_cornersBackToEven = await chartState(); await closeDialog();
    delete R.b_cornersOdd.text; delete R.b_cornersBackToEven.text;
    R.shotPeyote = await shot(`r6-peyote-${vp.width}`);
    const pBefore = await S();
    await waitSaved();
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(900);
    const pAfter = await S();
    R.peyoteReload = { size: `${pAfter.cols}x${pAfter.rows}`, identical: pBefore.cols === pAfter.cols && changed(pBefore, pAfter).length === 0 };

    // Brick 5 × 3.
    const bid = await mk({ name: 'E2E r6 brick', stitch: 'brick', cols: 5, rows: 3, grid: '01201' + '20120' + '12012', palette: PAL3 });
    await open(bid, vp);
    s0 = await S();
    await openResize(); await setEdge('Top', 'Remove', 1);
    R.brickTopMinus1 = await dialogInfo();
    await setEdge('Top', 'Add', 1);
    R.e_brickTopPlus1 = await dialogInfo();
    await page.getByRole('dialog').locator('input[inputmode=numeric]').fill('2'); await wait(150);
    await apply();
    s1 = await S();
    R.brickTopPlus2 = { size: `${s1.cols}x${s1.rows}`, ...stagger(s0, s1, 0, 2) };
    await openResize(); await setEdge('Left', 'Add', 1); await apply();
    const b2 = await S();
    R.brickLeftPlus1 = { size: `${b2.cols}x${b2.rows}`, ...stagger(s1, b2, 1, 0) };
    R.shotBrick = await shot(`r6-brick-${vp.width}`);
    await waitSaved();
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(900);
    const b3 = await S();
    R.brickReload = { size: `${b3.cols}x${b3.rows}`, identical: b2.cols === b3.cols && changed(b2, b3).length === 0 };
  });

  // ── Row 7, (c), (d): brick paste / repeat parity, loom and peyote, mirror hint ─────────────────────
  if (PARTS.includes('selection')) for (const vp of VIEWPORTS) await step('selection' + vp.width, async () => {
    const R = (res['selection' + vp.width] = {});
    const bar = () => page.evaluate(() => {
      const tb = document.querySelector('[role=toolbar][aria-label="Selection"]');
      if (!tb) return null;
      const b = (n) => [...tb.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === n || x.textContent.trim() === n);
      const hint = tb.parentElement.textContent.includes('In brick stitch, paste an even number');
      return { paste: b('Paste')?.disabled ?? 'absent', repeat: b('Repeat')?.disabled ?? 'absent', hint };
    });
    const selRows = async (st, k0, k1) => { await setTool('Select'); if (k0 === k1) await clickCell(st, 1, k0); else await dragCells(st, 1, k0, 1, k1); };
    const copyBtn = async () => { await page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Copy' }).click(); await wait(150); };
    for (const st of ['brick', 'peyote', 'loom']) {
      const id = await mk({ name: `E2E r7 ${st}`, stitch: st, bead: st === 'loom' ? 'round-11' : 'cyl-11', cols: 6, rows: 6, grid: Array.from({ length: 36 }, (_, i) => String(Math.floor(i / 6) % 3)).join(''), palette: PAL3 });
      await open(id, vp);
      const T = (R[st] = {});
      await selRows(st, 0, 0); await copyBtn();
      T.clipFromRow = (await S()).clip;
      await selRows(st, 1, 1);
      T.oddDistance1Row = await bar();
      if (st === 'brick') T.shotOdd = await shot(`r7-brick-odd-${vp.width}`);
      await selRows(st, 2, 2);
      T.evenDistance1Row = await bar();
      const before = await S();
      const pb = await visible(page.getByRole('toolbar', { name: 'Selection' }).getByRole('button', { name: 'Paste' }));
      if (pb && !(await pb.isDisabled())) { await pb.click(); await wait(200); T.pasteEvenChanged = changed(before, await S()).length; }
      await selRows(st, 0, 1);
      T.twoRowSelection = await bar();
      await page.keyboard.press('Escape'); await wait(150);
    }
    // Mirror hint matrix (c): designs of the shapes that matter.
    const hintOn = () => page.evaluate(() => [...document.querySelectorAll('p[role=status]')].some((p) => p.textContent.includes('Mirrored beads sit half a bead off')));
    const cases = [
      ['peyote', 6, 4, 'h', true], ['peyote', 7, 4, 'h', false], ['peyote', 7, 4, 'v', true], ['peyote', 6, 3, 'v', true],
      ['brick', 5, 4, 'v', true], ['brick', 5, 3, 'v', false], ['brick', 5, 2, 'h', true], ['brick', 5, 1, 'h', false], ['loom', 6, 4, 'h', false], ['loom', 6, 4, 'v', false],
    ];
    R.mirror = [];
    for (const [st, c, r, axis, expect] of cases) {
      const id = await mk({ name: `E2E r7 mirror ${st} ${c}x${r}`, stitch: st, bead: st === 'loom' ? 'round-11' : 'cyl-11', cols: c, rows: r, grid: '.'.repeat(c * r), palette: PAL3 });
      await open(id, vp);
      const off = await hintOn();
      await setOption(axis === 'h' ? 'Mirror left and right' : 'Mirror top and bottom', true);
      const on = await hintOn();
      const row = { case: `${st} ${c}x${r} ${axis}`, expect, hintBefore: off, hintOn: on, pass: on === expect && !off };
      if (st === 'peyote' && c === 6 && axis === 'h') {
        // Mapping: pencil at column 0, row 0 also paints column 5, row 0 (c ↔ 5 − c, same grid row).
        const a = await S();
        await setColor(0); await setTool('Pencil'); await clickCell(st, 0, 0);
        row.mirrorPainted = changed(a, await S());
        // Position, and with a selection the hint must not cover the selection bar.
        await selRows(st, 1, 1);
        row.rects = await page.evaluate(() => {
          const h = [...document.querySelectorAll('p[role=status]')].find((p) => p.textContent.includes('Mirrored beads'));
          const tb = document.querySelector('[role=toolbar][aria-label="Selection"]');
          const fr = document.querySelector('[role=region][tabindex="0"]').getBoundingClientRect();
          const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom) }; };
          const H = r(h), B = r(tb);
          const overlap = H && B ? !(H.x + H.w <= B.x || B.x + B.w <= H.x || H.bottom <= B.y || B.bottom <= H.y) : null;
          return { hint: H, bar: B, frameBottom: Math.round(fr.bottom), overlap, vw: innerWidth };
        });
        row.shot = await shot(`r7-mirror-hint-selection-${vp.width}`);
        await page.keyboard.press('Escape');
      }
      R.mirror.push(row);
    }
  });

  // ── Row 8, (g): keyboard cursor ────────────────────────────────────────────────────────────────────
  if (PARTS.includes('keys')) await step('keys', async () => {
    const R = (res.keys = {});
    const vp = { width: 1280, height: 800 };
    const announce = () => page.evaluate(() => [...document.querySelectorAll('[aria-live=polite]')].map((e) => e.textContent.trim()).find((t) => /^Row \d+, column \d+/.test(t)) ?? null);
    const cursor = () => page.evaluate(() => {
      const el = document.querySelector('[data-grid-drawing]');
      const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
      for (let f = el[k]; f; f = f.return) { const p = f.memoizedProps; if (p && 'cursor' in p && 'onCursor' in p) return p.cursor; }
      return 'n/a';
    });
    for (const [st, c, r] of [['peyote', 6, 4], ['brick', 10, 4]]) {
      const id = await mk({ name: `E2E r8 ${st}`, stitch: st, cols: c, rows: r, grid: '.'.repeat(c * r), palette: PAL3 });
      await open(id, vp);
      await page.focus(FRAME);
      await page.keyboard.press('ArrowRight'); await wait(80);
      const T = (R[st] = { first: await announce(), cursorFirst: await cursor() });
      const trail = [];
      for (let i = 0; i < c + 3; i++) { await page.keyboard.press('ArrowRight'); await wait(200); trail.push(`${await cursor()}:${(await announce())?.match(/column \d+/)?.[0]}`); }
      T.rightTrail = trail.join(',');
      T.atRightEdge = await announce();
      const down = [];
      for (let i = 0; i < r + 3; i++) { await page.keyboard.press('ArrowDown'); await wait(200); down.push(`${await cursor()}:${(await announce())?.match(/Row \d+/)?.[0]}`); }
      T.downTrail = down.join(',');
      T.atBottomRight = await announce();
      for (let i = 0; i < c + 3; i++) { await page.keyboard.press('ArrowLeft'); await wait(30); }
      for (let i = 0; i < r + 3; i++) { await page.keyboard.press('ArrowUp'); await wait(30); }
      T.atTopLeft = await announce();
      T.cursorTopLeft = await cursor();
    }
    R.shot = await shot('r8-keys-1280');
  });

  // ── Row 9, (a): word chart per stitch, fixture text, unsaved edit ──────────────────────────────────
  if (PARTS.includes('chart')) for (const vp of VIEWPORTS) await step('chart' + vp.width, async () => {
    const R = (res['chart' + vp.width] = {});
    const ids = {
      loom: await mk({ name: 'E2E r9 loom', stitch: 'loom', bead: 'round-11', cols: 4, rows: 3, grid: '011220011220', palette: PAL3 }),
      peyote6x4: await seed6x4(),
      peyote7x4: await mk({ name: 'E2E r9 peyote 7x4', stitch: 'peyote', cols: 7, rows: 4, grid: Array.from({ length: 28 }, (_, i) => String((i % 7) % 2)).join(''), palette: PAL3 }),
      brick5x3: await mk({ name: 'E2E r9 brick', stitch: 'brick', cols: 5, rows: 3, grid: Array.from({ length: 15 }, (_, i) => String(Math.floor(i / 5) % 2)).join(''), palette: PAL3 }),
      stringing: await mk({ name: 'E2E r9 strand', stitch: 'stringing', bead: 'round-11', cols: 1, rows: 6, grid: '001122', palette: PAL3, cord: 'wire' }),
    };
    for (const [k, id] of Object.entries(ids)) {
      await open(id, vp);
      const via = await openChart();
      const s = await chartState();
      R[k] = { via, corners: s.corners, pressed: s.pressed, hint: !!s.hint, firstLines: s.text.split('\n').slice(0, 7).join(' / ') };
      if (k === 'peyote6x4') {
        R[k].blEqualsFixture = s.text === expectedSeed('bl');
        await pickCorner('Top right');
        const tr = await chartState();
        R[k].trEqualsFixture = tr.text === expectedSeed('tr');
        if (!R[k].trEqualsFixture) R[k].trText = tr.text;
        if (!R[k].blEqualsFixture) R[k].blText = s.text;
        R[k].shot = await shot(`r9-chart-peyote6x4-${vp.width}`);
        await closeDialog();
        // Unsaved edit: paint cell 11 (the empty one, col 5 row 1) with colour 0, reopen at once.
        await setColor(0); await setTool('Pencil'); await clickCell('peyote', 5, 1);
        await openChart();
        const after = await chartState();
        R[k].afterEdit = { pressed: after.pressed, legendA: after.text.split('\n')[1], hasEmptyLine: after.text.includes('_ = empty cell'), trRow4: after.text.split('\n').find((l) => l.startsWith('Row 4')) };
      }
      await closeDialog();
    }
  });

  // ── Row 10, (h): Copy in Chromium, granted and refused ─────────────────────────────────────────────
  if (PARTS.includes('copy')) for (const vp of VIEWPORTS) await step('copy' + vp.width, async () => {
    const R = (res['copy' + vp.width] = {});
    const id = await seed6x4();
    const webkit = page.context().browser().browserType().name() === 'webkit';
    // WebKit: Playwright cannot grant or deny clipboard permissions (P1); writeText resolves; read back by pasting.
    for (const mode of webkit ? ['webkit'] : ['granted', 'refused']) {
      const c2 = await page.context().browser().newContext({ viewport: vp });
      try {
        await c2.addCookies(await ctx.cookies()); // stays inside this function
        if (mode === 'granted') await c2.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
        const p = await c2.newPage();
        watch(p);
        await open(id, vp, p);
        await openChart(p);
        const text = (await chartState(p)).text;
        await p.getByRole('dialog').getByRole('button', { name: 'Copy' }).click();
        await wait(700, p);
        const T = (R[mode] = {});
        T.toasts = await p.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map((t) => `${t.getAttribute('data-type')}: ${t.textContent.trim()}`));
        T.selectionEqualsText = await p.evaluate((t) => window.getSelection().toString() === t, text);
        T.selectionLen = await p.evaluate(() => window.getSelection().toString().length);
        if (mode === 'granted') T.clipboardEqualsText = await p.evaluate(async (t) => (await navigator.clipboard.readText()) === t, text);
        if (mode === 'webkit') {
          await p.keyboard.press('Escape'); await wait(300, p);
          await p.evaluate(() => { const ta = document.createElement('textarea'); ta.id = '__paste'; ta.style.cssText = 'position:fixed;top:0;left:0;width:200px;height:100px;z-index:99999'; document.body.append(ta); ta.focus(); });
          await p.keyboard.press('Meta+V'); await wait(400, p);
          T.pasteEqualsText = await p.evaluate((t) => document.getElementById('__paste').value === t, text);
          T.pasteLen = await p.evaluate(() => document.getElementById('__paste').value.length);
          T.textLen = text.length;
        }
        T.shot = await shot(`r10-copy-${mode}-${vp.width}`, p);
      } finally { await c2.close(); }
    }
  });

  // ── Row 11: dialog at 375 on wordPeyote, hit areas (touch context) ─────────────────────────────────
  if (PARTS.includes('dialog375')) await step('dialog375', async () => {
    const R = (res.dialog375 = {});
    const vp = { width: 375, height: 812 };
    const wide = await (async () => { await page.goto(BASE + '/designs'); return (await page.evaluate(async () => (await import('/e2e/designer-2a-seed.mjs')).seed(['wordPeyote']))).wordPeyote; })();
    const { t, p } = await touchCtx(vp);
    try {
      await open(wide, vp, p);
      R.via = await openChart(p);
      await wait(800, p);
      R.layout = await p.evaluate(() => {
        const d = document.querySelector('[role=dialog]').getBoundingClientRect();
        const pre = document.querySelector('[role=dialog] pre');
        return { docW: document.documentElement.scrollWidth, vw: innerWidth, dialogLeft: Math.round(d.left), dialogRight: Math.round(d.right), preClientW: pre.clientWidth, preScrollW: pre.scrollWidth, preScrolls: pre.scrollWidth > pre.clientWidth, preOverflowX: getComputedStyle(pre).overflowX };
      });
      // Hit areas: elementFromPoint on a 2 px grid over the element box ± 16 px.
      R.hits = await p.evaluate(() => {
        const dlg = document.querySelector('[role=dialog]');
        const targets = [...dlg.querySelectorAll('[role=radio]'), ...[...dlg.querySelectorAll('button')].filter((b) => /^(Copy|Close)$/.test(b.textContent.trim()))];
        return targets.map((el) => {
          const b = el.getBoundingClientRect();
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
          for (let x = b.left - 16; x <= b.right + 16; x += 2) for (let y = b.top - 16; y <= b.bottom + 16; y += 2) {
            const h = document.elementFromPoint(x, y);
            if (h && (h === el || el.contains(h))) { n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
          }
          return { name: (el.getAttribute('aria-label') || el.textContent).trim(), box: [Math.round(b.width), Math.round(b.height)], hit: n ? [x1 - x0 + 2, y1 - y0 + 2] : [0, 0], hitRect: n ? [x0, y0, x1, y1] : null };
        });
      });
      // A real touch tap (CDP) 2 px inside the far (bottom-right) corner of the measured hit area of "Top right".
      const cdp = await t.newCDPSession(p);
      const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(300, p); };
      const tr = R.hits.find((h) => h.name === 'Top right');
      if (tr?.hitRect) { await tap(tr.hitRect[2] - 2, tr.hitRect[3] - 2); R.tapTopRight = (await chartState(p)).pressed; }
      const copy = R.hits.find((h) => h.name === 'Copy');
      if (copy?.hitRect) { await tap(copy.hitRect[2] - 2, copy.hitRect[3] - 2); R.tapCopyToasts = await p.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map((x) => x.getAttribute('data-type'))); }
      R.shot = await shot('r11-dialog-375', p);
      const close = R.hits.find((h) => h.name === 'Close');
      if (close?.hitRect) { await tap(close.hitRect[2] - 2, close.hitRect[3] - 2); await wait(400, p); R.tapCloseClosed = !(await p.evaluate(() => !!document.querySelector('[role=dialog]'))); }
      await cdp.detach();
    } finally { await t.close(); }
  });

  // ── Row 12: dark mode ──────────────────────────────────────────────────────────────────────────────
  if (PARTS.includes('dark')) for (const vp of VIEWPORTS) await step('dark' + vp.width, async () => {
    const R = (res['dark' + vp.width] = {});
    await page.emulateMedia({ colorScheme: 'dark' });
    try {
      const pid = await seed6x4('E2E r12 peyote dark');
      const bid = await mk({ name: 'E2E r12 brick dark', stitch: 'brick', cols: 5, rows: 3, grid: Array.from({ length: 15 }, (_, i) => String(Math.floor(i / 5) % 2)).join(''), palette: PAL3 });
      await open(pid, vp);
      R.htmlDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
      R.shotPeyote = await shot(`r12-dark-peyote-${vp.width}`);
      await openChart();
      R.dialogColours = await page.evaluate(() => {
        const d = document.querySelector('[role=dialog]'), pre = d.querySelector('pre');
        const cs = (e) => { const s = getComputedStyle(e); return { bg: s.backgroundColor, fg: s.color }; };
        return { dialog: cs(d), pre: cs(pre) };
      });
      R.shotDialog = await shot(`r12-dark-dialog-${vp.width}`);
      await closeDialog();
      await open(bid, vp);
      R.shotBrick = await shot(`r12-dark-brick-${vp.width}`);
      await page.goto(BASE + '/designs'); await wait(800);
      R.cardBg = await page.evaluate(() => { const a = [...document.querySelectorAll('a[data-card-link]')].find((x) => x.textContent === 'E2E r12 peyote dark'); const c = a?.closest('[data-slot=card]') ?? a?.parentElement?.parentElement?.parentElement; return c ? getComputedStyle(c).backgroundColor : null; });
      R.shotList = await shot(`r12-dark-list-${vp.width}`);
    } finally { await page.emulateMedia({ colorScheme: 'light' }); }
  });

  // ── Row 13: remount; corner back to the default ────────────────────────────────────────────────────
  if (PARTS.includes('remount')) for (const vp of VIEWPORTS) await step('remount' + vp.width, async () => {
    const R = (res['remount' + vp.width] = {});
    const id = await seed6x4('E2E r13 peyote');
    const other = await mk({ name: 'E2E r13 other', stitch: 'loom', bead: 'round-11', cols: 4, rows: 3, grid: '011220011220', palette: PAL3 });
    await open(id, vp);
    await openChart(); await pickCorner('Top right'); R.picked = (await chartState()).pressed; await closeDialog();
    await openChart(); R.reopenSameMount = (await chartState()).pressed; await closeDialog();
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    await openChart(); R.afterReload = (await chartState()).pressed; await pickCorner('Top right'); await closeDialog();
    await page.goto(`${BASE}/designs/${other}`); await page.waitForSelector('[data-grid-drawing]'); await wait(600);
    await page.goBack(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    R.backUrlIsDesign = page.url().endsWith(id);
    await openChart(); R.afterOtherAndBack = (await chartState()).pressed; await closeDialog();
  });

  // ── Row 14 (part): loom and stringing open, paint, save, duplicate, resize; stored length unchanged ─
  if (PARTS.includes('reg')) for (const vp of VIEWPORTS) await step('reg' + vp.width, async () => {
    const R = (res['reg' + vp.width] = {});
    for (const st of ['loom', 'stringing']) {
      const id = st === 'loom'
        ? await mk({ name: 'E2E r14 loom', stitch: 'loom', bead: 'round-11', cols: 8, rows: 10, grid: '0'.repeat(80), palette: PAL3 })
        : await mk({ name: 'E2E r14 strand', stitch: 'stringing', bead: 'round-11', cols: 1, rows: 30, grid: '0'.repeat(30), palette: PAL3, cord: 'wire' });
      const T = (R[st] = {});
      const s0 = await stored(id);
      T.storedBefore = { stitch: s0.stitch, cols: s0.cols, rows: s0.rows, len: s0.beadworkLengthMm };
      await open(id, vp);
      const a = await S();
      await setColor(1); await setTool('Pencil');
      if (st === 'loom') await clickCell('loom', 2, 3);
      else { const b = await page.locator('[data-grid-drawing]').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await wait(150); }
      T.paintChanged = changed(a, await S()).length;
      await waitSaved();
      const s1 = await stored(id);
      T.saved = s1.revision !== s0.revision && s1.grid !== s0.grid;
      T.lenUnchanged = s1.beadworkLengthMm === s0.beadworkLengthMm;
      T.lenAfter = s1.beadworkLengthMm;
      await moreActions('Resize grid');
      await page.getByRole('dialog').getByRole('button', { name: 'Resize' }).click(); await wait(400);
      const r = await S();
      T.resizeBottomPlus1 = `${a.cols}x${a.rows} → ${r.cols}x${r.rows}`;
      await waitSaved();
      const before = page.url();
      await moreActions('Duplicate');
      await page.waitForURL((u) => u.toString() !== before, { timeout: 8000 }).catch(() => {});
      await wait(800);
      T.duplicatedTo = page.url() !== before;
      if (T.duplicatedTo) { const dup = await stored(page.url().split('/').pop().split('?')[0]); T.duplicate = { stitch: dup.stitch, cols: dup.cols, rows: dup.rows, len: dup.beadworkLengthMm }; }
      T.shot = await shot(`r14-${st}-${vp.width}`);
    }
  });

  // ── (i): Polish UI at 375 (user locale pl) ─────────────────────────────────────────────────────────
  if (PARTS.includes('polish')) await step('polish', async () => {
    const R = (res.polish = {});
    const vp = { width: 375, height: 812 };
    const id = await seed6x4('E2E pl peyote 6x4');
    const { t, p } = await touchCtx(vp);
    try {
      await open(id, vp, p);
      await p.getByRole('button', { name: 'Więcej opcji' }).click(); await wait(300, p);
      R.menuItem = await p.evaluate(() => [...document.querySelectorAll('[role=menuitem]')].map((e) => ({ t: e.textContent.trim(), over: e.scrollWidth > e.clientWidth })));
      R.menuShot = await shot('ri-pl-menu-375', p);
      await p.getByRole('menuitem', { name: 'Opis słowny' }).click();
      await p.getByRole('dialog').waitFor(); await wait(500, p);
      R.dialog = await p.evaluate(() => {
        const d = document.querySelector('[role=dialog]');
        const over = [...d.querySelectorAll('*')].filter((e) => e.tagName !== 'PRE' && !e.closest('pre') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'auto' && e.clientWidth > 0).map((e) => `${e.tagName.toLowerCase()} "${e.textContent.trim().slice(0, 40)}" ${e.scrollWidth}>${e.clientWidth}`);
        const truncated = [...d.querySelectorAll('span.truncate')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent);
        const r = d.getBoundingClientRect();
        return { title: d.querySelector('h2')?.textContent, corners: [...d.querySelectorAll('[role=radio]')].map((e) => e.textContent.trim()), buttons: [...d.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean), overflowing: over, truncated, dialogRight: Math.round(r.right), docW: document.documentElement.scrollWidth, firstLines: d.querySelector('pre').textContent.split('\n').slice(0, 8) };
      });
      R.shot = await shot('ri-pl-dialog-375', p);
    } finally { await t.close(); }
  });

  return out;
}
