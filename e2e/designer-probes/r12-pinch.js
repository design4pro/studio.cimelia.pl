async (page) => {
  // R12 (plan rev 4 §7, step 2b.0c), Chromium half: two CDP touch points (`Input.dispatchTouchEvent`) in touch
  // emulation at 375 × 812, against the real GridCanvas mounted by `canvas-harness.mjs` on /login (no sign-in).
  // Run with Playwright MCP `browser_run_code_unsafe` (filename = this file). Opens and closes its OWN context.
  // Also B19 first look (dev, indicative): one pinch zoom step at 4× CPU slowdown.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: origin of YOUR local dev server (`pnpm --dir studio dev --port <N> --strictPort`).
  // EVIDENCE_DIR: screenshot folder relative to the Playwright MCP server's cwd (the repo root), git-ignored.
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = 'studio/e2e/evidence/<YYYY-MM-DD>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<')) throw new Error('r12-pinch.js: set BASE and EVIDENCE_DIR at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');

  const ctx = await page.context().browser().newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  const out = {};
  const errors = [];
  try {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    p.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
    const cdp = await ctx.newCDPSession(p);
    const frame = () => new Promise((r) => setTimeout(r, 34)); // ~2 frames
    let active = []; // [{ id, x, y }]
    const send = async (type, pts) => { active = pts; await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(({ id, x, y }) => ({ id, x, y, radiusX: 4, radiusY: 4, force: 1 })) }); await frame(); };
    const down = (pts) => send('touchStart', pts);
    const move = (pts) => send('touchMove', pts);
    // CDP touchEnd lists the points being RELEASED (probed: touchEnd [finger 1] fired pointerup for finger 1).
    const up = async (released = active) => { const ids = new Set(released.map((q) => q.id)); const keep = active.filter((q) => !ids.has(q.id)); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: released.map(({ id, x, y }) => ({ id, x, y })) }); active = keep; await frame(); };
    const fresh = async (opts) => {
      await p.goto(BASE + '/login');
      if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
      await p.evaluate(async (o) => (await import('/e2e/designer-probes/canvas-harness.mjs')).mount(o), opts);
      await p.evaluate(() => {
        const d = document.querySelector('[data-grid-drawing]');
        window.__pe = [];
        for (const t of ['pointerdown', 'pointerup', 'pointercancel']) d.addEventListener(t, (e) => window.__pe.push(`${t}:${e.pointerType}:${e.pointerId}`));
      });
      await p.waitForTimeout(300);
    };
    const st = () => p.evaluate(() => {
      const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
      const f = window.__h.frame;
      return {
        vv: visualViewport.scale, pageX: scrollX, pageY: scrollY, zoom: window.__h.state.pxPerMm, painted: window.__h.state.painted,
        sl: f.scrollLeft, stp: f.scrollTop, dl: d.left, dt: d.top, dw: d.width, dh: d.height,
        log: window.__h.log.map((l) => `${l.kind}:${l.args[0] === undefined ? '' : typeof l.args[0] === 'number' ? +l.args[0].toFixed(3) : l.args[0]}${l.args[1] !== undefined && typeof l.args[1] !== 'object' ? ':' + l.args[1] : ''}`),
        pe: window.__pe.slice(),
      };
    });
    // Design point (mm) under client point (x, y): FRAME_PAD = 24 CSS px around the drawing.
    const mmAt = (s, x, y) => ({ x: (x - s.dl - 24) / s.zoom, y: (y - s.dt - 24) / s.zoom });

    // ── 0. Control (near miss): with NO canvas on the page, the same two-finger spread DOES zoom the page.
    //       Proves the probe can see a page zoom, so "vv stays 1" below means something.
    await p.goto(BASE + '/login');
    await down([{ id: 1, x: 150, y: 400 }, { id: 2, x: 225, y: 400 }]);
    for (let k = 1; k <= 10; k++) await move([{ id: 1, x: 150 - 8 * k, y: 400 }, { id: 2, x: 225 + 8 * k, y: 400 }]);
    await up();
    await p.waitForTimeout(300);
    out.control_page_zoom = await p.evaluate(() => visualViewport.scale);

    // ── 1. Second finger during a stroke: cancel, cells back, no paint until every finger is up.
    await fresh({ cols: 60, rows: 120, pxPerMm: 8 });
    let s = await st();
    const x0 = 100, y0 = 200; // on the drawing (60 × 120 cells at 8 px/mm is larger than the frame)
    await down([{ id: 1, x: x0, y: y0 }]);
    for (let k = 1; k <= 4; k++) await move([{ id: 1, x: x0 + 12 * k, y: y0 }]);
    const during = await st();
    await down([{ id: 1, x: x0 + 48, y: y0 }, { id: 2, x: x0 + 48, y: y0 + 120 }]);
    await p.waitForTimeout(100);
    const afterSecond = await st();
    await up([{ id: 2, x: x0 + 48, y: y0 + 120 }]); // lift finger 2; finger 1 stays down
    for (let k = 1; k <= 4; k++) await move([{ id: 1, x: x0 + 48, y: y0 + 14 * k }]); // drag the left-over finger
    const leftover = await st();
    await up();
    await p.waitForTimeout(100);
    const allUp = await st();
    // Positive control: a fresh one-finger stroke after every finger is up paints again.
    await down([{ id: 3, x: x0, y: y0 + 100 }]);
    for (let k = 1; k <= 3; k++) await move([{ id: 3, x: x0 + 12 * k, y: y0 + 100 }]);
    await up();
    const repaint = await st();
    out.cancel = {
      paintedDuringStroke: during.painted, paintedAfterSecondFinger: afterSecond.painted,
      cancelSent: afterSecond.log.filter((l) => l.startsWith('stroke:cancel')).length,
      paintedWhileLeftoverFingerDrags: leftover.painted, strokeEventsWhileLocked: leftover.log.length - afterSecond.log.length,
      paintedAfterAllUp: allUp.painted, vv: allUp.vv, paintedAfterNewStroke: repaint.painted, log: repaint.log.slice(0, 20), pointer: repaint.pe,
    };
    // Near miss: a one-finger stroke with no second finger is NOT cancelled.
    await fresh({ cols: 60, rows: 120, pxPerMm: 8 });
    await down([{ id: 1, x: x0, y: y0 }]);
    for (let k = 1; k <= 4; k++) await move([{ id: 1, x: x0 + 12 * k, y: y0 }]);
    await up();
    const single = await st();
    out.cancel_nearMiss_singleFinger = { painted: single.painted, cancels: single.log.filter((l) => l.startsWith('stroke:cancel')).length };

    // ── 2. Pinch on the drawing: zooms the canvas only; the point under the fingers stays put.
    await fresh({ cols: 60, rows: 120, pxPerMm: 8 });
    await p.evaluate(() => { const f = window.__h.frame; f.scrollLeft = 150; f.scrollTop = 300; });
    await p.waitForTimeout(150);
    let a = { id: 1, x: 150, y: 380 }, b = { id: 2, x: 230, y: 440 };
    s = await st();
    const mid0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const mm0 = mmAt(s, mid0.x, mid0.y);
    await down([a]);
    await down([a, b]);
    for (let k = 1; k <= 12; k++) await move([{ id: 1, x: a.x - 5 * k, y: a.y - 4 * k }, { id: 2, x: b.x + 5 * k, y: b.y + 4 * k }]);
    await p.waitForTimeout(150);
    s = await st();
    const mm1 = mmAt(s, mid0.x, mid0.y);
    const spread = s;
    // pinch back in (fingers closer)
    for (let k = 11; k >= 2; k--) await move([{ id: 1, x: a.x - 5 * k, y: a.y - 4 * k }, { id: 2, x: b.x + 5 * k, y: b.y + 4 * k }]);
    await p.waitForTimeout(150);
    const pinchedIn = await st();
    const mm2 = mmAt(pinchedIn, mid0.x, mid0.y);
    await up();
    await p.waitForTimeout(150);
    const afterPinch = await st();
    await p.screenshot({ path: `${EVIDENCE_DIR}/2b0c-r12-pinch-375.png` });
    out.pinch = {
      zoomStart: 8, zoomSpread: spread.zoom, zoomPinchedIn: pinchedIn.zoom, vv: [spread.vv, pinchedIn.vv, afterPinch.vv], pageScroll: [afterPinch.pageX, afterPinch.pageY],
      anchorDriftPxSpread: Math.hypot((mm1.x - mm0.x) * spread.zoom, (mm1.y - mm0.y) * spread.zoom).toFixed(2),
      anchorDriftPxPinchedIn: Math.hypot((mm2.x - mm0.x) * pinchedIn.zoom, (mm2.y - mm0.y) * pinchedIn.zoom).toFixed(2),
      zoomCalls: afterPinch.log.filter((l) => l.startsWith('zoom')).length, strokes: afterPinch.log.filter((l) => l.startsWith('stroke')).length,
      painted: afterPinch.painted,
    };

    // ── 3. Two fingers moving together: pan (zoom unchanged, frame scrolls by the finger movement).
    await fresh({ cols: 60, rows: 120, pxPerMm: 8 });
    await p.evaluate(() => { const f = window.__h.frame; f.scrollLeft = 150; f.scrollTop = 300; });
    await p.waitForTimeout(150);
    a = { id: 1, x: 140, y: 420 }; b = { id: 2, x: 230, y: 420 };
    const before = await st();
    const mmP0 = mmAt(before, 185, 420);
    await down([a]); await down([a, b]);
    for (let k = 1; k <= 10; k++) await move([{ id: 1, x: a.x - 6 * k, y: a.y - 8 * k }, { id: 2, x: b.x - 6 * k, y: b.y - 8 * k }]);
    await p.waitForTimeout(150);
    const panned = await st();
    const mmP1 = mmAt(panned, 185 - 60, 420 - 80);
    await up();
    out.pan = {
      zoom: [before.zoom, panned.zoom], scrollDelta: [panned.sl - before.sl, panned.stp - before.stp], expected: [60, 80],
      designPointDriftPx: Math.hypot((mmP1.x - mmP0.x) * panned.zoom, (mmP1.y - mmP0.y) * panned.zoom).toFixed(2), vv: panned.vv, painted: panned.painted,
    };

    // ── 4. Pinch in the MARGIN beside a small drawing: the page must not zoom.
    await fresh({ cols: 10, rows: 20, pxPerMm: 4 });
    s = await st();
    const mx = Math.max(20, s.dl - 60); // left margin (frame, outside the drawing)
    await down([{ id: 1, x: mx, y: 300 }]); await down([{ id: 1, x: mx, y: 300 }, { id: 2, x: mx, y: 380 }]);
    for (let k = 1; k <= 10; k++) await move([{ id: 1, x: mx, y: 300 - 10 * k }, { id: 2, x: mx, y: 380 + 10 * k }]);
    await up();
    await p.waitForTimeout(300);
    const margin = await st();
    // Mixed: one finger on the drawing, one in the margin.
    await down([{ id: 1, x: s.dl + s.dw / 2, y: s.dt + s.dh / 2 }]);
    await down([{ id: 1, x: s.dl + s.dw / 2, y: s.dt + s.dh / 2 }, { id: 2, x: mx, y: s.dt + s.dh / 2 }]);
    for (let k = 1; k <= 8; k++) await move([{ id: 1, x: s.dl + s.dw / 2 + 6 * k, y: s.dt + s.dh / 2 }, { id: 2, x: mx - 2 * k, y: s.dt + s.dh / 2 }]);
    await up();
    await p.waitForTimeout(300);
    const mixed = await st();
    await p.screenshot({ path: `${EVIDENCE_DIR}/2b0c-r12-margin-375.png` });
    out.margin = {
      drawing: [s.dl, s.dt, s.dw, s.dh].map(Math.round), fingerX: mx,
      marginOnly: { vv: margin.vv, zoom: margin.zoom, painted: margin.painted },
      mixed: { vv: mixed.vv, zoom: mixed.zoom, painted: mixed.painted, cancels: mixed.log.filter((l) => l.startsWith('stroke:cancel')).length, log: mixed.log.slice(0, 12) },
    };

    // ── 4b. "At most once per animation frame": 12 touch moves sent back to back (no wait between them).
    await fresh({ cols: 60, rows: 120, pxPerMm: 8 });
    a = { id: 1, x: 150, y: 380 }; b = { id: 2, x: 230, y: 440 };
    await down([a]); await down([a, b]);
    const rafBefore = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); window.__rafCount = () => n; const f = () => { n++; if (performance.now() - t0 < 5000) requestAnimationFrame(f); }; requestAnimationFrame(f); r(window.__h.log.filter((l) => l.kind === 'zoom').length); }));
    const n0 = await p.evaluate(() => window.__rafCount());
    for (let k = 1; k <= 12; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: a.x - 3 * k, y: a.y - 3 * k }, { id: 2, x: b.x + 3 * k, y: b.y + 3 * k }] });
    const n1 = await p.evaluate(() => window.__rafCount());
    await p.waitForTimeout(100);
    const burst = await p.evaluate(() => window.__h.log.filter((l) => l.kind === 'zoom').length);
    active = [{ id: 1, x: a.x - 36, y: a.y - 36 }, { id: 2, x: b.x + 36, y: b.y + 36 }];
    await up();
    out.oncePerFrame = { moves: 12, framesDuringBurst: n1 - n0, zoomCallsDuringBurst: burst - rafBefore };

    // ── 5. B19 first look (dev build, indicative): one pinch step at 4× CPU slowdown.
    await fresh({ cols: 150, rows: 200, pxPerMm: 4, fill: true, probe: true });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.evaluate(() => {
      window.__frames = []; window.__long = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask' });
      let last = performance.now();
      const tick = (t) => { window.__frames.push(t - last); last = t; if (window.__frames.length < 2000) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    a = { id: 1, x: 170, y: 400 }; b = { id: 2, x: 205, y: 430 };
    await down([a]); await down([a, b]);
    await p.evaluate(() => { window.__frames.length = 0; window.__long.length = 0; window.__h.zoomMs.length = 0; window.__designerProbe?.reset(); });
    for (let k = 1; k <= 30; k++) await move([{ id: 1, x: a.x - 4 * k, y: a.y - 4 * k }, { id: 2, x: b.x + 4 * k, y: b.y + 4 * k }]);
    await p.waitForTimeout(200);
    const perf = await p.evaluate(() => {
      const f = window.__frames.slice().sort((x, y) => x - y);
      return { frames: f.length, framesOver20ms: f.filter((x) => x > 20).length, p95: +f[Math.floor(f.length * 0.95)]?.toFixed(1), max: +f[f.length - 1]?.toFixed(1), longest: window.__long.length ? +Math.max(...window.__long).toFixed(1) : 0, longCount: window.__long.length, zoomCalls: window.__h.log.filter((l) => l.kind === 'zoom').length, zoomEnd: +window.__h.state.pxPerMm.toFixed(2),
        stepMs: (() => { const z = window.__h.zoomMs.slice().sort((x, y) => x - y); return { n: z.length, p50: +z[Math.floor(z.length / 2)].toFixed(1), p95: +z[Math.floor(z.length * 0.95)].toFixed(1), max: +z[z.length - 1].toFixed(1) }; })(),
        redraw: (() => { const s = window.__designerProbe?.summary(); return s ? { reasons: s.fullRedrawReasons, p50: s.fullRedrawP50, p95: s.fullRedrawP95, max: s.fullRedrawMax } : null; })() };
    });
    await up();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    out.b19_dev_indicative = { ...perf, note: '150 × 200, every cell coloured (3 colours), 30 touch moves ~34 ms apart, dev build' };
  } finally {
    await ctx.close();
  }
  return { ...out, errors };
}
