async (page) => {
  // N3 re-measure after the 3a fixes (run log e2e/designer-3a.smoke.md, row 15 / N3; plan beadbrush-parity-phase-3a
  // §5 G16, §7 "Performance"; probe P3). The 3a.9 run (p3a-perf.js PART scroll) saw p95 > 16 ms in 1 of 3 runs per
  // stitch, and the runs that went over had 2–8 scroll frames, so p95 was the max of a handful of frames.
  //
  // Here every run is long enough for a real p95: it keeps scrolling (down, and back up at the end) until the
  // designer probe (`?probe=1`, window.__designerProbe) has counted at least MIN_FRAMES scroll frames. RUNS runs per
  // kind, 4× CPU through CDP while scrolling, same zoom level as 3a.9 (peyote: fit; brick: the first zoom-in step
  // that scrolls, since its fit does not scroll at 1280). Kinds: 'wheel' (40 px mouse-wheel ticks, the kind that
  // went over in 3a.9) and 'raf40' (scrollTop += 40 per animation frame).
  //
  // Run with run-node.cjs after e2e/designer-login.js (PREVIEW = true) seeded bigPeyote / bigBrick. Numbers only;
  // one screenshot to EVIDENCE_DIR.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const LABEL = '<label>';
  const STITCH = '<peyote|brick>';
  const BIG_ID = '<BIG_DESIGN_ID>'; // seed bigPeyote / bigBrick
  const EVIDENCE_DIR = 'studio/e2e/evidence/<dir>'; // relative to the workspace root, git-ignored
  const RUNS = 5;
  const MIN_FRAMES = 60;
  const KINDS = ['wheel', 'raf40'];
  const VIEWPORT = { width: 1280, height: 800 };
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, STITCH, BIG_ID, EVIDENCE_DIR].some((v) => v.includes('<'))) throw new Error('p3a-n3-scroll.js: fill the SET ME block first');
  if (!['peyote', 'brick'].includes(STITCH)) throw new Error('STITCH must be peyote or brick');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || /:5173$/.test(BASE)) throw new Error('BASE must be a local origin, never :5173');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());

  const out = { stitch: STITCH, viewport: VIEWPORT.width, errors: [], failedRequests: [] };
  const onConsole = (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); };
  const onPageError = (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 160));
  const onResponse = (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); };
  const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : +((s[m - 1] + s[m]) / 2).toFixed(1); };
  const frame = () => page.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); return { top: f.scrollTop, max: f.scrollHeight - f.clientHeight }; });

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  try {
    await page.setViewportSize(VIEWPORT);
    await page.goto(`${BASE}/designs/${BIG_ID}?probe=1`);
    if (!/Cimelia/.test(await page.title())) throw new Error('not Cimelia on ' + BASE);
    await page.waitForFunction(() => window.__designerProbe && document.querySelector('canvas[role=img]') && document.querySelector('[data-grid-drawing]'));
    await page.waitForTimeout(1500);
    let zin = 0;
    while ((await frame()).max <= 40 && zin < 8) {
      await page.evaluate(() => document.querySelector('[role=region][tabindex="0"]').focus());
      await page.keyboard.press('+');
      await page.waitForTimeout(400);
      zin++;
    }
    out.level = zin ? `in${zin}` : 'fit';
    out.maxTop = (await frame()).max;
    out.beadPx = await page.evaluate(() => {
      const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
      return [+((d.width - 48) / 150).toFixed(2), +((d.height - 48) / 200).toFixed(2)];
    });
    const f = await page.evaluate(() => { const r = document.querySelector('[role=region][tabindex="0"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const cdp = await ctx.newCDPSession(page);
    out.runs = {};
    for (const kind of KINDS) {
      out.runs[kind] = [];
      for (let run = 1; run <= RUNS; run++) {
        await page.evaluate(() => { const f = document.querySelector('[role=region][tabindex="0"]'); f.scrollTop = 0; f.scrollLeft = 0; });
        await page.waitForTimeout(400);
        await page.evaluate(() => window.__designerProbe.reset());
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        let dir = 1;
        let ticks = 0;
        const frames = () => page.evaluate(() => window.__designerProbe.summary().scrollFrames);
        if (kind === 'wheel') {
          await page.mouse.move(f.x, f.y);
          while (ticks < 2000) {
            await page.mouse.wheel(0, 40 * dir);
            await page.waitForTimeout(16);
            ticks++;
            if (ticks % 10 === 0) {
              const s = await frame();
              if (dir > 0 && s.top >= s.max - 1) dir = -1;
              else if (dir < 0 && s.top <= 1) dir = 1;
              if ((await frames()) >= MIN_FRAMES) break;
            }
          }
        } else {
          while (ticks < 40 && (await frames()) < MIN_FRAMES) {
            await page.evaluate((MIN) => new Promise((done) => {
              const f = document.querySelector('[role=region][tabindex="0"]');
              const down = f.scrollTop < 1;
              let n = 0;
              const tick = () => {
                f.scrollTop += down ? 40 : -40;
                n++;
                const end = down ? f.scrollTop >= f.scrollHeight - f.clientHeight - 1 : f.scrollTop <= 1;
                if (end || n > 4 * MIN) done(); else requestAnimationFrame(tick);
              };
              requestAnimationFrame(tick);
            }), MIN_FRAMES);
            await page.waitForTimeout(200);
            ticks++;
          }
        }
        await page.waitForTimeout(600);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        const s = await page.evaluate(() => window.__designerProbe.summary());
        out.runs[kind].push({ run, frames: s.scrollFrames, p50: s.scrollWorkP50, p95: s.scrollWorkP95, max: s.scrollWorkMax, over16: s.scrollOver16, fullRedraws: s.fullRedrawReasons, inputs: ticks });
      }
    }
    await cdp.detach();
    await page.screenshot({ path: `${EVIDENCE_DIR}/n3-${STITCH}-1280-${out.level}-rerun.png` });
    out.summary = Object.fromEntries(KINDS.map((k) => {
      const p = out.runs[k].map((r) => r.p95);
      return [k, { p95s: p, median: median(p), worst: Math.max(...p), minFrames: Math.min(...out.runs[k].map((r) => r.frames)) }];
    }));
  } catch (e) {
    out.failure = String(e).slice(0, 400);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    page.off('response', onResponse);
  }
  return out;
}
