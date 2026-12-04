async (page) => {
  // N2 diagnosis after the neighbour-table fix (run log e2e/designer-3a.smoke.md, row 15 / N2). Whole-grid fill on
  // the empty 150 × 200 design at 1280, 4× CPU, as p3a-perf.js PART fill, but split: the canvas's full redraw time
  // (window.__designerProbe fullRedrawMax) and a CDP CPU profile of the input → painted-frame window, aggregated by
  // self time per function (url:line:col of the production bundle, plus a 120-char excerpt of the source there).
  // Numbers only. Run with run-node.cjs (PREVIEW) after designer-login seeded bigPeyoteEmpty / bigBrickEmpty.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const LABEL = '<label>';
  const STITCH = '<peyote|brick>';
  const EMPTY_ID = '<BIG_EMPTY_DESIGN_ID>';
  const VIEWPORT = { width: 1280, height: 800 };
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, STITCH, EMPTY_ID].some((v) => v.includes('<'))) throw new Error('p3a-n2-split.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || /:5173$/.test(BASE)) throw new Error('BASE must be a local origin, never :5173');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());
  const out = { stitch: STITCH, errors: [] };
  page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); });
  await page.setViewportSize(VIEWPORT);
  await page.goto(`${BASE}/designs/${EMPTY_ID}?probe=1`);
  await page.waitForFunction(() => window.__designerProbe && document.querySelector('canvas[role=img]') && document.querySelector('[data-grid-drawing]'));
  await page.waitForTimeout(1500);
  const clicked = await page.evaluate(() => { const el = [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === 'Fill' && e.offsetParent !== null); el?.click(); return !!el; });
  if (!clicked) { await page.getByRole('button', { name: /^More tools/ }).click(); await page.getByRole('menuitemradio', { name: /^Fill/ }).click(); }
  await page.evaluate(() => document.querySelector('ul[role=radiogroup]').querySelectorAll('[role=radio]')[2].click());
  await page.waitForTimeout(300);
  const d = await page.evaluate(() => { const r = document.querySelector('[data-grid-drawing]').getBoundingClientRect(); return { x: r.x + 24 + 20, y: r.y + 24 + 20 }; });
  await page.mouse.move(d.x, d.y);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => {
    window.__designerProbe.reset();
    window.__m = null;
    addEventListener('pointerdown', (e) => {
      const t0 = e.timeStamp;
      window.__m = { t0 };
      requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => { window.__m.ms = performance.now() - t0; }; ch.port2.postMessage(0); });
    }, { capture: true, once: true });
  });
  await cdp.send('Profiler.start');
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForFunction(() => window.__m && window.__m.ms != null, null, { timeout: 30000 });
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const s = await page.evaluate(() => window.__designerProbe.summary());
  out.fillMs = +(await page.evaluate(() => window.__m.ms)).toFixed(1);
  out.fullRedraws = s.fullRedrawReasons;
  out.fullRedrawMaxMs = s.fullRedrawMax;
  // Self time per node (µs), summed per function position.
  const dt = new Map();
  for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) ?? 0) + (profile.timeDeltas[i + 1] ?? 0));
  const agg = new Map();
  for (const n of profile.nodes) {
    const t = dt.get(n.id) ?? 0;
    if (!t) continue;
    const cf = n.callFrame;
    const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber}:${cf.columnNumber}`;
    agg.set(key, { t: (agg.get(key)?.t ?? 0) + t, cf });
  }
  const top = [...agg.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, 12);
  const sources = new Map();
  out.top = [];
  for (const [key, { t, cf }] of top) {
    let excerpt = '';
    if (cf.url.startsWith(BASE)) {
      if (!sources.has(cf.url)) sources.set(cf.url, await (await fetch(cf.url)).text());
      const lines = sources.get(cf.url).split('\n');
      excerpt = (lines[cf.lineNumber] ?? '').slice(cf.columnNumber, cf.columnNumber + 120);
    }
    out.top.push({ fn: key, selfMs: +(t / 1000).toFixed(1), excerpt });
  }
  out.profileMs = +((profile.endTime - profile.startTime) / 1000).toFixed(1);
  await cdp.detach();
  return out;
}
