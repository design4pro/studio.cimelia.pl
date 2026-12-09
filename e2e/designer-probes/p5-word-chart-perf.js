async (page) => {
  // P5 (docs/plans/beadbrush-parity-probes.md; plan beadbrush-parity-phase-3a §3.4, §3.8, G16; run log table N5).
  // Word chart of the 30 × 1 000 peyote seed (`wordPeyote`: every bead differs from its chart neighbours, 30 000
  // runs), production preview build, 4× CPU, at 1280 × 800 and 375 × 812.
  //
  // (1) Build: the app's own `wordChart` + `formatWordChart` + `stitchRules(...).chart('bottom-left')`, bundled and
  //     minified from the repo with esbuild (BUNDLE, the command below) and routed into the preview page, run on
  //     the same grid as the seed. 5 runs at 4× CPU; the table takes the slowest. (The production chunk is minified
  //     with no names, so it cannot be called on its own; the dialog open below includes the same build.)
  //       printf 'export { wordChart, formatWordChart } from "~/lib/beading/word-chart";\n
  //               export { stitchRules } from "~/lib/beading/stitches";\n' > e2e/evidence/3a-smoke/p5-entry.ts
  //       node_modules/.bin/esbuild e2e/evidence/3a-smoke/p5-entry.ts --bundle --minify --format=esm \
  //         --target=es2022 --alias:~=./app --outfile=e2e/evidence/3a-smoke/p5-bundle.js        (in studio/)
  // (2) Dialog open: a real click on "Word chart" (top bar at ≥ lg; the More menu item below lg), 4× CPU; the
  //     longest task from the click until the <pre> holds the text (PerformanceObserver longtask, plus a Chrome
  //     trace's longest top-level task so tasks under 50 ms show too), and click → text shown.
  // Also: the <pre> text size (UTF-8 KB), line count, and that it equals the bundle's text.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PREVIEW_PORT>';
  const LABEL = '<label>';
  const WORD_ID = '<WORD_PEYOTE_ID>'; // seed wordPeyote
  const BUNDLE = 'studio/e2e/evidence/3a-smoke/p5-bundle.js'; // relative to the workspace root, git-ignored
  const EVIDENCE_DIR = 'studio/e2e/evidence/<dir>';
  const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 375, height: 812 }];
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, WORD_ID, EVIDENCE_DIR].some((v) => v.includes('<'))) throw new Error('p5-word-chart-perf.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());
  await ctx.route(BASE + '/__p5/bundle.js', (r) => r.fulfill({ path: BUNDLE, contentType: 'text/javascript' }));

  const out = { errors: [], failedRequests: [] };
  page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 160)));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/__p5/')) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

  for (const vp of VIEWPORTS) {
    const R = (out[vp.width] = {});
    await page.setViewportSize(vp);
    await page.goto(`${BASE}/designs/${WORD_ID}`);
    if (!/Cimelia/.test(await page.title())) throw new Error('not Cimelia on ' + BASE);
    await page.waitForSelector('[data-grid-drawing]');
    await page.waitForTimeout(2000);
    const cdp = await ctx.newCDPSession(page);

    // (1) build
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    R.build = await page.evaluate(async () => {
      const m = await import('/__p5/bundle.js');
      const cells = new Int8Array(30000);
      for (let k = 0; k < 1000; k++) for (let c = 0; c < 30; c++) cells[k * 30 + c] = (c + 2 * k) % 3;
      const words = { row: (n) => `Row ${n}`, rows: (a, b) => `Rows ${a}–${b}`, strand: 'Strand', empty: 'empty' };
      const legend = ['A', 'B', 'C'].map((symbol, i) => ({ symbol, code: null, label: `W${i}`, count: 10000 }));
      const ms = [];
      let text = '';
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const rules = m.stitchRules({ stitch: 'peyote', cols: 30, rows: 1000 });
        const lines = m.wordChart(rules.chart('bottom-left'), cells, ['A', 'B', 'C']);
        text = m.formatWordChart({ title: 'E2E word chart 30x1000', legend, lines }, words);
        ms.push(+(performance.now() - t0).toFixed(1));
      }
      return { ms, max: Math.max(...ms), lines: text.split('\n').length - 1, kb: +(new TextEncoder().encode(text).length / 1024).toFixed(1) };
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    // (2) dialog open
    const opener = vp.width >= 1024 ? 'bar' : 'menu';
    if (opener === 'menu') {
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Word chart' }).waitFor();
    }
    await page.evaluate(() => {
      window.__lt = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask' });
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,toplevel', transferMode: 'ReturnAsStream' });
    const t0 = Date.now();
    if (opener === 'bar') await page.getByRole('button', { name: 'Word chart', exact: true }).click();
    else await page.getByRole('menuitem', { name: 'Word chart' }).click();
    await page.waitForFunction(() => (document.querySelector('[role=dialog] pre')?.textContent.length ?? 0) > 1000, null, { timeout: 30000 });
    R.clickToTextMs = Date.now() - t0;
    await page.waitForTimeout(1500);
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    const { stream } = await done;
    let text = '';
    for (;;) { const c = await cdp.send('IO.read', { handle: stream, size: 1 << 20 }); text += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; }
    await cdp.send('IO.close', { handle: stream });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const parsed = JSON.parse(text);
    const evs = parsed.traceEvents || parsed;
    const names = new Map(evs.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
    const busy = new Map();
    for (const e of evs) if (e.ph === 'X' && e.name === 'RunTask' && names.get(`${e.pid}:${e.tid}`) === 'CrRendererMain') busy.set(`${e.pid}:${e.tid}`, (busy.get(`${e.pid}:${e.tid}`) || 0) + e.dur);
    const main = [...busy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const tasks = evs.filter((e) => e.ph === 'X' && e.name === 'RunTask' && `${e.pid}:${e.tid}` === main).map((e) => e.dur / 1000).sort((a, b) => b - a);
    const pageSide = await page.evaluate(() => {
      const pre = document.querySelector('[role=dialog] pre');
      const t = pre.textContent;
      return { lt: window.__lt, kb: +(new TextEncoder().encode(t).length / 1024).toFixed(1), lines: t.split('\n').length - 1, first: t.split('\n').slice(0, 6), preClient: [pre.clientWidth, pre.scrollWidth], dlgRight: document.querySelector('[role=dialog]').getBoundingClientRect().right };
    });
    R.opener = opener;
    R.longTasks = pageSide.lt.map((d) => +d.toFixed(0));
    R.longestTask = pageSide.lt.length ? +Math.max(...pageSide.lt).toFixed(1) : '<50 (none reported)';
    R.traceTop3 = tasks.slice(0, 3).map((d) => +d.toFixed(1));
    R.textKB = pageSide.kb;
    R.textLines = pageSide.lines;
    R.firstLines = pageSide.first;
    R.pre = pageSide.preClient;
    R.dialogRight = pageSide.dlgRight;
    R.sameLineCountAsBundle = pageSide.lines === R.build.lines;
    await page.screenshot({ path: `${EVIDENCE_DIR}/n5-${vp.width}.png` });
    await page.keyboard.press('Escape');
    await cdp.detach();
  }
  return out;
}
