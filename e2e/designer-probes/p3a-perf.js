async (page) => {
  // Step 3a.9 speed gate, P3 and P4 (plan beadbrush-parity-phase-3a §4 3a.9, G16; run log e2e/designer-3a.smoke.md
  // tables N1–N4). The 2b probes r10-perf-prod.js (N1, N3) and r2b-tools-perf.js (N2, N4) with a STITCH setting:
  // the cell centres follow the stagger (peyote: odd columns half a bead lower; brick: odd rows half a bead right),
  // the measurements are the same code.
  //
  // Run with Playwright MCP `browser_run_code_unsafe` or `run-node.cjs`, against a PRODUCTION build
  // (`pnpm --dir studio build`, then `pnpm exec vite preview --port 5282 --strictPort` in studio/), after
  // e2e/designer-login.js (PREVIEW = true) signed a throwaway user up in a context tagged LABEL and seeded
  // bigPeyote, bigBrick, bigPeyoteEmpty, bigBrickEmpty. 4× CPU through CDP for every timed part.
  //
  // PART 'pencil' (N1): pencil strokes along a grid row and a diagonal at the load zoom (fit to width), colour 0 (the
  //                     background, ~half the cells) and colour 11; 3 + 3 + 1 burst per colour. Probe numbers:
  //                     handler p95 and handler + render per frame p95 (window.__designerProbe, `?probe=1`).
  // PART 'fill'   (N2): on the EMPTY design, fill the whole grid: input event → end of the first painted frame.
  //                     Then undo, timed the same way.
  // PART 'scroll' (N3): zoomed out (fit, then each zoom-out step while the drawing still scrolls): wheel and steady
  //                     per-frame scrolls top to bottom; scroll frame work p95. Then, with fillRect / drawImage /
  //                     fill counted on the 2D context prototype (a separate pass, not timed), the draw calls per
  //                     full redraw and per scroll frame.
  // PART 'pinch'  (N4): touch context (375 × 812, dpr 3, the cookies copied inside this function), two CDP touch
  //                     points pinch from fit to the largest zoom and back; longest task (PerformanceObserver and
  //                     the trace's longest top-level task).
  // Returns numbers only. Screenshots go to EVIDENCE_DIR.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const LABEL = '<label>';
  const STITCH = '<peyote|brick>';
  const BIG_ID = '<BIG_DESIGN_ID>'; // seed bigPeyote / bigBrick
  const EMPTY_ID = '<BIG_EMPTY_DESIGN_ID>'; // seed bigPeyoteEmpty / bigBrickEmpty
  const EVIDENCE_DIR = 'studio/e2e/evidence/<dir>'; // relative to the workspace root, git-ignored
  const PARTS = ['pencil', 'fill', 'scroll', 'pinch'];
  const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }]; // pencil, fill, scroll
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, STITCH, BIG_ID, EMPTY_ID, EVIDENCE_DIR].some((v) => v.includes('<'))) throw new Error('p3a-perf.js: fill the SET ME block first');
  if (!['peyote', 'brick', 'loom'].includes(STITCH)) throw new Error('STITCH must be peyote or brick (loom: 2b baseline, seed big / bigEmpty)');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());

  const COLS = 150, ROWS = 200, PAD = 24;
  const out = { stitch: STITCH, errors: [], failedRequests: [] };
  const onConsole = (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); };
  const onPageError = (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 160));
  const onResponse = (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); };
  const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1); };
  const FRAME = '[role=region][tabindex="0"]';

  const open = async (p, id, vp) => {
    await p.setViewportSize(vp);
    await p.goto(`${BASE}/designs/${id}?probe=1`);
    if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
    await p.waitForFunction(() => window.__designerProbe && document.querySelector('canvas[role=img]') && document.querySelector('[data-grid-drawing]'));
    await p.waitForTimeout(1500);
  };
  // Bead size from the drawing: peyote is rows + ½ beads tall, brick cols + ½ beads wide (rows ≥ 2).
  const geom = (p) => p.evaluate(({ PAD, COLS, ROWS, STITCH }) => {
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const f = document.querySelector('[role=region][tabindex="0"]');
    const fr = f.getBoundingClientRect();
    const bw = (d.width - 2 * PAD) / (COLS + (STITCH === 'brick' ? 0.5 : 0));
    const bh = (d.height - 2 * PAD) / (ROWS + (STITCH === 'peyote' ? 0.5 : 0));
    return { d: { x: d.x, y: d.y, w: d.width, h: d.height }, f: { x: fr.x, y: fr.y, w: f.clientWidth, h: f.clientHeight, maxTop: f.scrollHeight - f.clientHeight, maxLeft: f.scrollWidth - f.clientWidth }, bw, bh };
  }, { PAD, COLS, ROWS, STITCH });
  /** Centre of cell (c, k) in client px. */
  const cellXY = (g, c, k) => [
    g.d.x + PAD + g.bw * (c + 0.5 + (STITCH === 'brick' && k % 2 ? 0.5 : 0)),
    g.d.y + PAD + g.bh * (k + 0.5 + (STITCH === 'peyote' && c % 2 ? 0.5 : 0)),
  ];
  const zoomKey = async (p, key, n) => {
    await p.evaluate(() => document.querySelector('[role=region][tabindex="0"]').focus());
    for (let i = 0; i < n; i++) { await p.keyboard.press(key); await p.waitForTimeout(80); }
    await p.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = 0; f.scrollLeft = 0; });
    await p.waitForTimeout(500);
    return geom(p);
  };
  const clickLabel = (p, label) => p.evaluate((label) => {
    const el = [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === label && e.offsetParent !== null);
    if (!el) return false;
    el.click();
    return true;
  }, label);
  const setTool = async (p, label) => {
    if (await clickLabel(p, label)) { await p.waitForTimeout(150); return 'bar'; }
    await p.getByRole('button', { name: /^More tools/ }).click();
    await p.getByRole('menuitemradio', { name: new RegExp('^' + label) }).click();
    await p.waitForTimeout(200);
    return 'menu';
  };
  const pickColour = async (p, i) => { await p.evaluate((i) => document.querySelector('ul[role=radiogroup]').querySelectorAll('[role=radio]')[i].click(), i); await p.waitForTimeout(150); };
  const summaryText = (p) => p.evaluate(() => document.getElementById(document.querySelector('canvas[role=img]').getAttribute('aria-describedby'))?.textContent ?? null);

  // One timed input: event.timeStamp → end of the first frame painted after it (rAF, then a posted message).
  const timed = async (p, type, act) => {
    await p.evaluate((type) => {
      window.__designerProbe.reset();
      window.__m = null;
      window.__lt = [];
      window.__po?.disconnect();
      window.__po = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); });
      window.__po.observe({ type: 'longtask' });
      addEventListener(type, (e) => {
        const t0 = e.timeStamp;
        window.__m = { t0 };
        requestAnimationFrame(() => {
          const ch = new MessageChannel();
          ch.port1.onmessage = () => { window.__m.ms = performance.now() - t0; };
          ch.port2.postMessage(0);
        });
      }, { capture: true, once: true });
    }, type);
    await act();
    await p.waitForFunction(() => window.__m && window.__m.ms != null, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    return p.evaluate(() => {
      const s = window.__designerProbe.summary();
      return { ms: +window.__m.ms.toFixed(1), longTasks: window.__lt.map((d) => +d.toFixed(0)), painted: s.painted, fullRedraws: s.fullRedrawReasons };
    });
  };

  const stroke = async (p, pts, pace) => {
    await p.evaluate(() => window.__designerProbe.reset());
    await p.mouse.move(pts[0][0], pts[0][1]);
    await p.mouse.down();
    for (const [x, y] of pts.slice(1)) { await p.mouse.move(x, y); if (pace) await p.waitForTimeout(pace); }
    await p.mouse.up();
    await p.waitForTimeout(600);
    const s = await p.evaluate(() => window.__designerProbe.summary());
    return { moves: s.moves, frames: s.frames, handlerP95: s.handlerP95, handlerMax: s.handlerMax, frameWorkP50: s.frameWorkP50, frameWorkP95: s.frameWorkP95, frameWorkMax: s.frameWorkMax, over16: s.over16, painted: s.painted, strokeFullRedraws: s.strokeFullRedraws };
  };

  const scrollRun = async (p, kind) => {
    await p.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = 0; f.scrollLeft = 0; });
    await p.waitForTimeout(300);
    const g = await geom(p);
    await p.evaluate(() => window.__designerProbe.reset());
    if (kind === 'wheel') {
      await p.mouse.move(g.f.x + g.f.w / 2, g.f.y + g.f.h / 2);
      for (let i = 0; i < 400; i++) {
        await p.mouse.wheel(0, 40); // 40 px per tick (2b used 100): more scroll frames per run, so p95 is not just the max
        await p.waitForTimeout(16);
        if (await p.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); return f.scrollTop >= f.scrollHeight - f.clientHeight - 1; })) break;
      }
    } else {
      await p.evaluate((step) => new Promise((done) => {
        const f = document.querySelector('[role=region][tabindex="0"]');
        const tick = () => { f.scrollTop += step; if (f.scrollTop >= f.scrollHeight - f.clientHeight - 1) done(); else requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }), kind === 'raf7' ? 7 : 40);
    }
    await p.waitForTimeout(600);
    const s = await p.evaluate(() => window.__designerProbe.summary());
    return { scrollFrames: s.scrollFrames, p50: s.scrollWorkP50, p95: s.scrollWorkP95, max: s.scrollWorkMax, over16: s.scrollOver16, redraws: s.fullRedrawReasons };
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  try {
    // ── N1 pencil ──────────────────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('pencil')) {
      out.pencil = {};
      for (const vp of VIEWPORTS) {
        out.step = 'pencil ' + vp.width;
        await open(page, BIG_ID, vp);
        const cdp = await ctx.newCDPSession(page);
        const g = await geom(page);
        const vis = { top: Math.max(g.f.y, 0), bottom: Math.min(g.f.y + g.f.h, vp.height), left: Math.max(g.f.x, 0), right: Math.min(g.f.x + g.f.w, vp.width) };
        const inside = ([x, y]) => x > vis.left + 1 && x < vis.right - 1 && y > vis.top + 1 && y < vis.bottom - 1;
        const rowsVis = Math.floor((vis.bottom - (g.d.y + PAD)) / g.bh) - 2;
        const row = (k) => { const pts = []; for (let c = 0; c < COLS; c++) { const q = cellXY(g, c, k); if (inside(q)) pts.push(q); } return pts; };
        const diag = (dx) => { const pts = []; for (let i = 0; i < COLS; i++) { const c = (i + dx) % COLS, k = Math.min(rowsVis, Math.round((i * rowsVis) / (COLS - 1))); const q = cellXY(g, c, k); if (inside(q)) pts.push(q); } return pts; };
        const res = { beadPx: [+g.bw.toFixed(2), +g.bh.toFixed(2)], rowCells: row(2).length, rowsVisible: rowsVis, tool: await setTool(page, 'Pencil') };
        const strokes = [];
        let k = 2, dx = 0;
        for (const colour of [0, 11]) {
          await pickColour(page, colour);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          for (let rep = 1; rep <= 3; rep++) {
            strokes.push({ name: `c${colour}_row${rep}`, ...(await stroke(page, row(k++), 16)) });
            strokes.push({ name: `c${colour}_diag${rep}`, ...(await stroke(page, diag((dx += 7)), 16)) });
          }
          strokes.push({ name: `c${colour}_burst`, ...(await stroke(page, row(k++), 0)) });
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        }
        await page.screenshot({ path: `${EVIDENCE_DIR}/n1-${STITCH}-${vp.width}.png` });
        res.strokes = strokes.length;
        res.worstFrameP95 = Math.max(...strokes.map((s) => s.frameWorkP95));
        res.worstHandlerP95 = Math.max(...strokes.map((s) => s.handlerP95));
        res.medianFrameP95 = pct(strokes.map((s) => s.frameWorkP95), 50);
        res.over16 = strokes.reduce((a, s) => a + s.over16, 0) + '/' + strokes.reduce((a, s) => a + s.frames, 0);
        res.strokeFullRedraws = strokes.reduce((a, s) => a + s.strokeFullRedraws, 0);
        res.perStroke = strokes.map((s) => `${s.name}: moves ${s.moves} h95 ${s.handlerP95} f95 ${s.frameWorkP95} fmax ${s.frameWorkMax} painted ${s.painted}`);
        await cdp.detach();
        await page.waitForTimeout(2500); // autosave
        out.pencil[vp.width] = res;
      }
    }

    // ── N2 fill ────────────────────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('fill')) {
      out.fill = {};
      for (const vp of VIEWPORTS) {
        out.step = 'fill ' + vp.width;
        await open(page, EMPTY_ID, vp);
        const cdp = await ctx.newCDPSession(page);
        const g = await geom(page);
        const res = { before: await summaryText(page), tool: await setTool(page, 'Fill') };
        await pickColour(page, 2);
        const [x, y] = cellXY(g, 5, 3);
        await page.mouse.move(x, y);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        res.fill = await timed(page, 'pointerdown', async () => { await page.mouse.down(); await page.mouse.up(); });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        res.after = await summaryText(page);
        await page.screenshot({ path: `${EVIDENCE_DIR}/n2-${STITCH}-${vp.width}.png` });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        res.undo = await timed(page, 'keydown', () => page.keyboard.press('Control+z'));
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        res.afterUndo = await summaryText(page);
        await cdp.detach();
        await page.waitForTimeout(2500);
        out.fill[vp.width] = res;
      }
    }

    // ── N3 zoomed-out scroll ───────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('scroll')) {
      out.scroll = {};
      for (const vp of VIEWPORTS) {
        out.step = 'scroll ' + vp.width;
        await open(page, BIG_ID, vp);
        const cdp = await ctx.newCDPSession(page);
        const res = { levels: {} };
        let g = await geom(page);
        // At 375 a 150 × 200 design fits without scrolling: zoom in step by step to the first level that scrolls.
        let zin = 0;
        while (g.f.maxTop <= 40 && zin < 8) { g = await zoomKey(page, '+', 1); zin++; }
        res.zoomInSteps = zin;
        for (let level = 0; level < 6 && g.f.maxTop > 40; level++) {
          const name = zin ? `in${zin - level}` : level === 0 ? 'fit' : `out${level}`;
          const L = { beadPx: [+g.bw.toFixed(2), +g.bh.toFixed(2)], maxTop: g.f.maxTop };
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          for (const kind of ['wheel', 'raf7', 'raf40']) L[kind] = await scrollRun(page, kind);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
          // Draw calls (not timed): counters on the prototype, one full redraw (viewport −1 px and back), one raf40 scroll.
          await page.evaluate(() => {
            const P = CanvasRenderingContext2D.prototype;
            window.__dc = { fillRect: 0, drawImage: 0, fill: 0 };
            for (const m of ['fillRect', 'drawImage', 'fill']) { if (!P['__o' + m]) P['__o' + m] = P[m]; P[m] = function (...a) { window.__dc[m]++; return P['__o' + m].apply(this, a); }; }
          });
          await page.evaluate(() => { window.__designerProbe.reset(); for (const k in window.__dc) window.__dc[k] = 0; });
          await page.setViewportSize({ width: vp.width - 1, height: vp.height });
          await page.waitForTimeout(500);
          const full = await page.evaluate(() => ({ dc: { ...window.__dc }, redraws: window.__designerProbe.summary().fullRedraws }));
          await page.setViewportSize(vp);
          await page.waitForTimeout(500);
          await page.evaluate(() => { window.__designerProbe.reset(); for (const k in window.__dc) window.__dc[k] = 0; });
          const sc = await scrollRun(page, 'raf40');
          const scDc = await page.evaluate(() => ({ ...window.__dc }));
          await page.evaluate(() => { const P = CanvasRenderingContext2D.prototype; for (const m of ['fillRect', 'drawImage', 'fill']) if (P['__o' + m]) P[m] = P['__o' + m]; });
          const per = (n, d) => (d ? Math.round(n / d) : null);
          L.drawCallsPerFullRedraw = { redraws: full.redraws, ...Object.fromEntries(Object.entries(full.dc).map(([k, v]) => [k, per(v, full.redraws)])) };
          L.drawCallsPerScrollFrame = { frames: sc.scrollFrames, ...Object.fromEntries(Object.entries(scDc).map(([k, v]) => [k, per(v, sc.scrollFrames)])) };
          L.worstP95 = Math.max(L.wheel.p95 ?? 0, L.raf7.p95 ?? 0, L.raf40.p95 ?? 0);
          if (level <= 1) await page.screenshot({ path: `${EVIDENCE_DIR}/n3-${STITCH}-${vp.width}-${name}.png` });
          res.levels[name] = L;
          g = await zoomKey(page, '-', 1);
        }
        res.worstP95 = Math.max(...Object.values(res.levels).map((l) => l.worstP95));
        await cdp.detach();
        out.scroll[vp.width] = res;
      }
    }

    // ── N4 pinch ───────────────────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('pinch')) {
      out.pinch = {};
      const vp = { width: 375, height: 812 };
      out.step = 'pinch';
      const tctx = await page.context().browser().newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
      try {
        await tctx.addCookies(await ctx.cookies()); // stays inside this function
        const p = await tctx.newPage();
        p.on('console', onConsole);
        p.on('pageerror', onPageError);
        p.on('response', onResponse);
        await open(p, BIG_ID, vp);
        const cdp = await tctx.newCDPSession(p);
        const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(({ id, x, y }) => ({ id, x, y, radiusX: 4, radiusY: 4, force: 1 })) });
        const g0 = await geom(p);
        const cx = g0.f.x + g0.f.w / 2, cy = g0.f.y + g0.f.h / 2;
        const maxDx = g0.f.w / 2 - 4, maxDy = g0.f.h / 2 - 4;
        const STEPS = 40;
        const at = (k) => { const t = Math.pow(k / STEPS, 2); const dx = 4 + (maxDx - 4) * t, dy = 6 + (maxDy - 6) * t; return [{ id: 1, x: cx - dx, y: cy - dy }, { id: 2, x: cx + dx, y: cy + dy }]; };
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await p.evaluate(() => {
          window.__designerProbe.reset();
          window.__long = [];
          new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask' });
        });
        await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel', transferMode: 'ReturnAsStream' });
        await p.evaluate(() => { window.__syncAt = performance.now(); });
        await touch('touchStart', [at(0)[0]]);
        await touch('touchStart', at(0));
        await p.waitForTimeout(34);
        for (let k = 1; k <= STEPS; k++) { await touch('touchMove', at(k)); await p.waitForTimeout(34); }
        await p.waitForTimeout(300);
        const mid = await geom(p);
        for (let k = STEPS - 1; k >= 0; k--) { await touch('touchMove', at(k)); await p.waitForTimeout(34); }
        await touch('touchEnd', at(0));
        await p.waitForTimeout(500);
        const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
        await cdp.send('Tracing.end');
        const { stream } = await done;
        let text = '';
        for (;;) { const c = await cdp.send('IO.read', { handle: stream, size: 1 << 20 }); text += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; }
        await cdp.send('IO.close', { handle: stream });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const side = await p.evaluate(() => ({ long: window.__long, probe: window.__designerProbe.summary(), vv: visualViewport.scale }));
        await p.screenshot({ path: `${EVIDENCE_DIR}/n4-${STITCH}-375.png` });
        const parsed = JSON.parse(text);
        const evs = parsed.traceEvents || parsed;
        const names = new Map(evs.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
        const busy = new Map();
        for (const e of evs) if (e.ph === 'X' && e.name === 'RunTask' && names.get(`${e.pid}:${e.tid}`) === 'CrRendererMain') busy.set(`${e.pid}:${e.tid}`, (busy.get(`${e.pid}:${e.tid}`) || 0) + e.dur);
        const main = [...busy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        const tasks = evs.filter((e) => e.ph === 'X' && e.name === 'RunTask' && `${e.pid}:${e.tid}` === main).map((e) => e.dur / 1000);
        out.pinch[375] = {
          zoomFactorReached: +(mid.bw / g0.bw).toFixed(1), beadPxFit: +g0.bw.toFixed(2), beadPxMax: +mid.bw.toFixed(1),
          longTasks: side.long.length, longestTask: side.long.length ? +Math.max(...side.long).toFixed(1) : 0,
          traceLongestTask: tasks.length ? +Math.max(...tasks).toFixed(1) : 0, traceTasksOver50: tasks.filter((d) => d > 50).length,
          zoomRedraws: side.probe.fullRedrawReasons, redrawP95: side.probe.fullRedrawP95, redrawMax: side.probe.fullRedrawMax, pageZoom: side.vv,
        };
        await cdp.detach();
      } finally {
        await tctx.close();
      }
    }
  } catch (e) {
    out.failedAt = out.step;
    out.failure = String(e).slice(0, 400);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    page.off('response', onResponse);
  }
  return out;
}
