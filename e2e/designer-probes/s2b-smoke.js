async (page) => {
  // Step 2b.11 smoke run (plan bead-designer-phase-2b §4 2b.11, §5 B1–B15, run log e2e/designer-2b.smoke.md).
  // Run with Playwright MCP `browser_run_code_unsafe` AFTER e2e/designer-login.js has signed a throwaway user up in
  // a context tagged LABEL (same call; see the 2b.11 run notes). Each part seeds its own designs through
  // e2e/designer-2a-seed.mjs inside the page (dev server: served from /e2e/).
  //
  // State is read from the page: the editor's reducer state is found through the React fiber of the drawing
  // element (read-only, the smoke run's eyes; nothing is changed through it). Saves are read from the network
  // (POST /designs/:id/save bodies). Returns only numbers, labels and ids. Screenshots go to EVIDENCE_DIR.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const LABEL = '<label>';
  const EVIDENCE_DIR = 'studio/e2e/evidence/<dir>'; // relative to the MCP's workspace root, git-ignored
  const PARTS = []; // tools, mask, rows, resize, symbols, keys, extras, list, dialogs, fullmask, touch, hits, polish, reg
  const VIEWPORTS = []; // e.g. [{ width: 1280, height: 800 }, { width: 375, height: 812 }]
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, EVIDENCE_DIR].some((v) => v.includes('<')) || !PARTS.length) throw new Error('s2b-smoke.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());

  const PAD = 24;
  const out = { errors: [], failedRequests: [], saves: [] };
  const watch = (p) => {
    p.on('console', (m) => { if (m.type() === 'error') out.errors.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 200)}`); });
    p.on('pageerror', (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 200)));
    p.on('response', (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
    p.on('request', (r) => {
      if (r.method() === 'POST' && /\/designs\/[^/]+\/save$/.test(new URL(r.url()).pathname)) {
        const body = r.postData() ?? '';
        const rec = { t: Date.now(), path: new URL(r.url()).pathname, bytes: Buffer.byteLength(body), status: null, keepalive: null, maskLen: null };
        try { const j = JSON.parse(body); rec.maskLen = j.mask ? j.mask.length : 0; rec.cols = j.cols; rec.rows = j.rows; } catch {}
        out.saves.push(rec);
        r.response().then((res) => { rec.status = res?.status() ?? 'none'; }).catch(() => { rec.status = 'failed'; });
      }
    });
  };
  watch(page);
  const res = {};
  out.res = res;
  const wait = (ms) => page.waitForTimeout(ms);

  // ── helpers ────────────────────────────────────────────────────────────────────────────────────────
  const seed = async (p, modes) => {
    if (!/^\/designs/.test(new URL(p.url()).pathname)) await p.goto(BASE + '/designs');
    return p.evaluate(async (m) => (await import('/e2e/designer-2a-seed.mjs')).seed(m), modes);
  };
  const open = async (p, id, vp) => {
    if (vp) await p.setViewportSize(vp);
    await p.goto(`${BASE}/designs/${id}`);
    if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
    await p.waitForSelector('[data-grid-drawing]');
    await p.waitForTimeout(800);
  };
  /** The editor's reducer state, read through the drawing element's React fiber (read-only). */
  const S = (p = page) => p.evaluate(() => {
    const el = document.querySelector('[data-grid-drawing]');
    if (!el) return null;
    const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
    const editorHook = (f) => { for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) { const s = h.memoizedState; if (s && s.doc && s.doc.grid && Array.isArray(s.undo)) return s; } return null; };
    // The DOM node's fiber can be the stale (alternate) copy: find the editor's component type, then take the fiber
    // of that type in the root's CURRENT tree.
    let type = null, top = null;
    for (let f = el[k]; f; f = f.return) { if (!type && editorHook(f)) type = f.type; top = f; }
    const stack = [top.stateNode.current];
    let found = null;
    while (stack.length && !found) { const f = stack.pop(); if (f.type === type && editorHook(f)) found = f; else { if (f.sibling) stack.push(f.sibling); if (f.child) stack.push(f.child); } }
    for (const f of [found]) {
      for (const s of [editorHook(f)]) {
        if (s) {
          return {
            cols: s.doc.grid.cols, rows: s.doc.grid.rows, cells: Array.from(s.doc.grid.cells),
            mask: s.doc.mask ? Array.from(s.doc.mask) : null, undo: s.undo.length, redo: s.redo.length, tool: s.tool,
            color: s.color, color2: s.color2, sel: s.selection, clip: !!s.clipboard, sym: s.symmetry, zoom: s.zoom,
            version: s.version, filled: s.shapeFilled, palette: s.doc.palette.map((x) => ({ label: x.label, symbol: x.symbol })),
          };
        }
      }
    }
    return null;
  });
  const changed = (a, b) => { const o = []; for (let i = 0; i < a.cells.length; i++) if (a.cells[i] !== b.cells[i]) o.push(i); return o; };
  const geom = (p = page) => p.evaluate((PAD) => {
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const f = document.querySelector('[role=region][tabindex="0"]');
    const fr = f.getBoundingClientRect();
    const m = document.querySelector('canvas[role=img]').getAttribute('aria-label').match(/(\d+)\D+(\d+)/);
    const cols = +m[1], rows = +m[2];
    return { d: { x: d.x, y: d.y, w: d.width, h: d.height }, f: { x: fr.x, y: fr.y, w: f.clientWidth, h: f.clientHeight }, cols, rows, cw: (d.width - 2 * PAD) / cols, ch: (d.height - 2 * PAD) / rows };
  }, PAD);
  /** Client point of a cell's centre; scrolls the frame first when the cell is outside it. */
  const cellXY = async (c, r, p = page) => {
    let g = await geom(p);
    let x = g.d.x + PAD + g.cw * (c + 0.5), y = g.d.y + PAD + g.ch * (r + 0.5);
    if (x < g.f.x + 4 || x > g.f.x + g.f.w - 4 || y < g.f.y + 4 || y > g.f.y + g.f.h - 4) {
      await p.evaluate(([dx, dy]) => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollLeft += dx; f.scrollTop += dy; }, [x - (g.f.x + g.f.w / 2), y - (g.f.y + g.f.h / 2)]);
      await p.waitForTimeout(150);
      g = await geom(p);
      x = g.d.x + PAD + g.cw * (c + 0.5); y = g.d.y + PAD + g.ch * (r + 0.5);
    }
    return [x, y];
  };
  const click = async (c, r, p = page) => { const [x, y] = await cellXY(c, r, p); await p.mouse.click(x, y); await p.waitForTimeout(120); };
  const drag = async (c0, r0, c1, r1, p = page, steps = 8) => {
    const a = await cellXY(c0, r0, p);
    const g = await geom(p);
    const b = [g.d.x + PAD + g.cw * (c1 + 0.5), g.d.y + PAD + g.ch * (r1 + 0.5)];
    await p.mouse.move(a[0], a[1]); await p.mouse.down();
    await p.mouse.move(b[0], b[1], { steps });
    await p.mouse.up();
    await p.waitForTimeout(150);
  };
  const zoomOutFully = async (p = page) => {
    await p.evaluate(() => document.querySelector('[role=region][tabindex="0"]').focus());
    for (let i = 0; i < 14; i++) await p.keyboard.press('-');
    await p.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = 0; f.scrollLeft = 0; f.blur(); });
    await p.waitForTimeout(400);
    const g = await geom(p);
    return g.d.y + PAD >= g.f.y - 0.5 && g.d.y + g.d.h - PAD <= g.f.y + g.f.h + 0.5 && g.d.x + PAD >= g.f.x - 0.5 && g.d.x + g.d.w - PAD <= g.f.x + g.f.w + 0.5;
  };
  const visible = async (loc) => { for (const l of await loc.all()) if (await l.isVisible()) return l; return null; };
  const setTool = async (name, p = page) => {
    const r = await visible(p.getByRole('radio', { name, exact: true }));
    if (r) { await r.click(); await p.waitForTimeout(120); return 'bar'; }
    await p.getByRole('button', { name: /^More tools/ }).click();
    await p.getByRole('menuitemradio', { name: new RegExp('^' + name + '(?! (rows|rectangle))') }).click();
    await p.waitForTimeout(150);
    return 'menu';
  };
  /** A rail toggle at lg, a menu checkbox below lg (the menu stays open; Escape closes it). */
  const setOption = async (name, on, p = page) => {
    const b = await visible(p.getByRole('button', { name, exact: true }));
    if (b) { if ((await b.getAttribute('aria-pressed')) !== String(on)) await b.click(); await p.waitForTimeout(100); return; }
    await p.getByRole('button', { name: /^More tools/ }).click();
    const item = p.getByRole('menuitemcheckbox', { name });
    if ((await item.getAttribute('aria-checked')) !== String(on)) await item.click();
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
  };
  const setColor = async (i, p = page) => {
    for (let k = 0; k < 70; k++) {
      const s = await S(p);
      if (s.color === i) return;
      await p.evaluate(() => document.activeElement?.blur());
      await p.keyboard.press(']');
    }
    throw new Error('setColor ' + i);
  };
  const btn = (name, p = page) => visible(p.getByRole('button', { name, exact: true }));
  const undoBtn = async (p = page) => { await (await btn('Undo', p)).click(); await p.waitForTimeout(150); };
  const redoBtn = async (p = page) => { await (await btn('Redo', p)).click(); await p.waitForTimeout(150); };
  /** Waits for the next save POST after `since` to answer, then a little more. */
  const waitSave = async (since, p = page, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const s = out.saves.filter((x) => x.t >= since);
      if (s.length && s.every((x) => x.status !== null)) { await p.waitForTimeout(300); return s.at(-1); }
      await p.waitForTimeout(150);
    }
    return null;
  };
  const moreActions = async (item, p = page) => {
    await p.getByRole('button', { name: 'More actions' }).click();
    await p.getByRole('menuitem', { name: item }).click();
    await p.waitForTimeout(250);
  };
  const resize = async (edge, change, n, p = page) => {
    await moreActions('Resize grid', p);
    const dlg = p.getByRole('dialog');
    await dlg.getByRole('radio', { name: edge }).click();
    await dlg.getByRole('radio', { name: change }).click();
    await dlg.locator('input[inputmode=numeric]').fill(String(n));
    await dlg.getByRole('button', { name: 'Resize' }).click();
    await p.waitForTimeout(300);
  };
  const selectRows = async (r0, r1, p = page) => {
    await setTool('Select', p);
    if (r0 === r1) await click(5, r0, p); else await drag(5, r0, 5, r1, p);
    await p.waitForTimeout(150);
  };
  const selBar = (p = page) => p.getByRole('toolbar', { name: 'Selection' });
  const shot = async (name, p = page) => { await p.screenshot({ path: `${EVIDENCE_DIR}/${name}.png` }); return `${name}.png`; };
  const rowOf = (s, r) => s.cells.slice(r * s.cols, (r + 1) * s.cols);
  const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const idx = (s, c, r) => r * s.cols + c;
  const step = async (name, fn) => { out.step = name; try { return await fn(); } catch (e) { res[name + '_ERROR'] = String(e).slice(0, 300); return null; } };

  // ── Row 1, 2, 3: tools, fill wall, mirror ─────────────────────────────────────────────────────────
  if (PARTS.includes('tools')) for (const vp of VIEWPORTS) await step('tools' + vp.width, async () => {
    const R = (res['tools' + vp.width] = {});
    const { small } = await seed(page, ['small']);
    await open(page, small, vp);
    R.allVisible = await zoomOutFully();
    let a = await S(), b;
    // fill: column 4 is colour 0 (columns alternate 0/1); fill with 1 → the whole column, 40 cells.
    await setColor(1); await setTool('Fill'); await click(4, 10);
    b = await S(); let ch = changed(a, b);
    R.fill = { changed: ch.length, onlyCol4: ch.every((i) => i % 20 === 4), allOne: ch.every((i) => b.cells[i] === 1), undoStep: b.undo - a.undo };
    // line row 0, cols 0–5, colour 0
    a = b; await setColor(0); await setTool('Line'); await drag(0, 0, 5, 0);
    b = await S(); ch = changed(a, b);
    const lineSet = [0, 1, 2, 3, 4, 5];
    R.line = { changed: ch.length, inSet: ch.every((i) => lineSet.includes(i)), set: lineSet.every((i) => b.cells[i] === 0), undoStep: b.undo - a.undo };
    // rect outline (2,2)–(6,5), colour 1
    const box = (c0, r0, c1, r1, edge) => { const o = []; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!edge || r === r0 || r === r1 || c === c0 || c === c1) o.push(r * 20 + c); return o; };
    a = b; await setColor(1); await setTool('Rectangle'); await setOption('Filled shapes', false); await drag(2, 2, 6, 5);
    b = await S(); ch = changed(a, b);
    const per = box(2, 2, 6, 5, true), inner = box(3, 3, 5, 4, false);
    R.rectOutline = { changed: ch.length, inSet: ch.every((i) => per.includes(i)), set: per.every((i) => b.cells[i] === 1), innerUntouched: inner.every((i) => b.cells[i] === a.cells[i]), undoStep: b.undo - a.undo };
    // rect filled (8,2)–(12,5), colour 0
    a = b; await setColor(0); await setOption('Filled shapes', true); await drag(8, 2, 12, 5);
    b = await S(); ch = changed(a, b);
    const fb = box(8, 2, 12, 5, false);
    R.rectFilled = { changed: ch.length, inSet: ch.every((i) => fb.includes(i)), set: fb.every((i) => b.cells[i] === 0), undoStep: b.undo - a.undo };
    await setOption('Filled shapes', false);
    // ellipse in (2,10)–(8,16), outline, colour 1
    a = await S(); await setColor(1); await setTool('Ellipse'); await drag(2, 10, 8, 16);
    b = await S(); ch = changed(a, b);
    const eb = box(2, 10, 8, 16, false);
    R.ellipse = { changed: ch.length, inBox: ch.every((i) => eb.includes(i)), extremes: [[5, 10], [5, 16], [2, 13], [8, 13]].every(([c, r]) => b.cells[r * 20 + c] === 1), cornersUntouched: [[2, 10], [8, 10], [2, 16], [8, 16]].every(([c, r]) => b.cells[r * 20 + c] === a.cells[r * 20 + c]), undoStep: b.undo - a.undo };
    // gradient rows 20–30, colour 0 → default second colour (0+1)%2 = 1
    a = b; await setColor(0); await setTool('Gradient'); await drag(3, 20, 3, 30);
    b = await S(); ch = changed(a, b);
    const rows = (s) => Array.from({ length: 11 }, (_, k) => rowOf(s, 20 + k));
    R.gradient = {
      changed: ch.length, first: rowOf(b, 20).every((v) => v === 0), last: rowOf(b, 30).every((v) => v === 1),
      onlyAB: rows(b).flat().every((v) => v === 0 || v === 1), outside: eq(rowOf(a, 19), rowOf(b, 19)) && eq(rowOf(a, 31), rowOf(b, 31)),
      inRows: ch.every((i) => i >= 400 && i < 620), share: rows(b).map((r) => r.filter((v) => v === 1).length), undoStep: b.undo - a.undo,
    };
    const g1 = b.cells.slice(400, 620);
    await undoBtn(); await drag(3, 20, 3, 30);
    R.gradient.sameTwice = eq(g1, (await S()).cells.slice(400, 620));
    await shot(`r1-tools-${vp.width}`);
    // eyedropper: last painting tool = pencil; pick colour 1 at column 1
    await setTool('Pencil'); await setColor(0); a = await S();
    await setTool('Eyedropper'); await click(1, 35);
    b = await S();
    R.eyedropper = { color: b.color, toolAfter: b.tool, cellsUnchanged: changed(a, b).length === 0, undoStep: b.undo - a.undo };
    // eyedropper on an empty cell: erase one, then pick it
    await setTool('Eraser'); await click(0, 39); await setTool('Pencil'); await setColor(1); a = await S();
    await setTool('Eyedropper'); await click(0, 39); b = await S();
    R.eyedropperEmpty = { colorBefore: a.color, colorAfter: b.color, tool: b.tool };

    // Row 2: lock row 20 on a fresh design, then fill column 10 from row 5.
    const s2 = (await seed(page, ['small'])).small;
    await open(page, s2, vp); await zoomOutFully();
    await setTool('Lock beads'); await drag(0, 20, 19, 20, page, 20);
    a = await S();
    const locked = a.mask ? a.mask.reduce((n, v, i) => n + (v ? 1 : 0), 0) : 0;
    await setColor(1); await setTool('Fill'); await click(10, 5);
    b = await S(); ch = changed(a, b);
    R.row2 = { locked, lockedRow20: a.mask && a.mask.slice(400, 420).every(Boolean), changed: ch.length, rowsChanged: [...new Set(ch.map((i) => Math.floor(i / 20)))].sort((x, y) => x - y).join(','), col10Only: ch.every((i) => i % 20 === 10), lockedCell: b.cells[410] === a.cells[410], below: ch.every((i) => i < 400) };
    await shot(`r2-wall-${vp.width}`);

    // Row 3: mirror on a fresh design painted all colour 0 first.
    const s3 = (await seed(page, ['small'])).small;
    await open(page, s3, vp); await zoomOutFully();
    await setColor(0); await setTool('Rectangle'); await setOption('Filled shapes', true); await drag(0, 0, 19, 39, page, 12); await setOption('Filled shapes', false);
    a = await S(); R.row3AllZero = a.cells.every((v) => v === 0);
    await setOption('Mirror left and right', true); await setOption('Mirror top and bottom', true);
    const mir = (list) => [...new Set(list.flatMap(([c, r]) => [[c, r], [19 - c, r], [c, 39 - r], [19 - c, 39 - r]]).map(([c, r]) => r * 20 + c))];
    const check = (a, b, set, colour) => { const ch = changed(a, b); return { changed: ch.length, expected: set.length, inSet: ch.every((i) => set.includes(i)), all: set.every((i) => b.cells[i] === colour), undoStep: b.undo - a.undo }; };
    await setColor(1); await setTool('Pencil'); await drag(0, 1, 3, 1);
    b = await S(); R.mirrorPencil = check(a, b, mir([[0, 1], [1, 1], [2, 1], [3, 1]]), 1);
    a = b; await setTool('Line'); await drag(0, 3, 4, 3);
    b = await S(); R.mirrorLine = check(a, b, mir([0, 1, 2, 3, 4].map((c) => [c, 3])), 1);
    a = b; await setTool('Rectangle'); await drag(1, 5, 4, 8);
    const rp = []; for (let r = 5; r <= 8; r++) for (let c = 1; c <= 4; c++) if (r === 5 || r === 8 || c === 1 || c === 4) rp.push([c, r]);
    b = await S(); R.mirrorRect = check(a, b, mir(rp), 1);
    await shot(`r3-mirror-${vp.width}`);
    a = b; await setTool('Fill'); await click(2, 6);
    b = await S(); ch = changed(a, b);
    R.mirrorFill = { changed: ch.length, cells: ch.map((i) => `${i % 20},${Math.floor(i / 20)}`).join(' '), undoStep: b.undo - a.undo };
    await setOption('Mirror left and right', false); await setOption('Mirror top and bottom', false);
    await waitSave(Date.now() - 3000);
  });

  // ── more helpers ───────────────────────────────────────────────────────────────────────────────────
  const isWide = async (p = page) => (await p.viewportSize()).width >= 1024;
  const setView = async (v, p = page) => { // 'Colour view' | 'Symbol view'
    const r = await visible(p.getByRole('radio', { name: v, exact: true }));
    if (r) await r.click(); else { await p.getByRole('button', { name: 'More actions' }).click(); await p.getByRole('menuitemradio', { name: v }).click(); }
    await p.waitForTimeout(300);
  };
  const openPanel = async (tab, p = page) => { // 'Palette' | 'Materials'
    if (await isWide(p)) { await p.getByRole('tab', { name: tab }).click(); await p.waitForTimeout(200); return p.locator('aside'); }
    await (await visible(p.getByRole('button', { name: tab === 'Palette' ? /^Palette/ : 'Materials' }))).click();
    await p.waitForTimeout(400);
    return p.getByRole('dialog');
  };
  const closeSheet = async (p = page) => { if (!(await isWide(p))) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); } };
  const addCustom = async (label, p = page) => {
    const panel = await openPanel('Palette', p);
    await panel.getByRole('button', { name: 'Custom colour' }).click();
    const dlg = p.getByRole('dialog', { name: 'Custom colour' });
    await dlg.getByLabel('Name').fill(label);
    await dlg.getByRole('button', { name: 'Add colour' }).click();
    await p.waitForTimeout(300);
    await closeSheet(p);
  };
  /** Distinct colours in the middle 60 % of a cell on the visible canvas (hatching adds lines; a plain bead has ~1–3). */
  const cellInk = (c, r, p = page) => p.evaluate(([c, r, PAD]) => {
    const cv = document.querySelector('canvas[role=img]'), d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const m = cv.getAttribute('aria-label').match(/(\d+)\D+(\d+)/), cols = +m[1], rows = +m[2];
    const cw = (d.width - 2 * PAD) / cols, chh = (d.height - 2 * PAD) / rows, cr = cv.getBoundingClientRect(), k = cv.width / cr.width;
    const x0 = Math.round((d.x + PAD + cw * (c + 0.2) - cr.x) * k), y0 = Math.round((d.y + PAD + chh * (r + 0.2) - cr.y) * k);
    const w = Math.max(1, Math.round(cw * 0.6 * k)), h = Math.max(1, Math.round(chh * 0.6 * k));
    const px = cv.getContext('2d').getImageData(x0, y0, w, h).data, set = new Map();
    for (let i = 0; i < px.length; i += 4) { const key = (px[i] >> 4) + ',' + (px[i + 1] >> 4) + ',' + (px[i + 2] >> 4); set.set(key, (set.get(key) ?? 0) + 1); }
    const n = w * h, main = Math.max(...set.values());
    return { colours: set.size, offMain: +(1 - main / n).toFixed(2), cssPx: +chh.toFixed(1) };
  }, [c, r, PAD]);
  const zoomTo = async (z, p = page) => { // press + until state.zoom >= z
    await p.evaluate(() => document.querySelector('[role=region][tabindex="0"]').focus());
    for (let i = 0; i < 20 && (await S(p)).zoom < z; i++) await p.keyboard.press('+');
    await p.evaluate(() => document.activeElement?.blur());
    await p.waitForTimeout(300);
  };

  // ── Row 4: mask ────────────────────────────────────────────────────────────────────────────────────
  if (PARTS.includes('mask')) for (const vp of VIEWPORTS) await step('mask' + vp.width, async () => {
    const R = (res['mask' + vp.width] = {});
    const { small } = await seed(page, ['small']);
    await open(page, small, vp); await zoomOutFully();
    await setColor(1); await setTool('Line'); await drag(0, 0, 19, 0);
    await setColor(0); await drag(0, 1, 19, 1);
    let a = await S();
    await setTool('Lock beads');
    for (const r of [10, 11, 12]) await drag(0, r, 19, r, page, 20);
    let b = await S();
    const lockedIdx = b.mask.flatMap((v, i) => (v ? [i] : []));
    R.lock = { locked: lockedIdx.length, rows: [...new Set(lockedIdx.map((i) => Math.floor(i / 20)))].join(','), undoSteps: b.undo - a.undo, versionUp: b.version > a.version };
    const L = lockedIdx.map((i) => b.cells[i]);
    const lockedSame = (s) => lockedIdx.every((i, k) => s.cells[i] === L[k]) && s.mask && lockedIdx.every((i) => s.mask[i]);
    a = b; await setColor(1); await setTool('Fill'); await click(4, 5);
    b = await S(); let ch = changed(a, b);
    R.fill = { changed: ch.length, rows: [...new Set(ch.map((i) => Math.floor(i / 20)))].join(','), lockedSame: lockedSame(b) };
    a = b; await selectRows(0, 2); await (await btn('Copy')).click(); await selectRows(9, 9); await (await btn('Paste')).click(); await wait(200);
    b = await S(); ch = changed(a, b);
    R.paste = { changed: ch.length, rows: [...new Set(ch.map((i) => Math.floor(i / 20)))].join(','), lockedSame: lockedSame(b), undoStep: b.undo - a.undo };
    a = b; await selectRows(0, 1); await (await btn('Repeat')).click();
    const inp = page.locator('[data-slot=popover-content] input[inputmode=numeric]');
    await inp.fill('6'); await inp.press('Enter'); await wait(300);
    b = await S(); ch = changed(a, b);
    R.repeat = { changed: ch.length, rows: [...new Set(ch.map((i) => Math.floor(i / 20)))].join(','), lockedSame: lockedSame(b), undoStep: b.undo - a.undo };
    await page.keyboard.press('Escape');
    await zoomTo(8); await page.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = 0; f.scrollLeft = 0; });
    await cellXY(5, 11); await wait(300);
    // Hatch: a locked colour-0 cell vs an unlocked colour-0 cell (both colour 0 at column 2: row 11 locked, row 14 not).
    R.inkColour = { locked: await cellInk(2, 11), free: await cellInk(2, 14), lockedVal: b.cells[11 * 20 + 2], freeVal: b.cells[14 * 20 + 2] };
    R.shotColour = await shot(`r4-mask-colour-${vp.width}`);
    await setView('Symbol view');
    R.inkSymbol = { locked: await cellInk(2, 11), free: await cellInk(2, 14) };
    R.shotSymbol = await shot(`r4-mask-symbol-${vp.width}`);
    await setView('Colour view');
    const sv = await waitSave(Date.now() - 5000, page, 10000);
    R.save = sv && { status: sv.status, maskLen: sv.maskLen };
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    R.afterReload = lockedSame(await S());
    await page.getByRole('link', { name: 'All designs' }).click(); await page.waitForURL(/\/designs$/); await wait(500);
    await page.locator(`a[href="/designs/${small}"]`).first().click(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    R.afterComingBack = lockedSame(await S());
  });

  // ── Row 5: select, copy, paste, repeat; clipboard cleared by a colour change ─────────────────────────
  if (PARTS.includes('rows')) for (const vp of VIEWPORTS) await step('rows' + vp.width, async () => {
    const R = (res['rows' + vp.width] = {});
    const { small } = await seed(page, ['small']);
    await open(page, small, vp); await zoomOutFully();
    await setColor(0); await setTool('Line'); await drag(0, 0, 19, 0);
    await setColor(1); await drag(0, 1, 19, 1);
    await selectRows(0, 2);
    let s = await S();
    R.select = { sel: s.sel, barText: (await selBar().textContent()).slice(0, 30) };
    await (await btn('Copy')).click(); await wait(150);
    let a = await S(); R.copied = a.clip;
    await selectRows(20, 20); await (await btn('Paste')).click(); await wait(200);
    let b = await S();
    R.paste20 = { rowsMatch: [0, 1, 2].every((k) => eq(rowOf(b, 20 + k), rowOf(a, k))), changedRows: [...new Set(changed(a, b).map((i) => Math.floor(i / 20)))].join(','), undoStep: b.undo - a.undo };
    a = b; await selectRows(38, 38); await (await btn('Paste')).click(); await wait(200);
    b = await S();
    R.pasteBottom = { rows: b.rows, rowsMatch: eq(rowOf(b, 38), rowOf(a, 0)) && eq(rowOf(b, 39), rowOf(a, 1)), changedRows: [...new Set(changed(a, b).map((i) => Math.floor(i / 20)))].join(','), undoStep: b.undo - a.undo };
    R.shotPaste = await shot(`r5-paste-${vp.width}`);
    a = b; await selectRows(0, 2); await (await btn('Repeat')).click();
    const inp = page.locator('[data-slot=popover-content] input[inputmode=numeric]');
    await inp.fill('50'); await inp.press('Enter'); await wait(300);
    b = await S();
    let ok = true; for (let r = 3; r < 40; r++) if (!eq(rowOf(b, r), rowOf(b, r % 3))) ok = false;
    R.repeat50 = { rows: b.rows, pattern: ok, changedRows: (() => { const rr = [...new Set(changed(a, b).map((i) => Math.floor(i / 20)))]; return rr.length ? `${Math.min(...rr)}–${Math.max(...rr)}` : ''; })(), undoStep: b.undo - a.undo };
    R.shotRepeat = await shot(`r5-repeat-${vp.width}`);
    // A colour change empties the clipboard: Paste disabled.
    await (await btn('Copy')).click(); await wait(150);
    R.beforeAdd = { clip: (await S()).clip, pasteEnabled: await (await btn('Paste')).isEnabled() };
    await addCustom('Z');
    s = await S();
    if (!s.sel) await selectRows(4, 4);
    R.afterAdd = { colours: (await S()).palette.length, clip: (await S()).clip, pasteEnabled: await (await btn('Paste')).isEnabled() };
    // copy again, undo the colour: emptied again
    await (await btn('Copy')).click(); await wait(150);
    const c1 = (await S()).clip;
    await undoBtn(); s = await S();
    if (!s.sel) await selectRows(4, 4);
    R.afterUndoAdd = { copiedBefore: c1, colours: (await S()).palette.length, clip: (await S()).clip, pasteEnabled: await (await btn('Paste')).isEnabled() };
    R.shotDisabled = await shot(`r5-paste-disabled-${vp.width}`);
    await page.keyboard.press('Escape');
  });

  // ── Rows 6 and 7: resize, the 6 places, card vs Materials, undo; remount ───────────────────────────────
  if (PARTS.includes('resize')) for (const vp of VIEWPORTS) await step('resize' + vp.width, async () => {
    const R = (res['resize' + vp.width] = {});
    const { small } = await seed(page, ['small']);
    const other = (await seed(page, ['small'])).small;
    await open(page, small, vp);
    const g0 = await geom(); const s0 = await S();
    await resize('Top', 'Add', 10);
    await resize('Right', 'Remove', 2);
    await wait(500);
    const s1 = await S(), g1 = await geom();
    let cellsOk = true;
    for (let r = 0; r < 50; r++) for (let c = 0; c < 18; c++) { const want = r < 10 ? -1 : s0.cells[(r - 10) * 20 + c]; if (s1.cells[r * 18 + c] !== want) cellsOk = false; }
    const summary = await page.evaluate(() => document.getElementById(document.querySelector('canvas[role=img]').getAttribute('aria-describedby'))?.textContent ?? '');
    const nums = (summary.match(/[\d\s ,.]+(?= bead| empty)/g) ?? []).map((x) => +x.replace(/[^\d]/g, ''));
    const subtitle = await page.evaluate(() => { const sp = [...document.querySelectorAll('button span')].find((e) => /·/.test(e.textContent)); return sp ? { text: sp.textContent, shown: getComputedStyle(sp).display !== 'none' } : null; });
    const panel = await openPanel('Materials');
    const mat = await panel.textContent();
    await closeSheet();
    R.places = {
      size: `${s1.cols}x${s1.rows}`, cellsKept: cellsOk, undoSteps: s1.undo - s0.undo,
      p1_layout: { cwSame: Math.abs(g1.cw - g0.cw) < 0.01, chSame: Math.abs(g1.ch - g0.ch) < 0.01, drawing: `${Math.round(g1.d.w)}x${Math.round(g1.d.h)} (was ${Math.round(g0.d.w)}x${Math.round(g0.d.h)})` },
      p2_stats: { summary: summary.slice(0, 80), sum: nums.reduce((x, y) => x + y, 0) },
      p3_materials: { dims: /18 × 50/.test(mat), finished: (mat.match(/Finished length≈ ?([\d.,]+) cm/) ?? [])[1] ?? mat.slice(0, 120) },
      p4_label: await page.locator('canvas[role=img]').getAttribute('aria-label'),
      p5_subtitle: subtitle,
    };
    R.shot = await shot(`r6-resized-${vp.width}`);
    await undoBtn(); await undoBtn();
    const s2 = await S();
    R.undo = { size: `${s2.cols}x${s2.rows}`, cellsRestored: eq(s2.cells, s0.cells), label: await page.locator('canvas[role=img]').getAttribute('aria-label') };
    await redoBtn(); await redoBtn();
    const s3 = await S();
    R.redo = { size: `${s3.cols}x${s3.rows}`, same: eq(s3.cells, s1.cells) };
    const sv = await waitSave(Date.now() - 4000, page, 10000);
    R.save = sv && { status: sv.status, size: `${sv.cols}x${sv.rows}` };
    // 6: the /designs card, and its length vs the Materials panel
    await page.getByRole('link', { name: 'All designs' }).click(); await page.waitForURL(/\/designs$/); await wait(600);
    const card = await page.evaluate((id) => { const a = document.querySelector(`a[href="/designs/${id}"]`); let el = a; for (let i = 0; i < 6 && el && !/cm/.test(el.textContent); i++) el = el.parentElement; return el?.textContent ?? null; }, small);
    R.card = { size: /18 × 50/.test(card ?? ''), length: (card?.match(/≈ ?([\d.,]+) cm/) ?? [])[1] ?? card };
    // Row 7: open again from the card; reload; another design and back
    const savesBefore = out.saves.length;
    await page.locator(`a[href="/designs/${small}"]`).first().click(); await page.waitForSelector('[data-grid-drawing]'); await wait(2500);
    const st = async () => page.evaluate(() => document.querySelector('[role=status]')?.getAttribute('title'));
    let s4 = await S();
    R.reopen = { size: `${s4.cols}x${s4.rows}`, same: eq(s4.cells, s1.cells), status: await st() };
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(2500);
    s4 = await S();
    R.reload = { size: `${s4.cols}x${s4.rows}`, same: eq(s4.cells, s1.cells), status: await st() };
    await page.goto(`${BASE}/designs/${other}`); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    await page.goBack(); await page.waitForSelector('[data-grid-drawing]'); await wait(2500);
    s4 = await S();
    R.back = { size: `${s4.cols}x${s4.rows}`, same: eq(s4.cells, s1.cells), status: await st(), label: await page.locator('canvas[role=img]').getAttribute('aria-label') };
    R.savesOnOpen = out.saves.length - savesBefore;
  });

  // ── Row 8: symbol view and the symbol picker ─────────────────────────────────────────────────────────
  if (PARTS.includes('symbols')) for (const vp of VIEWPORTS) await step('symbols' + vp.width, async () => {
    const R = (res['symbols' + vp.width] = {});
    const { big } = await seed(page, ['big']);
    await open(page, big, vp);
    // Cell (20,0) has colour 1 (#111, the darkest): ink = a white symbol on it.
    const s0 = await S(); R.cellValue = s0.cells[20];
    R.levels = [];
    for (const z of [0, 4, 6, 8, 12, 16, 64]) {
      if (z === 0) await zoomOutFully(); else await zoomTo(z);
      await cellXY(20, 0);
      await setView('Colour view'); const col = await cellInk(20, 0);
      await setView('Symbol view'); const sym = await cellInk(20, 0);
      R.levels.push({ zoom: (await S()).zoom, beadCssPx: col.cssPx, colourView: col.colours, symbolView: sym.colours, symbolShown: sym.colours > col.colours });
      if (z === 0 || z === 64) await shot(`r8-symbols-z${(await S()).zoom}-${vp.width}`);
    }
    // Symbol picker: colour C0 (symbol A); B is used by C1.
    const panel = await openPanel('Palette');
    await panel.getByRole('button', { name: 'Symbol for C0: A' }).click();
    const used = page.getByRole('radio', { name: 'B – used by C1' });
    R.picker = { usedLabelFound: await used.count(), usedDisabled: await used.getAttribute('aria-disabled') };
    await used.hover(); await wait(150);
    R.picker.hint = await page.locator('[data-slot=popover-content] p[aria-hidden]').textContent();
    const u0 = (await S()).undo;
    await used.click({ force: true }); await wait(150);
    let s = await S(); R.picker.afterUsedClick = { symbol: s.palette[0].symbol, undoStep: s.undo - u0 };
    if (!(await page.locator('[data-slot=popover-content]').count())) await panel.getByRole('button', { name: 'Symbol for C0: A' }).click();
    await page.getByRole('radio', { name: 'N', exact: true }).click(); await wait(200);
    s = await S(); R.picker.afterFree = { symbol: s.palette[0].symbol, undoStep: s.undo - u0 };
    R.picker.shot = await shot(`r8-picker-${vp.width}`);
    await closeSheet();
    const sv = await waitSave(Date.now() - 3000);
    R.picker.saved = sv?.status;
    // dpr 1, 2, 3 at the largest zoom, symbol view (session copied inside this call, never returned)
    if (vp.width < 1024) {
      R.dpr = [];
      for (const dpr of [1, 2, 3]) {
        const c2 = await page.context().browser().newContext({ viewport: vp, deviceScaleFactor: dpr });
        try {
          await c2.addCookies(await ctx.cookies()); // the LABEL context only, never the MCP's default page
          const p2 = await c2.newPage(); watch(p2);
          await open(p2, big);
          await zoomTo(64, p2); await setView('Symbol view', p2); await cellXY(20, 0, p2);
          const ink = await cellInk(20, 0, p2);
          await setView('Colour view', p2); const plain = await cellInk(20, 0, p2);
          await setView('Symbol view', p2);
          await p2.screenshot({ path: `${EVIDENCE_DIR}/r8-dpr${dpr}-${vp.width}.png` });
          R.dpr.push({ dpr, backing: await p2.evaluate(() => { const c = document.querySelector('canvas[role=img]'); return `${c.width}/${Math.round(c.getBoundingClientRect().width)}`; }), beadCssPx: ink.cssPx, symbolView: ink.colours, colourView: plain.colours });
        } finally { await c2.close(); }
      }
    }
  });

  // ── Rows 9, 10, 11: shortcuts, listener remount, keyboard cursor (1280 only) ─────────────────────────
  if (PARTS.includes('keys')) await step('keys', async () => {
    const R = (res.keys = {});
    const vp = { width: 1280, height: 800 };
    const { big, small } = await seed(page, ['big', 'small']);
    await open(page, big, vp);
    const body = () => page.evaluate(() => document.activeElement?.blur());
    await body();
    const map = { b: 'pencil', e: 'eraser', g: 'fill', i: 'eyedropper', l: 'line', r: 'rect', o: 'ellipse', m: 'mask', v: 'select', h: 'hand' };
    R.tools = {};
    for (const [k, want] of Object.entries(map)) { await page.keyboard.press(k); R.tools[k.toUpperCase()] = (await S()).tool === want ? 'ok' : (await S()).tool; }
    await page.keyboard.press('b');
    let s = await S(); const c0 = s.color;
    await page.keyboard.press(']'); const c1 = (await S()).color;
    await page.keyboard.press('['); const c2 = (await S()).color;
    R.colours = `${c0} → ] ${c1} → [ ${c2}`;
    const z0 = (await S()).zoom;
    await page.keyboard.press('+'); const z1 = (await S()).zoom;
    await page.keyboard.press('='); const z2 = (await S()).zoom;
    await page.keyboard.press('-'); const z3 = (await S()).zoom;
    R.zoom = `${z0} → + ${z1} → = ${z2} → - ${z3}`;
    for (const r of [5, 7, 9]) await drag(2, r, 30, r);
    const u = async () => { const x = await S(); return `${x.undo}/${x.redo}`; };
    R.undo = [await u()];
    await page.keyboard.press('Control+z'); R.undo.push('⌃Z ' + (await u()));
    await page.keyboard.press('Meta+z'); R.undo.push('⌘Z ' + (await u()));
    await page.keyboard.press('Control+Shift+z'); R.undo.push('⌃⇧Z ' + (await u()));
    await page.keyboard.press('Control+y'); R.undo.push('⌃Y ' + (await u()));
    await page.keyboard.press('Meta+z'); await page.keyboard.press('Meta+Shift+z'); R.undo.push('⌘Z ⌘⇧Z ' + (await u()));
    await page.keyboard.press('v'); await drag(5, 0, 5, 2); await body();
    await page.keyboard.press('Control+c'); s = await S(); R.copy = { clip: s.clip, sel: s.sel };
    await click(5, 50); await body(); const a = await S();
    await page.keyboard.press('Control+v'); const b = await S();
    R.paste = { undoStep: b.undo - a.undo, rowsMatch: [0, 1, 2].every((k) => eq(rowOf(b, 50 + k), rowOf(a, k))) };
    await page.keyboard.press('Escape'); R.esc = (await S()).sel;
    await page.keyboard.press('e');
    await page.keyboard.press('?'); await wait(300);
    R.help = await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).isVisible();
    await page.keyboard.press('b'); R.bInDialog = (await S()).tool;
    await page.keyboard.press('Escape'); await wait(300);
    await moreActions('Settings');
    const name = page.getByLabel('Name', { exact: true });
    await name.click(); await name.press('End'); await page.keyboard.type('b');
    R.typeB = { tool: (await S()).tool, fieldEndsWithB: (await name.inputValue()).endsWith('b') };
    await page.keyboard.press('Escape'); await wait(300);
    await page.getByRole('button', { name: 'More actions' }).click(); await page.keyboard.press('g'); R.gInMenu = (await S()).tool; await page.keyboard.press('Escape'); await wait(200);
    const sb = () => page.evaluate(() => document.querySelector('[data-slot=sidebar][data-state]')?.getAttribute('data-state'));
    const sb0 = await sb(); await page.keyboard.press('Control+b'); await wait(300); const sb1 = await sb(); await page.keyboard.press('Meta+b'); await wait(300); const sb2 = await sb();
    R.ctrlB = { sidebar: `${sb0} → ⌃B ${sb1} → ⌘B ${sb2}`, tool: (await S()).tool };
    await page.keyboard.press('Alt+g'); R.altG = (await S()).tool;
    await page.keyboard.press('Control+g').catch(() => {}); R.ctrlG = (await S()).tool;
    await shot('r9-keys-1280');

    // Row 11: cursor
    await open(page, big, vp);
    for (let i = 0; i < 5; i++) await page.keyboard.press(']');
    const live = () => page.evaluate(() => [...document.querySelectorAll('[aria-live=polite].sr-only')].map((e) => e.textContent).find((x) => /Row|Bead/.test(x)) ?? '');
    await page.evaluate(() => document.querySelector('[role=region][tabindex="0"]').focus());
    R.cursor = { texts: [] };
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown']) { await page.keyboard.press(k); R.cursor.texts.push(await live()); }
    const before = await S();
    await page.keyboard.press(' '); await wait(150);
    const after = await S(); const chg = changed(before, after);
    R.cursor.space = { undoStep: after.undo - before.undo, changed: chg.map((i) => `${i % 150},${Math.floor(i / 150)}`).join(' '), value: after.cells[chg[0]], color: after.color, text: await live(), tool: after.tool };
    const st0 = await page.evaluate(() => document.querySelector('[role=region][tabindex="0"]').scrollTop);
    await page.keyboard.press('PageDown'); await wait(300);
    R.cursor.pageDown = `${st0} → ${await page.evaluate(() => document.querySelector('[role=region][tabindex="0"]').scrollTop)}`;
    R.cursor.shot = await shot('r11-cursor-1280');
    await moreActions('Settings');
    const nm = page.getByLabel('Name', { exact: true });
    const u0 = (await S()).undo;
    await nm.click(); await page.keyboard.press(' ');
    R.cursor.spaceInField = { undoStep: (await S()).undo - u0, fieldHasSpace: (await nm.inputValue()).endsWith(' ') };
    await page.keyboard.press('Escape'); await wait(300);

    // Row 10: A → B through /designs, Back, Forward; then one ] and one ⌘Z
    await page.goto(`${BASE}/designs`); await wait(500);
    await page.locator(`a[href="/designs/${small}"]`).first().click(); await page.waitForSelector('[data-grid-drawing]'); await wait(600);
    await page.getByRole('link', { name: 'All designs' }).click(); await page.waitForURL(/\/designs$/); await wait(400);
    await page.locator(`a[href="/designs/${big}"]`).first().click(); await page.waitForSelector('[data-grid-drawing]'); await wait(600);
    await page.goBack(); await page.waitForURL(/\/designs$/); await wait(400);
    await page.goForward(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    R.remount = { url: new URL(page.url()).pathname.endsWith(big) };
    await body(); await page.keyboard.press('b');
    for (const r of [20, 22]) await drag(3, r, 40, r);
    s = await S(); const cA = s.color, uA = s.undo;
    await body(); await page.keyboard.press(']'); await page.keyboard.press('e'); await page.keyboard.press('Control+z');
    s = await S();
    R.remount = { ...R.remount, colour: `${cA} → ${s.color}`, undo: `${uA} → ${s.undo}`, tool: s.tool };
    // Back to A as well: a second remount, same check
    await page.goBack(); await page.goBack(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    R.remountA = { onA: new URL(page.url()).pathname.endsWith(small) };
    await body(); await page.keyboard.press('b'); await drag(2, 3, 15, 3); await drag(2, 5, 15, 5);
    s = await S(); const cB = s.color, uB = s.undo;
    await page.keyboard.press(']'); await page.keyboard.press('Control+z');
    s = await S(); R.remountA = { ...R.remountA, colour: `${cB} → ${s.color} (2 colours)`, undo: `${uB} → ${s.undo}` };
  });

  // ── Extra checks: gradient second colour ───────────────────────────────────────────────────────────
  if (PARTS.includes('extras')) for (const vp of VIEWPORTS) await step('extras' + vp.width, async () => {
    const R = (res['extras' + vp.width] = {});
    const { big, small } = await seed(page, ['big', 'small']);
    await open(page, big, vp);
    const c2label = async () => {
      if (await isWide()) return page.evaluate(() => [...document.querySelectorAll('[aria-label^="Second colour"]')].map((e) => e.getAttribute('aria-label')).join(' | '));
      await page.getByRole('button', { name: /^More tools/ }).click(); await wait(200);
      const tx = await page.locator('[data-slot=dropdown-menu-sub-trigger]').textContent();
      await page.keyboard.press('Escape'); await wait(150);
      return tx;
    };
    await setTool('Gradient');
    R.defaults = [];
    for (const c of [0, 5, 11]) { await setColor(c); R.defaults.push(`colour C${c} → ${await c2label()} (state color2 ${(await S()).color2})`); }
    // pick C10 as the second colour, then remove C3 (index shifts) and then C10 itself
    if (await isWide()) {
      await page.getByRole('button', { name: /^Second colour/ }).click(); await wait(200);
      await page.getByRole('radiogroup', { name: 'Second colour' }).getByRole('radio', { name: 'C10' }).click(); await wait(200);
    } else {
      await page.getByRole('button', { name: /^More tools/ }).click(); await page.locator('[data-slot=dropdown-menu-sub-trigger]').click(); await wait(200);
      await page.getByRole('menuitemradio', { name: 'C10' }).click(); await wait(200);
    }
    await setColor(0);
    R.picked = `${await c2label()} (state ${(await S()).color2})`;
    const removeColour = async (label) => {
      const panel = await openPanel('Palette');
      await panel.getByRole('button', { name: `Remove ${label}` }).click(); await wait(200);
      const conf = page.getByRole('alertdialog');
      if (await conf.count()) await conf.getByRole('button', { name: 'Remove colour' }).click();
      await wait(300); await closeSheet();
    };
    await removeColour('C3');
    R.afterRemoveC3 = `${await c2label()} (state ${(await S()).color2}, palette ${(await S()).palette.length})`;
    await removeColour('C10');
    R.afterRemoveC10 = `${await c2label()} (state ${(await S()).color2}, active C${(await S()).palette[(await S()).color]?.label})`;
    await undoBtn();
    R.afterUndo = `${await c2label()} (state ${(await S()).color2})`;
    R.shot = await shot(`x-color2-${vp.width}`);
    // one colour only: remove B from `small`
    await open(page, small, vp);
    await removeColour('B');
    const gr = await visible(page.getByRole('radio', { name: 'Gradient', exact: true }));
    if (gr) {
      R.oneColour = { disabled: await gr.isDisabled() };
      await gr.locator('xpath=..').hover(); await wait(700);
      R.oneColour.tooltip = await page.locator('[data-slot=tooltip-content]').allTextContents();
    } else {
      await page.getByRole('button', { name: /^More tools/ }).click(); await wait(200);
      const it = page.getByRole('menuitemradio', { name: /^Gradient/ });
      R.oneColour = { disabled: await it.getAttribute('aria-disabled'), itemText: await it.textContent(), subTrigger: await page.locator('[data-slot=dropdown-menu-sub-trigger]').getAttribute('aria-disabled') };
      await page.keyboard.press('Escape');
    }
    R.oneColour.shot = await shot(`x-one-colour-${vp.width}`);
  });

  // ── Row 15: collection filter on /designs ────────────────────────────────────────────────────────────
  if (PARTS.includes('list')) for (const vp of VIEWPORTS) await step('list' + vp.width, async () => {
    const R = (res['list' + vp.width] = {});
    await page.setViewportSize(vp);
    const { big, small } = await seed(page, ['big', 'small']);
    for (const [id, c] of [[big, 'Lato'], [small, 'Zima']]) {
      const r = await page.evaluate(async ([id, c]) => (await fetch(`/designs/${id}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ intent: 'settings', collection: c }) })).status, [id, c]);
      R['set_' + c] = r;
    }
    await page.goto(`${BASE}/designs`); await wait(600);
    const view = async () => page.evaluate(() => ({ q: location.search, cards: [...new Set([...document.querySelectorAll('a[href^="/designs/"]')].map((a) => a.getAttribute('href')).filter((h) => !/new$/.test(h)))].length, names: [...document.querySelectorAll('a[href^="/designs/"]')].map((a) => a.textContent.trim()).filter(Boolean).slice(0, 4).join(' | '), menu: document.querySelector('[aria-label="Collection"]')?.textContent.trim() }));
    const pick = async (name) => { await page.getByRole('combobox', { name: 'Collection' }).click(); await wait(200); R['options'] ??= await page.getByRole('option').allTextContents(); await page.getByRole('option', { name, exact: true }).click(); await wait(700); };
    R.all = await view();
    await pick('Lato'); R.lato = await view();
    await pick('Zima'); R.zima = await view();
    await page.goBack(); await wait(700); R.back = await view();
    await page.goForward(); await wait(700); R.forward = await view();
    await page.goto(`${BASE}/designs?collection=lato`); await wait(700); R.lowercase = await view();
    R.lowercase.empty = (await page.locator('main').textContent()).slice(0, 200);
    R.shot = await shot(`r15-list-lowercase-${vp.width}`);
    await pick('All collections'); R.allAgain = await view();
  });

  // ── Touch helpers (rows 12, 13): a touch context with the labelled context's cookies (never returned) ──
  const touchCtx = async (vp) => {
    const tc = await ctx.browser().newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await tc.addCookies(await ctx.cookies()); // stays inside this function
    const tp = await tc.newPage(); watch(tp);
    const cdp = await tc.newCDPSession(tp);
    const frame = () => tp.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const touch = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(({ id, x, y }) => ({ id, x, y, radiusX: 4, radiusY: 4, force: 1 })) }); await frame(); };
    const tap = async (x, y) => { await touch('touchStart', [{ id: 1, x, y }]); await touch('touchEnd', []); await tp.waitForTimeout(300); };
    return { tc, tp, touch, tap };
  };
  /** Hit box of one element: elementFromPoint on a 2 px grid, 40 px around it; a hit is the element or inside it. */
  const hitBox = (loc) => loc.evaluate((el) => {
    const owns = (top) => !!top && (el === top || el.contains(top) || top.closest('label')?.control === el);
    const r = el.getBoundingClientRect();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = Math.max(0, r.top - 40); y <= Math.min(innerHeight - 1, r.bottom + 40); y += 2)
      for (let x = Math.max(0, r.left - 40); x <= Math.min(innerWidth - 1, r.right + 40); x += 2)
        if (owns(document.elementFromPoint(x, y))) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { w: Math.round(x1 - x0 + 2), h: Math.round(y1 - y0 + 2), box: `${Math.round(r.width)}x${Math.round(r.height)}`, x0, y0, x1, y1, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('data-disabled') };
  });
  const cellAt = async (x, y, p) => { const g = await geom(p); return [Math.floor((x - g.d.x - PAD) / g.cw), Math.floor((y - g.d.y - PAD) / g.ch)]; };
  const frameScroll = (p) => p.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); return [Math.round(f.scrollLeft), Math.round(f.scrollTop)]; });

  // ── Row 12: touch gestures ─────────────────────────────────────────────────────────────────────────
  if (PARTS.includes('touch')) for (const vp of VIEWPORTS) await step('touch' + vp.width, async () => {
    const R = (res['touch' + vp.width] = {});
    const { big } = await seed(page, ['big']);
    const { tc, tp, touch } = await touchCtx(vp);
    try {
      await open(tp, big);
      R.coarse = await tp.evaluate(() => matchMedia('(pointer: coarse)').matches);
      const fr = (await geom(tp)).f, cx = fr.x + fr.w / 2, cy = fr.y + fr.h / 2;
      const s0 = await S(tp), c0 = await cellAt(cx, cy, tp);
      await touch('touchStart', [{ id: 1, x: cx - 30, y: cy }, { id: 2, x: cx + 30, y: cy }]);
      for (let k = 1; k <= 12; k++) await touch('touchMove', [{ id: 1, x: cx - 30 - 8 * k, y: cy }, { id: 2, x: cx + 30 + 8 * k, y: cy }]);
      await touch('touchEnd', []); await tp.waitForTimeout(400);
      const s1 = await S(tp), c1 = await cellAt(cx, cy, tp);
      R.pinchOut = { zoom: [s0.zoom, s1.zoom], cellUnderCentre: [c0, c1], vvScale: await tp.evaluate(() => visualViewport.scale), undo: [s0.undo, s1.undo], cellsChanged: changed(s0, s1).length };
      const sc0 = await frameScroll(tp);
      await touch('touchStart', [{ id: 1, x: cx - 40, y: cy + 60 }, { id: 2, x: cx + 40, y: cy + 60 }]);
      for (let k = 1; k <= 12; k++) await touch('touchMove', [{ id: 1, x: cx - 40, y: cy + 60 - 10 * k }, { id: 2, x: cx + 40, y: cy + 60 - 10 * k }]);
      await touch('touchEnd', []); await tp.waitForTimeout(400);
      const s2 = await S(tp);
      R.pan = { scroll: [sc0, await frameScroll(tp)], zoom: [s1.zoom, s2.zoom], cellsChanged: changed(s1, s2).length, vvScale: await tp.evaluate(() => visualViewport.scale) };
      const c2 = await cellAt(cx, cy, tp);
      await touch('touchStart', [{ id: 1, x: cx - 120, y: cy }, { id: 2, x: cx + 120, y: cy }]);
      for (let k = 1; k <= 12; k++) await touch('touchMove', [{ id: 1, x: cx - 120 + 8 * k, y: cy }, { id: 2, x: cx + 120 - 8 * k, y: cy }]);
      await touch('touchEnd', []); await tp.waitForTimeout(400);
      const s3 = await S(tp);
      R.pinchIn = { zoom: [s2.zoom, s3.zoom], cellUnderCentre: [c2, await cellAt(cx, cy, tp)], vvScale: await tp.evaluate(() => visualViewport.scale), cellsChanged: changed(s2, s3).length };
      await setColor(5, tp); await setTool('Pencil', tp);
      const a = await cellXY(30, 30, tp), b = await cellXY(36, 30, tp);
      const s4 = await S(tp), ps0 = await frameScroll(tp);
      await touch('touchStart', [{ id: 1, x: a[0], y: a[1] }]);
      for (let k = 1; k <= 8; k++) await touch('touchMove', [{ id: 1, x: a[0] + (b[0] - a[0]) * k / 8, y: a[1] }]);
      await touch('touchEnd', []); await tp.waitForTimeout(300);
      const s5 = await S(tp);
      R.paint = { changed: changed(s4, s5).length, undo: [s4.undo, s5.undo], frameScroll: [ps0, await frameScroll(tp)], pageScroll: await tp.evaluate(() => [scrollX, scrollY]) };
      for (const where of ['beads', 'margin']) {
        await tp.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollLeft = 0; f.scrollTop = 0; });
        await tp.waitForTimeout(200);
        const g = await geom(tp);
        const p1 = await cellXY(3, 10, tp), p1b = await cellXY(8, 10, tp);
        const p2 = where === 'beads' ? await cellXY(6, 20, tp) : [Math.max(g.f.x + 2, g.d.x + 8), Math.min(g.f.y + g.f.h - 10, g.d.y + PAD + g.ch * 20)];
        const top = await tp.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return (e?.tagName ?? 'none') + (e?.hasAttribute('data-grid-drawing') ? '[data-grid-drawing]' : ''); }, p2);
        const before = await S(tp);
        await touch('touchStart', [{ id: 1, x: p1[0], y: p1[1] }]);
        for (let k = 1; k <= 5; k++) await touch('touchMove', [{ id: 1, x: p1[0] + (p1b[0] - p1[0]) * k / 5, y: p1[1] }]);
        const mid = await S(tp);
        await touch('touchStart', [{ id: 1, x: p1b[0], y: p1[1] }, { id: 2, x: p2[0], y: p2[1] }]);
        for (let k = 1; k <= 5; k++) await touch('touchMove', [{ id: 1, x: p1b[0], y: p1[1] - 4 * k }, { id: 2, x: p2[0], y: p2[1] - 4 * k }]);
        await touch('touchEnd', []); await tp.waitForTimeout(300);
        const after = await S(tp);
        R['interrupt_' + where] = { secondFingerOn: top, paintedMidStroke: changed(before, mid).length, changedAfter: changed(before, after).length, undo: [before.undo, after.undo] };
      }
      await zoomTo(8, tp); await setTool('Hand', tp);
      const h0 = await S(tp), hs0 = await frameScroll(tp);
      await touch('touchStart', [{ id: 1, x: cx + 60, y: cy + 60 }]);
      for (let k = 1; k <= 10; k++) await touch('touchMove', [{ id: 1, x: cx + 60 - 10 * k, y: cy + 60 - 10 * k }]);
      await touch('touchEnd', []); await tp.waitForTimeout(300);
      const h1 = await S(tp);
      R.hand = { scroll: [hs0, await frameScroll(tp)], changed: changed(h0, h1).length, undo: [h0.undo, h1.undo] };
      R.shot = await shot(`r12-touch-${vp.width}`, tp);
    } finally { await tc.close(); }
  });

  // ── Row 13 / N6: hit areas of the bottom bar, the More tools menu and the selection bar ──────────────
  if (PARTS.includes('hits')) for (const vp of VIEWPORTS) await step('hits' + vp.width, async () => {
    const R = (res['hits' + vp.width] = { controls: [] });
    const { small } = await seed(page, ['small']);
    const { tc, tp, tap } = await touchCtx(vp);
    try {
      await open(tp, small);
      R.coarse = await tp.evaluate(() => matchMedia('(pointer: coarse)').matches);
      await openPanel('Palette', tp); // remove both colours, so Palette shows no active colour
      for (let k = 0; k < 4; k++) {
        const rm = await visible(tp.getByRole('button', { name: /^Remove / }));
        if (!rm) break;
        await rm.click(); await tp.waitForTimeout(250);
        const ok = await visible(tp.getByRole('button', { name: 'Remove colour' }));
        if (ok) { await ok.click(); await tp.waitForTimeout(300); }
      }
      await closeSheet(tp);
      R.paletteAfter = (await S(tp)).palette.length;
      const bar = tp.locator('div.border-t', { has: tp.getByRole('button', { name: /^More tools/ }) }).last();
      const rec = async (name, loc, effect) => {
        await loc.scrollIntoViewIfNeeded().catch(() => {}); await tp.waitForTimeout(100);
        const h = await hitBox(loc);
        const row = { name, w: h.w, h: h.h, box: h.box, disabled: h.disabled, pass: h.w >= 44 && h.h >= 44 };
        if (!Number.isFinite(h.x1)) { row.noHit = await loc.evaluate((el) => { const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return `${Math.round(r.x)},${Math.round(r.y)} top=${top?.tagName}.${(top?.className ?? '').toString().slice(0, 60)}`; }); R.controls.push(row); return; }
        if (effect) row.cornerTap = await effect([h.x1 - 2, h.y1 - 2]);
        R.controls.push(row);
      };
      const label = (l) => l.evaluate((e) => (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' '));
      const openLayer = () => tp.evaluate(() => (document.querySelector('[role=dialog]') ? 'dialog' : '') + (document.querySelector('[role=menu]') ? 'menu' : ''));
      const barPass = async (suffix) => { for (const l of await bar.locator('button, [role=radio]').all()) {
        if (!(await l.isVisible())) continue;
        await rec((await label(l)) + suffix, l, async ([x, y]) => {
          const s0 = await S(tp); await tap(x, y); const s1 = await S(tp), layer = await openLayer();
          for (let k = 0; k < 3 && (await openLayer()); k++) { await tp.keyboard.press('Escape'); await tp.waitForTimeout(250); }
          return { tool: s1.tool, zoom: s0.zoom === s1.zoom ? '=' : `${s0.zoom}→${s1.zoom}`, opened: layer || '–' };
        });
      } };
      await barPass(' (0 colours)');
      await addCustom('H1', tp); await addCustom('H2', tp);
      await barPass(' (2 colours)');
      await setTool('Pencil', tp); await drag(2, 2, 6, 2, tp);
      for (const name of ['Undo', 'Redo']) {
        const l = await btn(name, tp);
        await rec(name, l, async ([x, y]) => { const a = await S(tp); await tap(x, y); const b = await S(tp); return { undoRedo: `${a.undo}/${a.redo} → ${b.undo}/${b.redo}` }; });
      }
      const openMore = async () => { await tp.getByRole('button', { name: /^More tools/ }).click(); await tp.waitForTimeout(350); };
      const items = () => tp.locator('[role=menu]').first().locator('[role^=menuitem]');
      await openMore();
      const names = [];
      for (const l of await items().all()) if (await l.isVisible()) names.push(await label(l));
      await tp.keyboard.press('Escape'); await tp.waitForTimeout(200);
      R.menuItems = names;
      for (const [i, name] of names.entries()) {
        await openMore();
        const l = items().filter({ visible: true }).nth(i); // by position: several items share a first word
        await rec('More tools: ' + name, l, async ([x, y]) => {
          const s0 = await S(tp); await tap(x, y); const s1 = await S(tp);
          return { tool: s0.tool === s1.tool ? s1.tool : `${s0.tool}→${s1.tool}`, sym: JSON.stringify(s1.sym), zoom: s0.zoom === s1.zoom ? '=' : `${s0.zoom}→${s1.zoom}`, filled: s1.filled, menus: await tp.evaluate(() => document.querySelectorAll('[role=menu]').length) };
        });
        for (let k = 0; k < 3 && (await tp.evaluate(() => !!document.querySelector('[role=menu]'))); k++) { await tp.keyboard.press('Escape'); await tp.waitForTimeout(150); }
      }
      const s = await S(tp);
      if (s.sym?.h) await setOption('Mirror left and right', false, tp);
      if (s.sym?.v) await setOption('Mirror top and bottom', false, tp);
      await selectRows(3, 5, tp);
      const sb = selBar(tp);
      await sb.getByRole('button', { name: 'Copy' }).click(); await tp.waitForTimeout(200);
      R.selBar = await sb.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), scrollW: el.scrollWidth, clientW: el.clientWidth, pageScrollW: document.documentElement.scrollWidth, innerW: innerWidth }; });
      for (const l of await sb.locator('button').all()) if (await l.isVisible()) await rec('Selection: ' + (await label(l)), l, null);
      R.shot = await shot(`r13-hits-${vp.width}`, tp);
    } finally { await tc.close(); }
  });

  // ── Row 16 / N7: dialog widths ─────────────────────────────────────────────────────────────────────
  if (PARTS.includes('dialogs')) for (const vp of VIEWPORTS) await step('dialogs' + vp.width, async () => {
    const R = (res['dialogs' + vp.width] = {});
    const { big } = await seed(page, ['big']);
    await open(page, big, vp);
    const measure = async (name) => {
      await page.waitForTimeout(450);
      R[name] = await page.evaluate(() => {
        const d = [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter((e) => e.getBoundingClientRect().width > 0);
        const r = d.at(-1)?.getBoundingClientRect();
        return { found: d.length, left: r && Math.round(r.left * 10) / 10, right: r && Math.round(r.right * 10) / 10, scrollW: document.documentElement.scrollWidth, title: d.at(-1)?.querySelector('h2')?.textContent ?? null };
      });
      await shot(`r16-${name}-${vp.width}`);
    };
    const esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); } };
    let panel = await openPanel('Palette');
    await panel.getByRole('button', { name: 'Add bead' }).click(); await measure('addBead'); await esc(2);
    panel = await openPanel('Palette');
    await panel.getByRole('button', { name: 'Custom colour' }).click(); await measure('customColour'); await esc(2);
    for (const [name, item] of [['settings', 'Settings'], ['resize', 'Resize grid'], ['shortcuts', 'Keyboard shortcuts'], ['delete', 'Delete']]) { await moreActions(item); await measure(name); await esc(); }
    await zoomOutFully(); await setTool('Pencil'); await setColor(3);
    await page.context().setOffline(true);
    await drag(10, 10, 20, 10); await wait(2500);
    await (await visible(page.getByRole('link', { name: 'All designs' }))).click();
    await measure('leave');
    const stay = await visible(page.getByRole('button', { name: 'Stay' }));
    if (stay) await stay.click();
    await page.context().setOffline(false);
    await wait(3000);
    R.urlAfterStay = new URL(page.url()).pathname;
  });

  // ── Row 17 / N5: every cell locked, save size, leave within 1 s ────────────────────────────────────
  if (PARTS.includes('fullmask')) await step('fullmask', async () => {
    const R = (res.fullmask = {});
    const { big } = await seed(page, ['big']);
    await open(page, big, { width: 1280, height: 800 });
    R.fits = await zoomOutFully();
    await setTool('Lock beads');
    const g = await geom();
    const X = (c) => g.d.x + PAD + g.cw * (c + 0.5), Y = (r) => g.d.y + PAD + g.ch * (r + 0.5);
    const t0 = Date.now();
    await page.mouse.move(X(0), Y(0)); await page.mouse.down();
    for (let r = 0; r < 200; r++) {
      const [a, b] = r % 2 ? [149, 0] : [0, 149];
      await page.mouse.move(X(a), Y(r)); await page.mouse.move(X(b), Y(r));
      if (r < 199) await page.mouse.move(X(b), Y(r + 1));
    }
    await page.mouse.up();
    let s = await S();
    R.locked = s.mask ? s.mask.filter((v) => v).length : 0; R.undo = s.undo;
    const sv = await waitSave(t0, page, 12000);
    R.save = sv && { bytes: sv.bytes, status: sv.status, maskLen: sv.maskLen, n: out.saves.filter((x) => x.t >= t0).length };
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    s = await S(); R.afterReload = s.mask ? s.mask.filter((v) => v).length : 0;
    R.shot = await shot('r17-fullmask-1280');
    await zoomOutFully(); await setTool('Lock beads');
    const t1 = Date.now();
    await drag(0, 0, 149, 0, page, 20);
    R.afterUnlock = (await S()).mask.filter((v) => v).length;
    const sv1 = await waitSave(t1, page, 8000);
    R.unlockSave = sv1 && { bytes: sv1.bytes, status: sv1.status };
    const t2 = Date.now();
    await drag(0, 0, 149, 0, page, 20);
    R.afterRelock = (await S()).mask.filter((v) => v).length;
    await (await visible(page.getByRole('link', { name: 'All designs' }))).click();
    R.leaveClickMs = Date.now() - t2;
    await page.waitForURL(/\/designs\/?$/, { timeout: 10000 }).catch(() => {});
    await wait(1500);
    R.urlAfterLeave = new URL(page.url()).pathname;
    R.leaveSaves = out.saves.filter((x) => x.t >= t2).map((x) => ({ bytes: x.bytes, status: x.status, maskLen: x.maskLen }));
    await open(page, big);
    R.afterReturn = (await S()).mask?.filter((v) => v).length ?? 0;
  });

  // ── Row 22: Polish on every 2b screen and dialog (run with LOCALE 'pl') ────────────────────────────
  if (PARTS.includes('polish')) for (const vp of VIEWPORTS) await step('polish' + vp.width, async () => {
    const R = (res['polish' + vp.width] = { english: {} });
    const { big } = await seed(page, ['big']);
    await open(page, big, vp);
    const wide = await isWide();
    /** Visible texts and labels that equal an en string which differs from pl ({{x}} matches anything). */
    const scan = async (where) => {
      const r_ = await page.evaluate(async () => {
        const en = (await import('/app/locales/en/translation.ts')).default, pl = (await import('/app/locales/pl/translation.ts')).default;
        const pats = [];
        const walk = (a, b) => { for (const k of Object.keys(a)) { const v = a[k], w = b?.[k]; if (v && typeof v === 'object') walk(v, w); else if (typeof v === 'string' && v !== w && v.length >= 3 && /[a-z]{2}/i.test(v)) pats.push(v); } };
        walk(en, pl);
        const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const res_ = pats.map((v) => [v, new RegExp('^' + v.split(/\{\{\w+\}\}/).map(esc).join('.+?') + '$')]);
        const texts = new Set();
        const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) { const t = n.textContent.trim(), el = n.parentElement; if (t && el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') texts.add(t); }
        for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a)?.trim(); if (v) texts.add(v); }
        const found = new Set();
        for (const t of texts) for (const [v, re] of res_) if (re.test(t)) found.add(t.slice(0, 80));
        return { found: [...found], lang: document.documentElement.lang };
      });
      R.english[where] = r_.found; R.lang = r_.lang;
    };
    const esc = async (n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); } };
    const more = async (item) => { await page.getByRole('button', { name: 'Więcej opcji' }).click(); await page.waitForTimeout(300); if (item) { await page.getByRole('menuitem', { name: item }).click(); await page.waitForTimeout(400); } };
    const palette = async () => { if (wide) { await page.getByRole('tab', { name: 'Paleta' }).click(); await page.waitForTimeout(250); return page.locator('aside'); } await (await visible(page.getByRole('button', { name: /^Paleta/ }))).click(); await page.waitForTimeout(450); return page.getByRole('dialog'); };
    await scan('editor');
    await more(null); await scan('moreActionsMenu'); await esc();
    for (const item of ['Ustawienia', 'Zmień rozmiar siatki', 'Skróty klawiszowe', 'Usuń']) {
      if (item === 'Skróty klawiszowe') { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('?'); await page.waitForTimeout(400); } else await more(item); // the menu has no shortcuts item at lg
      await scan('dialog ' + item); if (item === 'Skróty klawiszowe') await shot(`r22-shortcuts-${vp.width}`); await esc(); }
    if (!wide) {
      await page.getByRole('button', { name: /^Więcej narzędzi/ }).click(); await page.waitForTimeout(350);
      await scan('moreToolsMenu');
      R.maskItem = await page.getByRole('menuitemradio', { name: /^Blokada koralików/ }).evaluate((el) => { const r = el.getBoundingClientRect(), m = el.closest('[role=menu]').getBoundingClientRect(); return { text: el.textContent.trim(), itemW: Math.round(r.width), itemH: Math.round(r.height), menuLeft: Math.round(m.left), menuRight: Math.round(m.right), menuW: Math.round(m.width), clipped: el.scrollWidth > el.clientWidth, innerW: innerWidth, pageScrollW: document.documentElement.scrollWidth }; });
      await shot(`r22-more-tools-${vp.width}`);
      await esc();
    } else {
      const tips = [];
      for (const l of await page.locator('[role=radiogroup] [role=radio]').all()) if (await l.isVisible()) { await l.hover(); await page.waitForTimeout(400); tips.push(await page.evaluate(() => document.querySelector('[role=tooltip]')?.textContent ?? '')); }
      R.railTips = tips;
      await page.mouse.move(5, 5);
    }
    let panel = await palette(); await scan('palette');
    await panel.getByRole('button', { name: 'Dodaj koralik' }).click(); await page.waitForTimeout(450); await scan('dialog add bead'); await esc(wide ? 1 : 2);
    panel = await palette();
    await panel.getByRole('button', { name: 'Własny kolor' }).click(); await page.waitForTimeout(450); await scan('dialog custom colour'); await esc(wide ? 1 : 2);
    panel = await palette();
    const symBtn = panel.getByRole('button', { name: /^Symbol koloru / }).first();
    if (await symBtn.count()) {
      await symBtn.click(); await page.waitForTimeout(450);
      R.symbolLabel = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).find((x) => /ma go już kolor/.test(x)) ?? null);
      await scan('symbolPicker'); await esc();
    } else R.symbolLabel = 'symbol button not found';
    await esc(wide ? 0 : 1);
    if (wide) { await page.getByRole('tab', { name: 'Materiały' }).click(); await page.waitForTimeout(300); } else { await (await visible(page.getByRole('button', { name: 'Materiały' }))).click(); await page.waitForTimeout(450); }
    await scan('materials'); await esc(wide ? 0 : 1);
    await zoomOutFully();
    const sel = await visible(page.getByRole('radio', { name: 'Zaznaczanie', exact: true }));
    if (sel) await sel.click(); else { await page.getByRole('button', { name: /^Więcej narzędzi/ }).click(); await page.getByRole('menuitemradio', { name: /^Zaznaczanie/ }).click(); await page.waitForTimeout(200); }
    await drag(5, 2, 5, 4);
    await scan('selectionBar');
    const rep = await visible(page.getByRole('toolbar', { name: 'Zaznaczenie' }).getByRole('button', { name: /^Powtórz/ }));
    if (rep) { await rep.click(); await page.waitForTimeout(350); await scan('repeatPopover'); await esc(); }
    await esc();
    await page.context().setOffline(true);
    await page.keyboard.press('b'); await drag(10, 10, 20, 10); await wait(2500);
    await scan('offlineStatus');
    await (await visible(page.getByRole('link', { name: 'Wszystkie projekty' }))).click(); await page.waitForTimeout(450);
    await scan('dialog leave');
    const stay = await visible(page.getByRole('button', { name: 'Zostań' })); if (stay) await stay.click();
    await page.context().setOffline(false); await wait(3000);
    await page.goto(BASE + '/designs'); await wait(600);
    await scan('designsList');
    R.shot = await shot(`r22-polish-${vp.width}`);
  });

  // ── Row 14: 2a regression, compact checks (2a rows 6, 9, 10, 11, 12, 13, 21, 28) ────────────────────
  if (PARTS.includes('reg')) for (const vp of VIEWPORTS) await step('reg' + vp.width, async () => {
    const R = (res['reg' + vp.width] = {});
    const { small } = await seed(page, ['small']);
    const { big } = await seed(page, ['big']);
    // 6: fast diagonal pencil drag (2 mouse moves), no gaps
    await open(page, small, vp); await zoomOutFully();
    await addCustom('R6'); await setColor(2); await setTool('Pencil'); // a colour the seed does not use, so painted cells are exactly the 2s
    const a = await S(), p0 = await cellXY(0, 0), g = await geom();
    await page.mouse.move(p0[0], p0[1]); await page.mouse.down();
    await page.mouse.move(g.d.x + PAD + g.cw * 19.5, g.d.y + PAD + g.ch * 19.5, { steps: 2 });
    await page.mouse.up(); await wait(200);
    const b = await S();
    const diag = []; for (let i = 0; i < 20; i++) diag.push(b.cells[i * 20 + i]);
    const painted = new Set(); b.cells.forEach((v, i) => { if (v === 2) painted.add(i); });
    const seen = new Set([0]), q = [0]; while (q.length) { const i = q.pop(), c = i % 20, r = Math.floor(i / 20); for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const j = (r + dr) * 20 + c + dc; if (c + dc >= 0 && c + dc < 20 && painted.has(j) && !seen.has(j)) { seen.add(j); q.push(j); } } }
    R.r6 = { painted: painted.size, start: painted.has(0), end: painted.has(19 * 20 + 19), connected: seen.size === painted.size && seen.has(19 * 20 + 19), undo: [a.undo, b.undo] };
    // 9: "Saved" within about 2 s; reload shows the same grid
    const sv = await waitSave(a ? Date.now() - 1000 : 0, page, 6000);
    await wait(300);
    R.r9 = { saveStatus: sv?.status, statusTitle: await page.evaluate(() => document.querySelector('[role=status][title]')?.title) };
    await page.reload(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    R.r9.sameAfterReload = eq((await S()).cells, b.cells);
    // 10: paint, then click a sidebar link within 1 s
    await zoomOutFully(); await setColor(0);
    let n0 = out.saves.length;
    await drag(0, 5, 10, 5); const s10 = await S();
    let nav = await visible(page.getByRole('link', { name: 'Catalog', exact: true }));
    R.r10via = nav ? 'sidebar Catalog' : 'All designs';
    if (!nav) nav = await visible(page.getByRole('link', { name: 'All designs' }));
    await nav.click();
    await page.waitForURL((u) => !/^\/designs\/[^/]+$/.test(u.pathname), { timeout: 10000 }).catch(() => {});
    await wait(900);
    const saves10 = out.saves.slice(n0).map((x) => x.status), url10 = new URL(page.url()).pathname;
    await open(page, small);
    R.r10 = { url: url10, saves: saves10, kept: eq((await S()).cells, s10.cells) };
    // 11: open from the /designs card, paint, browser Back within 1 s
    await page.goto(BASE + '/designs'); await wait(500);
    await page.locator(`a[href="/designs/${small}"]`).first().click(); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    await zoomOutFully(); await setColor(1); n0 = out.saves.length;
    await drag(0, 7, 10, 7); const s11 = await S();
    await page.goBack(); await wait(1500);
    const saves11 = out.saves.slice(n0).map((x) => x.status), url11 = new URL(page.url()).pathname;
    await open(page, small);
    R.r11 = { url: url11, saves: saves11, kept: eq((await S()).cells, s11.cells) };
    // 12: paint, reload within 1 s: the browser asks; after Leave the design is intact
    await zoomOutFully(); await setColor(0);
    const prompts = []; const onDialog = (d) => { prompts.push(d.type()); d.accept().catch(() => {}); }; page.on('dialog', onDialog);
    await drag(0, 9, 10, 9); const s12 = await S();
    await page.reload().catch(() => {}); await page.waitForSelector('[data-grid-drawing]'); await wait(800);
    page.off('dialog', onDialog);
    const r12 = await S();
    R.r12 = { prompts, intact: !!r12 && r12.cells.length === 800 && r12.cells.every((v) => v >= -1 && v <= 2), hasChange: !!r12 && eq(r12.cells, s12.cells) };
    // 13: A → /designs → B → Back → Back to A
    await wait(2500);
    n0 = out.saves.length;
    await page.goto(`${BASE}/designs/${small}`); await page.waitForSelector('[data-grid-drawing]'); await wait(700);
    const A = await S();
    await page.goto(BASE + '/designs'); await wait(500);
    await page.locator(`a[href="/designs/${big}"]`).first().click(); await page.waitForSelector('[data-grid-drawing]'); await wait(900);
    const B = await S();
    await page.goBack(); await wait(500); await page.goBack(); await page.waitForSelector('[data-grid-drawing]').catch(() => {}); await wait(900);
    const A2 = await S();
    R.r13 = { url: new URL(page.url()).pathname === `/designs/${small}`, a: `${A.cols}x${A.rows}`, b: `${B.cols}x${B.rows}`, back: A2 && `${A2.cols}x${A2.rows}`, backSameAsA: !!A2 && eq(A2.cells, A.cells), status: await page.evaluate(() => document.querySelector('[role=status][title]')?.title), savesOnOpen: out.saves.length - n0 };
    // 28: no vertical line next to the sidebar toggle
    R.r28 = await page.evaluate(() => {
      const t = document.querySelector('[data-sidebar=trigger]');
      if (!t) return 'no toggle';
      const near = [t.previousElementSibling, t.nextElementSibling].filter(Boolean);
      return { lineNextToToggle: near.some((s) => (s.getAttribute('data-slot') === 'separator' || s.getAttribute('role') === 'separator' || s.getAttribute('data-orientation') === 'vertical') && s.getBoundingClientRect().width > 0 && s.getBoundingClientRect().height > 0) };
    });
    // 21 (below lg): no h-scroll on the three design pages
    if (vp.width < 1024) {
      R.r21 = {};
      for (const [n, u] of [['list', '/designs'], ['new', '/designs/new'], ['editor', `/designs/${small}`]]) { await page.goto(BASE + u); await wait(800); R.r21[n] = await page.evaluate(() => `${document.documentElement.scrollWidth}/${innerWidth}`); }
    }
    R.shot = await shot(`r14-reg-${vp.width}`);
  });

  return out;
}
