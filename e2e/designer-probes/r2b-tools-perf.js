async (page) => {
  // Step 2b.7 speed gate (plan bead-designer-phase-2-designer rev 5, §4 2b.7, §5 B17–B19, §6 tables N2–N4).
  // Run with Playwright MCP `browser_run_code_unsafe` (filename = this file) against a PRODUCTION build
  // (`pnpm --dir studio build`, then `pnpm --dir studio exec vite preview --port <N> --strictPort`), in the browser
  // context that `e2e/designer-login.js` (or the preview sign-up in the run log) created and tagged LABEL.
  //
  // PART 'shapes'  (B17, N2): rect and line dragged corner to corner over the whole 150 × 200 grid (zoomed out so
  //                 all of it is on screen), 4× CPU. Probe numbers: pointer-move handler p95, handler + render per
  //                 frame p95, full redraws during the drag. Each drag is undone after.
  // PART 'oneshot' (B18, N3): on the EMPTY 150 × 200 design, 4× CPU, time from the input event (event.timeStamp)
  //                 to the end of the first frame painted after it (rAF, then a posted message = after paint):
  //                 fill the whole empty grid, undo; gradient over all rows (press, one move, release: the worst
  //                 of the three); paste 100 full rows (rows 0–99 onto 100–199, ⌘V), undo; repeat row 0 199 times,
  //                 undo; resize −100 rows and +100 rows (150 × 200 is already MAX_CELLS = 30 000, so "+100 rows"
  //                 is measured from 150 × 100 back to 150 × 200), undo; finally undo the gradient. Every undo is
  //                 timed. The grid ends empty again, so the next viewport starts from the same state.
  // PART 'pinch'   (B19, N4): touch context (isMobile, hasTouch), 4× CPU, two CDP touch points pinch from fit to
  //                 the largest zoom (64 px/mm) and back. Frame work per animation frame comes from a Chrome trace:
  //                 the main thread's busy time (top-level RunTask) inside each rAF-to-rAF interval. Also the
  //                 longest long task (PerformanceObserver), rAF intervals and the probe's zoom redraws.
  //
  // Nothing is written except screenshots in EVIDENCE_DIR. The session never leaves the browser: the touch context
  // gets the cookies copied inside this function (never returned).
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const LABEL = '<label>'; // the signed-in context
  const BIG_ID = '<BIG_DESIGN_ID>'; // seed mode 'big'
  const EMPTY_ID = '<BIG_EMPTY_DESIGN_ID>'; // seed mode 'bigEmpty'
  const EVIDENCE_DIR = 'studio/e2e/evidence/<YYYY-MM-DD>'; // relative to the MCP's workspace root, git-ignored
  const PARTS = ['shapes', 'oneshot', 'pinch'];
  const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }]; // shapes and oneshot
  const PINCH_VIEWPORTS = [{ width: 375, height: 812 }, { width: 768, height: 1024 }];
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, BIG_ID, EMPTY_ID, EVIDENCE_DIR].some((v) => v.includes('<'))) throw new Error('r2b-tools-perf.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());

  const COLS = 150, PAD = 24;
  const out = { errors: [], failedRequests: [] };
  const onConsole = (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); };
  const onPageError = (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 160));
  const onResponse = (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); };
  const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1); };

  // ── shared page helpers ────────────────────────────────────────────────────────────────────────────
  const open = async (p, id, vp) => {
    await p.setViewportSize(vp);
    await p.goto(`${BASE}/designs/${id}?probe=1`);
    if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
    await p.waitForFunction(() => window.__designerProbe && document.querySelector('canvas[role=img]') && document.querySelector('[data-grid-drawing]'));
    await p.waitForTimeout(1500);
  };
  const geom = (p) => p.evaluate(({ PAD }) => {
    const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
    const f = document.querySelector('[role=region][tabindex="0"]');
    const fr = f.getBoundingClientRect();
    const label = document.querySelector('canvas[role=img]').getAttribute('aria-label');
    const m = label.match(/(\d+)\D+(\d+)/);
    const cols = +m[1], rows = +m[2];
    return { d: { x: d.x, y: d.y, w: d.width, h: d.height }, f: { x: fr.x, y: fr.y, w: f.clientWidth, h: f.clientHeight }, cols, rows, cw: (d.width - 2 * PAD) / cols, ch: (d.height - 2 * PAD) / rows };
  }, { PAD });
  const cellXY = (g, c, r) => [g.d.x + PAD + g.cw * (c + 0.5), g.d.y + PAD + g.ch * (r + 0.5)];
  const allVisible = (g) => g.d.y + PAD >= g.f.y - 0.5 && g.d.y + g.d.h - PAD <= g.f.y + g.f.h + 0.5 && g.d.x + PAD >= g.f.x - 0.5 && g.d.x + g.d.w - PAD <= g.f.x + g.f.w + 0.5;
  const zoomOutFully = async (p) => {
    await p.evaluate(() => document.querySelector('[role=region][tabindex="0"]').focus());
    for (let i = 0; i < 14; i++) { await p.keyboard.press('-'); await p.waitForTimeout(60); }
    await p.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = 0; f.scrollLeft = 0; });
    await p.waitForTimeout(500);
    return geom(p);
  };
  const clickLabel = (p, label) => p.evaluate((label) => {
    const el = [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === label);
    if (!el) return false;
    el.click();
    return true;
  }, label);
  // Tools by their button label (rail at lg, the "More tools" menu below lg).
  const setTool = async (p, label) => {
    if (await clickLabel(p, label)) { await p.waitForTimeout(150); return; }
    await clickLabel(p, 'More tools');
    await p.waitForTimeout(300);
    const ok = await p.evaluate((label) => {
      const el = [...document.querySelectorAll('[role=menuitem],[role=menuitemradio],[role=menuitemcheckbox],button,[role=radio]')].find((e) => (e.getAttribute('aria-label') || e.textContent.trim()) === label);
      if (!el) return false;
      el.click();
      return true;
    }, label);
    if (!ok) throw new Error(`tool ${label} not found`);
    await p.keyboard.press('Escape').catch(() => {});
    await p.waitForTimeout(200);
  };
  const pickColour = (p, i) => p.evaluate((i) => {
    // The palette is the <ul> radiogroup (the tool groups are radiogroups too, with 11 radios since 2b).
    const group = document.querySelector('ul[role=radiogroup]');
    group.querySelectorAll('[role=radio]')[i].click();
  }, i);
  const undoKey = 'Control+z';
  const summary = (p) => p.evaluate(() => window.__designerProbe.summary());
  const drag = async (p, pts, pace = 16) => {
    await p.mouse.move(pts[0][0], pts[0][1]);
    await p.mouse.down();
    for (const [x, y] of pts.slice(1)) { await p.mouse.move(x, y); if (pace) await p.waitForTimeout(pace); }
    await p.mouse.up();
  };
  const selectRows = async (p, r0, r1) => {
    await setTool(p, 'Select rows');
    const g = await geom(p);
    const a = cellXY(g, 5, r0), b = cellXY(g, 5, r1);
    await p.mouse.move(a[0], a[1]); await p.mouse.down();
    if (r1 !== r0) await p.mouse.move(b[0], b[1], { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(200);
    return p.evaluate(() => document.querySelector('[aria-label="Selection"]')?.textContent.trim().slice(0, 40) ?? null);
  };
  const waitSaved = async (p) => { await p.waitForTimeout(2500); };

  // One timed input: event.timeStamp → end of the first frame painted after it. Also the long tasks seen from
  // the input to 1.5 s later (the deferred stats and the autosave land there), and what the canvas probe saw.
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
      return { ms: +window.__m.ms.toFixed(1), longTasks: window.__lt.map((d) => +d.toFixed(0)), painted: s.painted, fullRedraws: s.fullRedrawReasons, size: document.querySelector('canvas[role=img]').getAttribute('aria-label') };
    });
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  page.on('crash', () => out.errors.push('PAGE CRASHED at ' + out.step));
  page.on('close', () => out.errors.push('page closed at ' + out.step));
  try {
    // ── B17 shapes ─────────────────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('shapes')) {
      out.shapes = {};
      for (const vp of VIEWPORTS) {
        await open(page, BIG_ID, vp);
        const cdp = await ctx.newCDPSession(page);
        const g = await zoomOutFully(page);
        const res = { allVisible: allVisible(g), cellPx: [+g.cw.toFixed(2), +g.ch.toFixed(2)] };
        await pickColour(page, 11);
        for (const [label, key] of [['rect', 'Rectangle'], ['line', 'Line']]) {
          await setTool(page, key);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          // Corner to corner in 75 moves (2 columns per move), ~16 ms apart.
          const pts = [];
          for (let k = 0; k <= 75; k++) pts.push(cellXY(g, Math.min(COLS - 1, 2 * k), Math.min(g.rows - 1, Math.round((k * (g.rows - 1)) / 75))));
          await page.evaluate(() => window.__designerProbe.reset());
          await drag(page, pts, 16);
          await page.waitForTimeout(600);
          const s = await summary(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
          await page.screenshot({ path: `${EVIDENCE_DIR}/2b7-shape-${label}-${vp.width}.png` });
          res[label] = { moves: s.moves, frames: s.frames, handlerP50: s.handlerP50, handlerP95: s.handlerP95, handlerMax: s.handlerMax, frameWorkP50: s.frameWorkP50, frameWorkP95: s.frameWorkP95, frameWorkMax: s.frameWorkMax, over16: s.over16, strokeFullRedraws: s.strokeFullRedraws, fullRedrawReasons: s.fullRedrawReasons, painted: s.painted };
          await page.keyboard.press(undoKey);
          await page.waitForTimeout(300);
        }
        await cdp.detach();
        await waitSaved(page);
        out.shapes[vp.width] = res;
      }
    }

    // ── B18 one-shot tools ─────────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('oneshot')) {
      out.oneshot = {};
      if (page.isClosed()) page = await ctx.newPage();
      for (const vp of VIEWPORTS) {
        out.step = `oneshot open ${vp.width}`;
        await open(page, EMPTY_ID, vp);
        const cdp = await ctx.newCDPSession(page);
        let g = await zoomOutFully(page);
        const res = { allVisible: allVisible(g), cellPx: [+g.cw.toFixed(2), +g.ch.toFixed(2)], startSize: g.cols + 'x' + g.rows };
        out.oneshot[vp.width] = res; // filled in as it goes, so a failure still returns the numbers so far
        const x4 = () => cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const x1 = () => cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const undo = async (name) => { await x4(); res['undo_' + name] = await timed(page, 'keydown', () => page.keyboard.press(undoKey)); await x1(); };

        out.step = `oneshot fill ${vp.width}`;
        // Fill the whole empty grid.
        await setTool(page, 'Fill');
        await pickColour(page, 2);
        let [x, y] = cellXY(g, 70, 100);
        await page.mouse.move(x, y);
        await x4();
        res.fill = await timed(page, 'pointerdown', async () => { await page.mouse.down(); await page.mouse.up(); });
        await x1();
        await page.screenshot({ path: `${EVIDENCE_DIR}/2b7-fill-${vp.width}.png` });
        await undo('fill');

        out.step = `oneshot gradient ${vp.width}`;
        // Gradient over all rows: press on row 0, one move to the last row, release.
        await setTool(page, 'Gradient');
        res.color2Before = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Second colour"]')].map((e) => e.getAttribute('aria-label')));
        if (!res.color2Before.some((l) => l.includes(':'))) {
          await clickLabel(page, 'Second colour');
          await page.waitForTimeout(300);
          await page.evaluate(() => { const grp = [...document.querySelectorAll('[role=radiogroup][aria-label="Second colour"]')].pop(); grp.querySelectorAll('[role=radio]')[5].click(); });
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(300);
        }
        await pickColour(page, 2);
        const a = cellXY(g, 70, 0), b = cellXY(g, 70, g.rows - 1);
        await page.mouse.move(a[0], a[1]);
        await x4();
        res.gradient_down = await timed(page, 'pointerdown', () => page.mouse.down());
        res.gradient_move = await timed(page, 'pointermove', () => page.mouse.move(b[0], b[1]));
        res.gradient_up = await timed(page, 'pointerup', () => page.mouse.up());
        await x1();
        await page.screenshot({ path: `${EVIDENCE_DIR}/2b7-gradient-${vp.width}.png` });

        out.step = `oneshot paste ${vp.width}`;
        // Paste 100 full rows: copy rows 0–99, select row 100, ⌘V.
        res.sel1 = await selectRows(page, 0, 99);
        await page.keyboard.press('Control+c');
        res.sel2 = await selectRows(page, 100, 100);
        await x4();
        res.paste = await timed(page, 'keydown', () => page.keyboard.press('Control+v'));
        await x1();
        await page.screenshot({ path: `${EVIDENCE_DIR}/2b7-paste-${vp.width}.png` });
        await undo('paste');

        out.step = `oneshot repeat ${vp.width}`;
        // Repeat row 0 199 times (fills every row below it).
        res.sel3 = await selectRows(page, 0, 0);
        await clickLabel(page, 'Repeat');
        await page.waitForTimeout(300);
        const input = page.locator('[data-slot=popover-content] input, [role=dialog] input').last();
        await input.fill('199');
        await x4();
        res.repeat = await timed(page, 'keydown', () => input.press('Enter'));
        await x1();
        await page.screenshot({ path: `${EVIDENCE_DIR}/2b7-repeat-${vp.width}.png` });
        await undo('repeat');
        await page.keyboard.press('Escape'); // clear the selection
        await page.waitForTimeout(200);

        out.step = `oneshot resize ${vp.width}`;
        // Resize: −100 rows at the bottom, then +100 rows at the bottom (150 × 100 → 150 × 200).
        const resize = async (change, n) => {
          // A real click: the Radix menu opens on pointerdown, which a DOM click() does not send.
          await page.getByRole('button', { name: 'More actions' }).click();
          await page.getByRole('menuitem', { name: 'Resize grid' }).click();
          const dlg = page.getByRole('dialog');
          await dlg.waitFor();
          await dlg.getByRole('radio', { name: 'Bottom' }).click();
          await dlg.getByRole('radio', { name: change === 'add' ? 'Add' : 'Remove' }).click();
          const count = dlg.locator('input[inputmode=numeric]');
          await count.fill(String(n));
          await x4();
          const r = await timed(page, 'keydown', () => count.press('Enter'));
          await x1();
          return r;
        };
        res.resize_minus100 = await resize('remove', 100);
        res.resize_plus100 = await resize('add', 100);
        await page.screenshot({ path: `${EVIDENCE_DIR}/2b7-resize-${vp.width}.png` });
        await undo('resize_plus100');
        await undo('resize_minus100');
        await undo('gradient');
        g = await geom(page);
        res.endSize = g.cols + 'x' + g.rows;
        res.endSummary = await page.evaluate(() => document.getElementById(document.querySelector('canvas[role=img]').getAttribute('aria-describedby'))?.textContent);
        await cdp.detach();
        await waitSaved(page);
        out.oneshot[vp.width] = res;
      }
    }

    // ── B19 pinch ──────────────────────────────────────────────────────────────────────────────────────
    if (PARTS.includes('pinch')) {
      out.pinch = {};
      for (const vp of PINCH_VIEWPORTS) {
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
          // Spread from 10 px apart to almost the frame's diagonal (≥ 64 / fit), then back.
          const maxDx = g0.f.w / 2 - 4, maxDy = g0.f.h / 2 - 4;
          const STEPS = 40;
          const at = (k) => { const t = Math.pow(k / STEPS, 2); const dx = 4 + (maxDx - 4) * t, dy = 6 + (maxDy - 6) * t; return [{ id: 1, x: cx - dx, y: cy - dy }, { id: 2, x: cx + dx, y: cy + dy }]; };
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          await p.evaluate(() => {
            window.__designerProbe.reset();
            window.__raf = []; window.__long = []; window.__rafOn = true;
            new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: 'longtask' });
            const tick = (t) => { window.__raf.push(t); if (window.__rafOn) requestAnimationFrame(tick); };
            requestAnimationFrame(tick);
            performance.mark('r2b-pinch-start');
            window.__markAt = performance.now();
          });
          await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel,blink.user_timing', transferMode: 'ReturnAsStream' });
          await p.evaluate(() => { performance.mark('r2b-trace-sync'); window.__syncAt = performance.now(); });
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
          const pageSide = await p.evaluate(() => { window.__rafOn = false; return { raf: window.__raf, long: window.__long, syncAt: window.__syncAt, probe: window.__designerProbe.summary(), vv: visualViewport.scale }; });
          await p.screenshot({ path: `${EVIDENCE_DIR}/2b7-pinch-end-${vp.width}.png` });
          const end = await geom(p);

          // Trace: renderer main thread = the thread named CrRendererMain that carries our sync mark.
          const evs = (JSON.parse(text).traceEvents || JSON.parse(text));
          const sync = evs.find((e) => e.name === 'r2b-trace-sync');
          const names = new Map(evs.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
          let main = sync ? `${sync.pid}:${sync.tid}` : null;
          if (!main || names.get(main) !== 'CrRendererMain') {
            // performance.mark may be emitted on the main thread anyway; fall back to the busiest CrRendererMain.
            const busy = new Map();
            for (const e of evs) if (e.ph === 'X' && e.name === 'RunTask' && names.get(`${e.pid}:${e.tid}`) === 'CrRendererMain') busy.set(`${e.pid}:${e.tid}`, (busy.get(`${e.pid}:${e.tid}`) || 0) + e.dur);
            main = [...busy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
          }
          const tasks = evs.filter((e) => e.ph === 'X' && e.name === 'RunTask' && `${e.pid}:${e.tid}` === main).map((e) => [e.ts / 1000, (e.ts + e.dur) / 1000]).sort((a, b) => a[0] - b[0]);
          // performance.now() → trace ms: the sync mark's trace time minus its performance.now().
          const off = sync ? sync.ts / 1000 - pageSide.syncAt : null;
          const rafT = pageSide.raf.filter((t) => t >= pageSide.syncAt).map((t) => t + off);
          const work = [];
          for (let i = 1; i < rafT.length; i++) {
            const [s, e] = [rafT[i - 1], rafT[i]];
            let busy = 0;
            for (const [a, b] of tasks) { if (b <= s) continue; if (a >= e) break; busy += Math.min(b, e) - Math.max(a, s); }
            work.push(busy);
          }
          const intervals = [];
          for (let i = 1; i < pageSide.raf.length; i++) if (pageSide.raf[i] >= pageSide.syncAt) intervals.push(pageSide.raf[i] - pageSide.raf[i - 1]);
          out.pinch[vp.width] = {
            fitDrawingW: Math.round(g0.d.w), midDrawingW: Math.round(mid.d.w), endDrawingW: Math.round(end.d.w), zoomFactorReached: +(mid.cw / g0.cw).toFixed(1), cellPxAtMax: +mid.cw.toFixed(1),
            traceThread: main ? names.get(main) : null, traceSync: !!sync,
            frames: work.length, frameWorkP50: pct(work, 50), frameWorkP95: pct(work, 95), frameWorkMax: pct(work, 100), framesOver16: work.filter((w) => w > 16).length,
            rafIntervalP95: pct(intervals, 95), rafIntervalMax: pct(intervals, 100), rafOver20: intervals.filter((d) => d > 20).length,
            longTasks: pageSide.long.length, longestTask: pageSide.long.length ? +Math.max(...pageSide.long).toFixed(1) : 0,
            // The longtask observer only reports tasks over 50 ms; the trace gives the longest top-level task itself
            // (inside the pinch window), so a task of exactly 50 ms is visible too.
            traceLongestTask: (() => { const s0 = rafT[0] ?? -Infinity; const d = tasks.filter(([a]) => a >= s0).map(([a, b]) => b - a); return d.length ? +Math.max(...d).toFixed(1) : 0; })(),
            traceTasksOver50: tasks.filter(([a, b]) => a >= (rafT[0] ?? -Infinity) && b - a > 50).length,
            zoomRedraws: pageSide.probe.fullRedrawReasons, redrawP95: pageSide.probe.fullRedrawP95, redrawMax: pageSide.probe.fullRedrawMax, painted: pageSide.probe.painted, pageZoom: pageSide.vv,
          };
          await cdp.detach();
        } finally {
          await tctx.close();
        }
      }
    }
  } catch (e) {
    // Return what was measured so far, and where it stopped.
    out.failedAt = out.step;
    out.failure = String(e).slice(0, 300);
    return out;
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    page.off('response', onResponse);
  }
  out.ua = await page.evaluate(() => navigator.userAgent.match(/(Headless)?Chrome\/[\d.]+/)?.[0]);
  return out;
}
