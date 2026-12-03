async (page) => {
  // Row 25 (designer-2a.smoke.md): A30 sharp beads and exact hits, and R17 as far as emulation can go.
  // Runs in its OWN browser contexts (one per pixel ratio, Playwright `deviceScaleFactor`), with the cookies
  // of the signed-in `page` copied over. Production preview build. Uses English names (sets locale en).
  //
  // Per config (1280 × 800 at ratio 1, 2, 3; 375 × 812 at ratio 3), on a fresh 10 × 20 checkerboard design,
  // at min zoom, fit and max zoom:
  //  - backing store: canvas.width/height === round(CSS size × ratio) (1:1 device pixels, no resampling);
  //  - sharpness: device-pixel screenshot of a bead row; `soft` = share of pixels that are not one of the 8
  //    most common colours on the line (blur makes many in-between colours). A blurred control is measured
  //    once (ratio switched by CDP with no repaint) so the number means something;
  //  - spacing: bead and gap run widths along the row, in device px (even = max − min ≤ 1);
  //  - hits: pencil clicks 1 CSS px inside the top-left and bottom-right corner of the 4 corner cells and a
  //    middle cell; each must change exactly that cell (canvas pixel diff of every visible cell centre), then
  //    Undo. Near miss: 1 px outside the middle cell's top-left corner must hit its up-left neighbour.
  // R17 emulation: at ratio 1, CDP `Emulation.setDeviceMetricsOverride` to 853 × 533 at ratio 1.5 (what 150 %
  // browser zoom does to a 1280 × 800 window) WITHOUT reload; then backing size, dprChanges, sharpness, hits.
  // Real Cmd/Ctrl + zoom is not reachable from Playwright (browser UI shortcut; headless has no window).
  // ── SET ME ──
  // BASE: the origin of the production preview. EVID: absolute path of the screenshot folder, normally
  // <repo>/studio/e2e/evidence/<YYYY-MM-DD> (run_code has no __dirname; a relative path would resolve against
  // the Playwright MCP server's cwd).
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const EVID = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // TRUSTED_ORIGIN: an origin Better Auth trusts for this server (its BETTER_AUTH_URL, the user's dev origin).
  // Better Auth refuses /api/auth calls from any other Origin (probe S3: :518x gets 403 "Invalid origin").
  const TRUSTED_ORIGIN = 'http://localhost:<AUTH_PORT>';
  // LABEL: the `LABEL` you gave e2e/designer-login.js; its signed-in context is the only session source.
  const LABEL = '<label>';
  // ──
  if ([BASE, EVID, TRUSTED_ORIGIN, LABEL].some((v) => v.includes('<'))) throw new Error('r25-sharp-hits.js: set BASE, EVID, TRUSTED_ORIGIN and LABEL first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || !LOCAL.test(TRUSTED_ORIGIN)) throw new Error('BASE and TRUSTED_ORIGIN must be local origins');
  const PAD = 24, COLS = 10, ROWS = 20;
  const browser = page.context().browser();
  // Never take cookies from, or send requests through, the MCP's default page: it can hold the user's real session.
  const src = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (!src) throw new Error(`no context tagged ${LABEL}: run e2e/designer-login.js first`);
  const cookies = await src.cookies(); // stays inside this function; never return or print it
  await src.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale: 'en' } });

  const mkDesign = async (p) => {
    const r = await p.request.post(BASE + '/designs/new', { form: { intent: 'create', name: `E2E r25 ${Date.now().toString(36)}`, stitch: 'loom', bead: 'round-11', cols: String(COLS), rows: String(ROWS), wristCm: '16,5' }, maxRedirects: 0 });
    const id = r.headers()['location'].split('/').pop();
    const g = await (await p.request.get(`${BASE}/designs/${id}/save`)).json();
    const grid = Array.from({ length: COLS * ROWS }, (_, i) => String((Math.floor(i / COLS) + (i % COLS)) % 2)).join('');
    const s = await p.request.post(`${BASE}/designs/${id}/save`, { data: { cols: COLS, rows: ROWS, grid, mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }, { kind: 'custom', hex: '#f1c40f', label: 'Y', symbol: 'C' }], revision: g.revision } });
    if (s.status() !== 200) throw new Error('seed save ' + s.status());
    return id;
  };

  const frameSel = '[role=region][tabindex="0"]';
  const geo = (p) => p.evaluate(({ PAD, COLS, ROWS, frameSel }) => {
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const f = document.querySelector(frameSel); const fr = f.getBoundingClientRect();
    const cv = document.querySelector('canvas[role=img]'); const cr = cv.getBoundingClientRect();
    return { d: { x: d.x, y: d.y, w: d.width, h: d.height }, f: { x: fr.x, y: fr.y, w: f.clientWidth, h: f.clientHeight }, cw: (d.width - 2 * PAD) / COLS, ch: (d.height - 2 * PAD) / ROWS,
      dpr: devicePixelRatio, backing: [cv.width, cv.height], css: [cr.width, cr.height], backingOk: cv.width === Math.round(cr.width * devicePixelRatio) && cv.height === Math.round(cr.height * devicePixelRatio) };
  }, { PAD, COLS, ROWS, frameSel });
  const snap = (p, mode) => p.evaluate(({ mode, PAD, COLS, ROWS, frameSel }) => {
    const cv = document.querySelector('canvas[role=img]'); const cr = cv.getBoundingClientRect();
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const fr = document.querySelector(frameSel).getBoundingClientRect();
    const dpr = devicePixelRatio, cw = (d.width - 2 * PAD) / COLS, ch = (d.height - 2 * PAD) / ROWS;
    const img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const px = new Map();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const X = d.x + PAD + (c + 0.5) * cw, Y = d.y + PAD + (r + 0.5) * ch;
      if (X < fr.left || X > fr.right || Y < fr.top || Y > fr.bottom) continue;
      const x = Math.floor((X - cr.x) * dpr), y = Math.floor((Y - cr.y) * dpr);
      if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) continue;
      const o = (y * cv.width + x) * 4; px.set(`${r},${c}`, `${img[o]},${img[o + 1]},${img[o + 2]}`);
    }
    if (mode === 'before') { window.__r25 = px; return px.size; }
    return [...px].filter(([k, v]) => window.__r25.get(k) !== undefined && window.__r25.get(k) !== v).map(([k]) => k);
  }, { mode, PAD, COLS, ROWS, frameSel });
  const button = (p, label) => p.evaluate((label) => { const b = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label && b.offsetParent && !b.disabled); if (b) b.click(); return !!b; }, label);
  const zoomAll = async (p, label) => { let n = 0; while (n < 30 && (await button(p, label))) { n++; await p.waitForTimeout(150); } await p.waitForTimeout(400); return n; };
  const showCell = async (p, r, c) => {
    await p.evaluate(({ r, c, PAD, COLS, ROWS, frameSel }) => {
      const f = document.querySelector(frameSel), d = document.querySelector('[data-grid-drawing]');
      const cw = (d.offsetWidth - 2 * PAD) / COLS, ch = (d.offsetHeight - 2 * PAD) / ROWS;
      f.scrollLeft = d.offsetLeft + PAD + cw * (c + 0.5) - f.clientWidth / 2;
      f.scrollTop = d.offsetTop + PAD + ch * (r + 0.5) - f.clientHeight / 2;
    }, { r, c, PAD, COLS, ROWS, frameSel });
    await p.waitForTimeout(250);
  };
  // Click at a point, return the cells that changed, then Undo.
  const hit = async (p, x, y) => {
    await snap(p, 'before');
    await p.mouse.click(x, y); await p.waitForTimeout(150);
    const changed = await snap(p, 'after');
    await button(p, 'Undo'); await p.waitForTimeout(150);
    return changed;
  };
  const hits = async (p) => {
    const out = { ok: true, fails: [] };
    const cells = [[0, 0], [0, COLS - 1], [ROWS - 1, 0], [ROWS - 1, COLS - 1], [10, 5]];
    for (const [r, c] of cells) {
      await showCell(p, r, c);
      const g = await geo(p);
      const x0 = g.d.x + PAD + c * g.cw, y0 = g.d.y + PAD + r * g.ch;
      for (const [name, x, y] of [['TL', x0 + 1, y0 + 1], ['BR', x0 + g.cw - 1, y0 + g.ch - 1]]) {
        const got = await hit(p, x, y);
        if (!(got.length === 1 && got[0] === `${r},${c}`)) { out.ok = false; out.fails.push(`${r},${c} ${name} -> ${JSON.stringify(got)}`); }
      }
      if (r === 10) { // near miss: just outside the top-left corner -> the up-left neighbour
        const got = await hit(p, x0 - 1, y0 - 1);
        out.nearMiss = { want: `${r - 1},${c - 1}`, got };
        if (!(got.length === 1 && got[0] === `${r - 1},${c - 1}`)) { out.ok = false; out.fails.push(`near miss -> ${JSON.stringify(got)}`); }
      }
    }
    out.clicks = cells.length * 2 + 1;
    return out;
  };
  // Sharpness + spacing on a device-pixel screenshot of one bead row (row 10, the visible part).
  const sharp = async (p, tag) => {
    await showCell(p, 10, 5);
    const g = await geo(p);
    const y = g.d.y + PAD + 10.5 * g.ch;
    const left = Math.max(g.f.x, g.d.x), right = Math.min(g.f.x + g.f.w, g.d.x + g.d.w);
    const clip = { x: Math.floor(left), y: Math.floor(y - g.ch * 1.5), width: Math.floor(right - left), height: Math.max(4, Math.ceil(g.ch * 3)) };
    const buf = await p.screenshot({ clip, path: `${EVID}/r25-${tag}.png` });
    return p.evaluate(async ({ b64 }) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const yy = Math.floor(im.height / 2);
      const line = x.getImageData(0, yy, im.width, 1).data;
      const cols = []; for (let i = 0; i < line.length; i += 4) cols.push(`${line[i]},${line[i + 1]},${line[i + 2]}`);
      const freq = new Map(); cols.forEach((k) => freq.set(k, (freq.get(k) || 0) + 1));
      const top = new Set([...freq].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k));
      const soft = cols.filter((k) => !top.has(k)).length / cols.length;
      // Spacing: the gap colour is the most common colour that is not red/blue-ish (bead fills).
      const rgb = (k) => k.split(',').map(Number);
      const isBead = (k) => { const [r, g, b] = rgb(k); return (r > 150 && g < 110 && b < 110) || (b > 150 && r < 110); };
      const runs = []; let cur = null, len = 0;
      for (const k of cols) { const t = isBead(k) ? 'bead' : 'gap'; if (t === cur) len++; else { if (cur) runs.push([cur, len]); cur = t; len = 1; } }
      runs.push([cur, len]);
      const inner = runs.slice(1, -1); // edge runs are cut by the clip
      const beads = inner.filter((r) => r[0] === 'bead').map((r) => r[1]), gaps = inner.filter((r) => r[0] === 'gap').map((r) => r[1]);
      const span = (a) => (a.length ? [Math.min(...a), Math.max(...a)] : null);
      return { img: [im.width, im.height], distinct: freq.size, soft: +soft.toFixed(3), beadPx: span(beads), gapPx: span(gaps), even: !!beads.length && span(beads)[1] - span(beads)[0] <= 1 && (!gaps.length || span(gaps)[1] - span(gaps)[0] <= 1) };
    }, { b64: buf.toString('base64') });
  };

  const res = {};
  const configs = [{ w: 1280, h: 800, dpr: 1 }, { w: 1280, h: 800, dpr: 2 }, { w: 1280, h: 800, dpr: 3 }, { w: 375, h: 812, dpr: 3 }];
  for (const cf of configs) {
    const ctx = await browser.newContext({ viewport: { width: cf.w, height: cf.h }, deviceScaleFactor: cf.dpr });
    await ctx.addCookies(cookies);
    const p = await ctx.newPage();
    const errors = []; p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 140)); });
    p.on('dialog', (d) => d.accept());
    const tag = `${cf.w}-dpr${cf.dpr}`;
    const out = (res[tag] = {});
    try {
      const id = await mkDesign(p);
      await p.goto(`${BASE}/designs/${id}?probe=1`); await p.waitForSelector('[data-grid-drawing]'); await p.waitForTimeout(1200);
      // pencil + colour C (index 2 of the palette radiogroup)
      await p.evaluate(() => { const g = [...document.querySelectorAll('[role=radiogroup]')].find((g) => g.querySelectorAll('[role=radio]').length > 2); g.querySelectorAll('[role=radio]')[2].click(); });
      await p.evaluate(() => { const b = [...document.querySelectorAll('[role=radio]')].find((b) => b.getAttribute('aria-label') === 'Pencil' && b.offsetParent); if (b && b.getAttribute('aria-checked') !== 'true') b.click(); });
      await p.waitForTimeout(200);
      for (const [zl, act] of [['fit', null], ['min', 'Zoom out'], ['max', 'Zoom in']]) {
        if (act) out[`${zl}_clicks`] = await zoomAll(p, act);
        const g = await geo(p);
        out[zl] = { cellCss: [+g.cw.toFixed(2), +g.ch.toFixed(2)], dpr: g.dpr, backing: g.backing, css: g.css.map((v) => +v.toFixed(1)), backingOk: g.backingOk, sharp: await sharp(p, `${tag}-${zl}`), hits: await hits(p) };
      }
      if (cf.w === 1280 && cf.dpr === 1) {
        // Back to fit at ratio 1, then the blurred control and the R17 emulation.
        await zoomAll(p, 'Zoom out'); await button(p, 'Fit to width'); await p.waitForTimeout(400);
        const cdp = await ctx.newCDPSession(p);
        // Control: ratio 2 with the same CSS size and no repaint trigger -> stale 1x backing shown at 2x.
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
        await p.waitForTimeout(600);
        const gc = await geo(p);
        out.control_staleBacking = { dpr: gc.dpr, backing: gc.backing, backingOk: gc.backingOk, dprChanges: await p.evaluate(() => window.__designerProbe?.dprChanges ?? null) };
        // Screenshot without scrolling (sharp() scrolls, which would trigger the paint-time check).
        { const y = gc.d.y + PAD + 10.5 * gc.ch; const buf = await p.screenshot({ clip: { x: Math.floor(gc.f.x), y: Math.floor(y - gc.ch * 1.5), width: Math.floor(gc.f.w), height: Math.ceil(gc.ch * 3) }, path: `${EVID}/r25-control-stale-1280.png` });
          out.control_sharp = await p.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const line = x.getImageData(0, Math.floor(im.height / 2), im.width, 1).data; const cols = []; for (let i = 0; i < line.length; i += 4) cols.push(`${line[i]},${line[i + 1]},${line[i + 2]}`); const f = new Map(); cols.forEach((k) => f.set(k, (f.get(k) || 0) + 1)); const top = new Set([...f].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k)); return { distinct: f.size, soft: +(cols.filter((k) => !top.has(k)).length / cols.length).toFixed(3) }; }, buf.toString('base64')); }
        // A 1 px scroll runs the paint-time ratio check.
        await p.evaluate((s) => { document.querySelector(s).scrollTop += 1; }, frameSel); await p.waitForTimeout(400);
        const gs = await geo(p);
        out.control_afterScroll = { backing: gs.backing, backingOk: gs.backingOk, dprChanges: await p.evaluate(() => window.__designerProbe?.dprChanges ?? null) };
        // R17 emulation: back to ratio 1, reload, then 150 % = 853 × 533 CSS px at ratio 1.5, no reload.
        await cdp.send('Emulation.clearDeviceMetricsOverride'); await p.setViewportSize({ width: 1280, height: 800 });
        await p.reload(); await p.waitForSelector('[data-grid-drawing]'); await p.waitForTimeout(1200);
        await p.evaluate(() => { const g = [...document.querySelectorAll('[role=radiogroup]')].find((g) => g.querySelectorAll('[role=radio]').length > 2); g.querySelectorAll('[role=radio]')[2].click(); });
        const g0 = await geo(p);
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 853, height: 533, deviceScaleFactor: 1.5, mobile: false });
        await p.waitForTimeout(800);
        const g1 = await geo(p);
        out.r17_emulated150 = { before: { dpr: g0.dpr, backing: g0.backing, css: g0.css }, after: { dpr: g1.dpr, backing: g1.backing, css: g1.css.map((v) => +v.toFixed(1)), backingOk: g1.backingOk }, dprChanges: await p.evaluate(() => window.__designerProbe?.dprChanges ?? null) };
        out.r17_sharp = await sharp(p, '1280-zoom150-emulated');
        out.r17_hits = await hits(p);
        await cdp.send('Emulation.clearDeviceMetricsOverride');
        await cdp.detach();
      }
    } catch (e) { out.error = String(e).slice(0, 300); }
    out.errors = errors;
    await ctx.close();
  }
  return res;
}
