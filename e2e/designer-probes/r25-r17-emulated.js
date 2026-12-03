async (page) => {
  // Row 25 follow-up: R17 under emulation, and a blur control, with CDP screenshots only.
  // (Playwright's page.screenshot() resets a CDP setDeviceMetricsOverride, so r25-sharp-hits.js's control
  // and its post-screenshot R17 hits ran back at ratio 1. Here every capture is CDP Page.captureScreenshot.)
  // Own context at 1280 × 800, ratio 1.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the production preview you started (`vite preview --port <N> --strictPort`).
  // LABEL: the `LABEL` you gave e2e/designer-login.js; its signed-in context is the only session source.
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const LABEL = '<label>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL].some((v) => v.includes('<'))) throw new Error('r25-r17-emulated.js: set BASE and LABEL at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const PAD = 24, COLS = 10, ROWS = 20;
  // Never take cookies from the MCP's default page: it can hold the user's real session.
  const browser = page.context().browser();
  const src = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (!src) throw new Error(`no context tagged ${LABEL}: run e2e/designer-login.js first`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await ctx.addCookies(await src.cookies()); // stays inside this function; never return or print it
  const p = await ctx.newPage(); p.on('dialog', (d) => d.accept());
  const errors = []; p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 140)); });
  const r = await p.request.post(BASE + '/designs/new', { form: { intent: 'create', name: `E2E r25b ${Date.now().toString(36)}`, stitch: 'loom', bead: 'round-11', cols: '10', rows: '20', wristCm: '16,5' }, maxRedirects: 0 });
  const id = r.headers()['location'].split('/').pop();
  const g0 = await (await p.request.get(`${BASE}/designs/${id}/save`)).json();
  await p.request.post(`${BASE}/designs/${id}/save`, { data: { cols: 10, rows: 20, grid: Array.from({ length: 200 }, (_, i) => String((Math.floor(i / 10) + (i % 10)) % 2)).join(''), mask: null, palette: [{ kind: 'custom', hex: '#c0392b', label: 'R', symbol: 'A' }, { kind: 'custom', hex: '#2980b9', label: 'B', symbol: 'B' }, { kind: 'custom', hex: '#f1c40f', label: 'Y', symbol: 'C' }], revision: g0.revision } });
  await p.goto(`${BASE}/designs/${id}?probe=1`); await p.waitForSelector('[data-grid-drawing]'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const g = [...document.querySelectorAll('[role=radiogroup]')].find((g) => g.querySelectorAll('[role=radio]').length > 2); g.querySelectorAll('[role=radio]')[2].click(); });
  const cdp = await ctx.newCDPSession(p);
  const geo = () => p.evaluate(({ PAD }) => { const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect(); const cv = document.querySelector('canvas[role=img]'); const cr = cv.getBoundingClientRect(); return { d: { x: d.x, y: d.y, w: d.width, h: d.height }, cw: (d.width - 2 * PAD) / 10, ch: (d.height - 2 * PAD) / 20, dpr: devicePixelRatio, backing: [cv.width, cv.height], css: [+cr.width.toFixed(1), +cr.height.toFixed(1)], backingOk: cv.width === Math.round(cr.width * devicePixelRatio) && cv.height === Math.round(cr.height * devicePixelRatio), dprChanges: window.__designerProbe?.dprChanges ?? null }; }, { PAD });
  // Edge softness: on a line through row 1's bead centres, share of pixels whose colour is not one of the
  // 4 most common (2 bead fills, gap, edge). A stale 1× backing upscaled ×2 is smoothed -> in-between colours.
  const capture = async (name, g) => {
    const y = g.d.y + PAD + g.ch * 0.5, x = g.d.x + PAD;
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x, y: y - 20, width: g.cw * 10, height: 40, scale: 1 }, captureBeyondViewport: false });
    const m = await p.evaluate(async (b64) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const l = x.getImageData(0, Math.floor(im.height / 2), im.width, 1).data; const cols = []; for (let i = 0; i < l.length; i += 4) cols.push(`${l[i]},${l[i + 1]},${l[i + 2]}`); const f = new Map(); cols.forEach((k) => f.set(k, (f.get(k) || 0) + 1)); const top = new Set([...f].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k)); return { img: [im.width, im.height], distinct: f.size, soft: +(cols.filter((k) => !top.has(k)).length / cols.length).toFixed(3) }; }, shot.data);
    return { name, ...m }; // run_code has no fs, so the CDP captures are measured, not saved
  };
  const hit = async (rr, cc) => {
    const g = await geo();
    const before = await p.evaluate(() => { const cv = document.querySelector('canvas[role=img]'); return cv.toDataURL(); });
    const x0 = g.d.x + PAD + cc * g.cw, y0 = g.d.y + PAD + rr * g.ch;
    const res = [];
    for (const [nm, x, y] of [['TL', x0 + 1, y0 + 1], ['BR', x0 + g.cw - 1, y0 + g.ch - 1]]) {
      await p.mouse.click(x, y); await p.waitForTimeout(150);
      const st = await p.evaluate(({ rr, cc, PAD }) => { const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect(); const cv = document.querySelector('canvas[role=img]'); const cr = cv.getBoundingClientRect(); const dpr = devicePixelRatio; const cw = (d.width - 2 * PAD) / 10, ch = (d.height - 2 * PAD) / 20; const img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const out = []; for (let r = 0; r < 20; r++) for (let c = 0; c < 10; c++) { const X = Math.floor((d.x + PAD + (c + 0.5) * cw - cr.x) * dpr), Y = Math.floor((d.y + PAD + (r + 0.5) * ch - cr.y) * dpr); if (X < 0 || Y < 0 || X >= cv.width || Y >= cv.height) continue; const o = (Y * cv.width + X) * 4; if (img[o] > 200 && img[o + 1] > 170 && img[o + 2] < 80) out.push(`${r},${c}`); } return out; }, { rr, cc, PAD });
      res.push(`${nm}:${JSON.stringify(st)}`);
      await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Undo' && b.offsetParent && !b.disabled)?.click()); await p.waitForTimeout(150);
    }
    return { cell: `${rr},${cc}`, ok: res.every((s) => s.endsWith(`["${rr},${cc}"]`)), res, dpr: g.dpr };
  };
  const out = {};
  try {
    out.start = await geo();
    out.cap1x = await capture('ctl-1x', out.start);
    // Control: ratio 2, same CSS size, no event, no repaint: stale backing.
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    await p.waitForTimeout(600);
    out.stale = await geo();
    out.capStale = await capture('ctl-stale-dpr2', out.stale);
    await p.evaluate(() => { document.querySelector('[role=region][tabindex="0"]').scrollTop += 1; }); await p.waitForTimeout(400);
    out.afterScroll = await geo();
    out.capFixed = await capture('ctl-after-scroll-dpr2', out.afterScroll);
    // R17 emulation: reset to ratio 1, reload, then 150 % (853 × 533 CSS px at ratio 1.5), no reload.
    await cdp.send('Emulation.clearDeviceMetricsOverride'); await p.setViewportSize({ width: 1280, height: 800 });
    await p.reload(); await p.waitForSelector('[data-grid-drawing]'); await p.waitForTimeout(1200);
    await p.evaluate(() => { const g = [...document.querySelectorAll('[role=radiogroup]')].find((g) => g.querySelectorAll('[role=radio]').length > 2); g.querySelectorAll('[role=radio]')[2].click(); });
    out.z100 = await geo();
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 853, height: 533, deviceScaleFactor: 1.5, mobile: false });
    await p.waitForTimeout(800);
    out.z150 = await geo();
    out.cap150 = await capture('zoom150-emulated', out.z150);
    out.hits150 = [];
    for (const [rr, cc] of [[0, 0], [0, 9], [5, 5], [1, 0]]) out.hits150.push(await hit(rr, cc));
    out.z150end = { dpr: (await geo()).dpr };
  } catch (e) { out.error = String(e).slice(0, 300); }
  await cdp.detach(); await ctx.close();
  out.errors = errors;
  return out;
}
