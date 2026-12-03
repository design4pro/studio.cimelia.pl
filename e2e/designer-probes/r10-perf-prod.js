async (page) => {
  // Probe R10 / criterion A29 (plan bead-designer-phase-2-designer rev 2, §3.13, steps 2a.4b and 2a.15).
  // Run with Playwright MCP browser_run_code_unsafe (filename) against a PRODUCTION build
  // (`react-router build` + `vite preview`) of the app. Set BASE and DESIGN_ID in the SET ME block below. In a scratch copy
  // the app layout's auth gate may be removed so no login is needed; on a signed-in build use the real route.
  //
  // What it measures, per viewport (1280 × 800 and 375 × 812), at 4× CPU slowdown:
  //  (a) pointer-move handler p50/p95/max (probe mode commits with flushSync, so React + canvas paint are inside);
  //  (b) frame work (handler + style/layout/paint) p50/p95/max;
  //  (c) full redraws during a stroke, and cells painted (probe) vs cells changed. "Changed" is counted
  //      independently: the centre pixel of every visible cell on the canvas before and after the stroke;
  //  (d) scrolling the frame from top to bottom (wheel, and a steady per-frame scroll): scroll work p50/p95/max,
  //      and fullRedrawReasons (only "scroll-strip" is expected; "scroll" means a full redraw).
  // Strokes: colour 0 is the background (~48 % of cells, worst case), colour 11 (Plum) a minor colour.
  // Every stroke runs on a fresh row or diagonal, so most moves really change cells.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the production preview you started (`pnpm --dir studio build`, then `vite preview`).
  // DESIGN_ID: the 150 × 200 design from `BASE=<origin> node e2e/designer-2a-seed.mjs big <label>`; the seed
  // prints it and writes it to e2e/.tmp/<label>.seed.json as `big`. run_code cannot read files, so paste it.
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const DESIGN_ID = '<BIG_DESIGN_ID>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || DESIGN_ID.includes('<')) throw new Error('r10-perf-prod.js: set BASE and DESIGN_ID at the top first');
  const URL = `${BASE}/designs/${DESIGN_ID}?probe=1`;
  // Note: `probe.enable()` runs in an effect (design.tsx), after the canvas's first "load" redraw, so
  // fullRedraws/fullRedrawReasons read one lower after a page load. Strokes and scrolls reset the probe
  // first, so strokeFullRedraws and the scroll numbers are not affected.
  const COLS = 150, ROWS = 200, PAD = 24;
  const PROFILE = true; // one CPU profile of a stroke and of a scroll at 4×, top self-time functions
  const out = { runs: {}, table: {} };

  const geom = () => page.evaluate(() => {
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const f = document.querySelector('[role=region][tabindex="0"]');
    const fr = f.getBoundingClientRect();
    const c = document.querySelector('canvas[role=img]').getBoundingClientRect();
    return {
      draw: { x: d.x, y: d.y, w: d.width, h: d.height },
      frame: { x: fr.x, y: fr.y, w: f.clientWidth, h: f.clientHeight, scrollTop: f.scrollTop, maxTop: f.scrollHeight - f.clientHeight, scrollLeft: f.scrollLeft },
      canvas: { x: c.x, y: c.y, w: c.width, h: c.height },
      dpr: window.devicePixelRatio,
    };
  });

  // Centre-pixel snapshot of every cell whose centre is on the canvas; `diff` counts cells that changed.
  const snap = (mode) => page.evaluate(({ mode, COLS, ROWS, PAD }) => {
    const cv = document.querySelector('canvas[role=img]');
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const cr = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio;
    const cw = (d.width - 2 * PAD) / COLS, ch = (d.height - 2 * PAD) / ROWS;
    const img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const px = new Map();
    for (let r = 0; r < ROWS; r++) {
      const y = Math.floor((d.y + PAD + (r + 0.5) * ch - cr.y) * dpr);
      if (y < 0 || y >= cv.height) continue;
      for (let c = 0; c < COLS; c++) {
        const x = Math.floor((d.x + PAD + (c + 0.5) * cw - cr.x) * dpr);
        if (x < 0 || x >= cv.width) continue;
        const o = (y * cv.width + x) * 4;
        px.set(r * COLS + c, (img[o] << 24) | (img[o + 1] << 16) | (img[o + 2] << 8) | img[o + 3]);
      }
    }
    if (mode === 'before') { window.__r10before = px; return px.size; }
    let changed = 0;
    for (const [i, v] of px) if (window.__r10before.get(i) !== v) changed++;
    return changed;
  }, { mode, COLS, ROWS, PAD });

  const pickColour = async (i) => {
    await page.evaluate((i) => {
      // At 375 px the palette lives in a closed bottom sheet; a DOM click still selects the colour.
      // The palette is the radiogroup with more than two radios (the tool groups have two); any UI language.
      const group = [...document.querySelectorAll('[role=radiogroup]')].find((g) => g.querySelectorAll('[role=radio]').length > 2);
      const radios = [...group.querySelectorAll('[role=radio]')];
      radios[i].click();
    }, i);
    await page.waitForTimeout(200);
  };

  const scrollTo = async (top, left = 0) => {
    await page.evaluate(([top, left]) => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = top; f.scrollLeft = left; }, [top, left]);
    await page.waitForTimeout(300);
  };

  // Zoom with the editor's own "Zoom in" button (en or pl label), `n` clicks; returns the zoom label.
  const zoomIn = async (n) => {
    for (let i = 0; i < n; i++) {
      await page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].find((b) => ['Zoom in', 'Powiększ'].includes(b.getAttribute('aria-label') || b.textContent.trim()) && b.offsetParent);
        b.click();
      });
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(400);
    return page.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); return { maxTop: f.scrollHeight - f.clientHeight, maxLeft: f.scrollWidth - f.clientWidth }; });
  };

  const stroke = async (pts, pace) => {
    await snap('before');
    await page.evaluate(() => window.__designerProbe.reset());
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (const [x, y] of pts.slice(1)) { await page.mouse.move(x, y); if (pace) await page.waitForTimeout(pace); }
    await page.mouse.up();
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => window.__designerProbe.summary());
    s.changed = await snap('after');
    s.paintedEqualsChanged = s.painted === s.changed;
    return s;
  };

  const scrollRun = async (kind, axis = 'y') => {
    const g = await geom();
    await scrollTo(0);
    await page.evaluate(() => window.__designerProbe.reset());
    const t0 = Date.now();
    if (kind === 'wheel') {
      await page.mouse.move(g.frame.x + g.frame.w / 2, g.frame.y + g.frame.h / 2);
      for (let i = 0; i < 400; i++) {
        await page.mouse.wheel(axis === 'x' ? 100 : 0, axis === 'x' ? 0 : 100);
        await page.waitForTimeout(16);
        const done = await page.evaluate((axis) => { const f = document.querySelector('[role=region][tabindex="0"]'); return axis === 'x' ? f.scrollLeft >= f.scrollWidth - f.clientWidth - 1 : f.scrollTop >= f.scrollHeight - f.clientHeight - 1; }, axis);
        if (done) break;
      }
    } else {
      // A steady scroll: `step` CSS px per animation frame, top to bottom (like a held arrow key or a fling).
      await page.evaluate(([step, axis]) => new Promise((done) => {
        const f = document.querySelector('[role=region][tabindex="0"]');
        const tick = () => {
          if (axis === 'x') f.scrollLeft += step; else f.scrollTop += step;
          const end = axis === 'x' ? f.scrollLeft >= f.scrollWidth - f.clientWidth - 1 : f.scrollTop >= f.scrollHeight - f.clientHeight - 1;
          if (end) done(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }), [kind === 'raf7' ? 7 : 40, axis]);
    }
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => window.__designerProbe.summary());
    s.ms = Date.now() - t0;
    s.endTop = await page.evaluate(() => document.querySelector('[role=region][tabindex="0"]').scrollTop);
    s.endLeft = await page.evaluate(() => document.querySelector('[role=region][tabindex="0"]').scrollLeft);
    return s;
  };

  const topSelf = (profile, n = 15) => {
    const byId = new Map(profile.nodes.map((nd) => [nd.id, nd]));
    const self = new Map();
    const dt = profile.timeDeltas;
    for (let i = 0; i < profile.samples.length; i++) {
      const nd = byId.get(profile.samples[i]);
      const cf = nd.callFrame;
      const key = `${cf.functionName || '(anon)'} ${(cf.url || '').split('/').pop()}:${cf.lineNumber}`;
      self.set(key, (self.get(key) || 0) + (dt[i] || 0));
    }
    const total = [...self.values()].reduce((a, b) => a + b, 0);
    return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(1)} ms (${((100 * us) / total).toFixed(1)} %) ${k}`);
  };

  for (const vp of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(vp);
    await page.goto(URL);
    await page.waitForFunction(() => window.__designerProbe && document.querySelector('canvas[role=img]') && document.querySelector('[data-grid-drawing]'));
    await page.waitForTimeout(1500); // hydration + fit-to-width
    const cdp = await page.context().newCDPSession(page);
    await scrollTo(0);
    const g = await geom();
    const cw = (g.draw.w - 2 * PAD) / COLS, ch = (g.draw.h - 2 * PAD) / ROWS;
    const vis = { top: Math.max(g.frame.y, 0), bottom: Math.min(g.frame.y + g.frame.h, vp.height), left: Math.max(g.frame.x, 0), right: Math.min(g.frame.x + g.frame.w, vp.width) };
    const cx = (c) => g.draw.x + PAD + cw * (c + 0.5);
    const cy = (r) => g.draw.y + PAD + ch * (r + 0.5);
    const inside = (x, y) => x > vis.left + 1 && x < vis.right - 1 && y > vis.top + 1 && y < vis.bottom - 1;
    const rowsVis = Math.floor((vis.bottom - (g.draw.y + PAD)) / ch) - 2;
    const res = { viewport: vp, dpr: g.dpr, frame: g.frame, draw: g.draw, cellPx: [+cw.toFixed(2), +ch.toFixed(2)], rowsVisible: rowsVis };
    const row = (r) => { const pts = []; for (let c = 0; c < COLS; c++) if (inside(cx(c), cy(r))) pts.push([cx(c), cy(r)]); return pts; };
    const diag = (dx) => { const pts = []; for (let i = 0; i < COLS; i++) { const c = (i + dx) % COLS, r = Math.min(rowsVis, Math.round((i * rowsVis) / (COLS - 1))); if (inside(cx(c), cy(r))) pts.push([cx(c), cy(r)]); } return pts; };
    res.rowCells = row(2).length;

    let r = 2, dx = 0;
    for (const [label, colour] of [['bg', 0], ['plum', 11]]) {
      await pickColour(colour);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      for (let rep = 1; rep <= 3; rep++) {
        res[`${label}_x4_row_${rep}`] = await stroke(row(r++), 16);
        res[`${label}_x4_diag_${rep}`] = await stroke(diag((dx += 7)), 16);
      }
      res[`${label}_x4_row_burst`] = await stroke(row(r++), 0);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    }

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    for (const kind of ['wheel', 'raf7', 'raf40']) res[`scroll_x4_${kind}`] = await scrollRun(kind);

    if (PROFILE) {
      await scrollTo(0);
      await pickColour(0);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
      await cdp.send('Profiler.start');
      await stroke(row(r++), 16);
      res.profileStroke = topSelf((await cdp.send('Profiler.stop')).profile);
      await cdp.send('Profiler.start');
      await scrollRun('raf7');
      res.profileScroll = topSelf((await cdp.send('Profiler.stop')).profile);
      await cdp.send('Profiler.disable');
    }
    // Zoomed in (at fit, 375 px has nothing to scroll and 1280 px only ~300 px): scroll the whole drawing
    // top to bottom and left to right at two zoom levels, still at 4×.
    // Clicks add up: 3 steps in, then 9 more (the maximum zoom).
    for (const [zl, clicks] of [['zoom3', 3], ['zoomMax', 9]]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      res[`${zl}_extent`] = await zoomIn(clicks);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      for (const kind of ['wheel', 'raf7', 'raf40']) {
        res[`scroll_x4_${zl}_${kind}_y`] = await scrollRun(kind, 'y');
        res[`scroll_x4_${zl}_${kind}_x`] = await scrollRun(kind, 'x');
      }
    }
    // The same at device pixel ratio 3 (phones), max zoom. The canvas sees the ratio change and redraws.
    if (vp.width === 375) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 3, mobile: false });
      await page.waitForTimeout(800);
      res.dpr3 = await page.evaluate(() => ({ dpr: devicePixelRatio, dprChanges: window.__designerProbe.dprChanges }));
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      for (const kind of ['wheel', 'raf7', 'raf40']) {
        res[`scroll_x4_dpr3_zoomMax_${kind}_y`] = await scrollRun(kind, 'y');
        res[`scroll_x4_dpr3_zoomMax_${kind}_x`] = await scrollRun(kind, 'x');
      }
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await cdp.detach();
    await page.waitForTimeout(2500); // let the fake autosave clear `dirty`, so no beforeunload dialog on the next goto
    out.runs[vp.width] = res;
  }

  for (const [w, res] of Object.entries(out.runs)) for (const [k, s] of Object.entries(res)) {
    if (!s || typeof s !== 'object') continue;
    if (k.startsWith('scroll_')) out.table[`${w}:${k}`] = `scrollFrames ${s.scrollFrames} | scroll work p50 ${s.scrollWorkP50} p95 ${s.scrollWorkP95} max ${s.scrollWorkMax} | >16ms ${s.scrollOver16} | redraws ${JSON.stringify(s.fullRedrawReasons)} | full p95 ${s.fullRedrawP95} | end ${s.endTop}/${s.endLeft}`;
    else if (s.moves !== undefined) out.table[`${w}:${k}`] = `moves ${s.moves} | handler p50 ${s.handlerP50} p95 ${s.handlerP95} max ${s.handlerMax} | frame p50 ${s.frameWorkP50} p95 ${s.frameWorkP95} max ${s.frameWorkMax} | >16ms ${s.over16}/${s.frames} | painted ${s.painted} changed ${s.changed} | strokeFull ${s.strokeFullRedraws} ${JSON.stringify(s.fullRedrawReasons)}`;
  }
  out.meta = Object.fromEntries(Object.entries(out.runs).map(([w, r]) => [w, { dpr: r.dpr, frame: r.frame, cellPx: r.cellPx, rowCells: r.rowCells, rowsVisible: r.rowsVisible, zoom3: r.zoom3_extent, zoomMax: r.zoomMax_extent, dpr3: r.dpr3 }]));
  out.profiles = Object.fromEntries(Object.entries(out.runs).map(([w, r]) => [w, { stroke: r.profileStroke, scroll: r.profileScroll }]));
  out.ua = await page.evaluate(() => navigator.userAgent);
  return { meta: out.meta, table: out.table, profiles: out.profiles, ua: out.ua };
}
