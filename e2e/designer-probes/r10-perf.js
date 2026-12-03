async (page) => {
  // Probe R10 (plan bead-designer-phase-2-designer §8, step 2a.0b). Run with Playwright MCP
  // browser_run_code_unsafe (filename) against the dev server set as BASE below, with a signed-in session.
  // Every stroke paints cells that are not yet that colour (a fresh row / diagonal per run), so each
  // pointermove really changes the grid. Colour 0 is the background (~48 % of cells, worst case);
  // colour 11 (Plum) is a minor colour (best case).
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  const BASE = 'http://localhost:<PORT>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<')) throw new Error('r10-perf.js: set BASE at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const URL = `${BASE}/designs/probe-150x200?probe=1`;
  const out = {};
  for (const vp of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(vp);
    await page.goto(URL);
    await page.waitForFunction(() => window.__designerProbe && document.querySelector('svg[aria-label^="Bead grid"]'));
    await page.waitForTimeout(1500); // hydration + fit-to-width
    const cdp = await page.context().newCDPSession(page);
    const svg = page.locator('svg[aria-label^="Bead grid"]');
    const box = await svg.boundingBox();
    const cw = box.width / 150, ch = box.height / 200;
    const vis = { top: Math.max(box.y, 0), bottom: Math.min(box.y + box.height, vp.height), left: Math.max(box.x, 0), right: Math.min(box.x + box.width, vp.width) };
    const res = { viewport: vp, box, cellPx: [+cw.toFixed(2), +ch.toFixed(2)] };
    const pickColour = async (i) => {
      // Palette swatches are role=radio in palette order (first group = desktop/visible palette).
      await page.evaluate((i) => {
        // At 375 px the palette lives in a closed sheet; a DOM click still selects the colour.
        const radios = [...document.querySelectorAll('[role=radio]')].filter((r) => r.closest('[aria-label="Palette"]'));
        radios[i].click();
      }, i);
      await page.waitForTimeout(200);
    };
    const stroke = async (pts, pace) => {
      await page.evaluate(() => window.__designerProbe.reset());
      await page.mouse.move(pts[0][0], pts[0][1]);
      await page.mouse.down();
      for (const [x, y] of pts.slice(1)) { await page.mouse.move(x, y); if (pace) await page.waitForTimeout(pace); }
      await page.mouse.up();
      await page.waitForTimeout(600);
      const s = await page.evaluate(() => window.__designerProbe.summary());
      s.cellsRebuiltPerMove = s.moves ? Math.round(s.painted / s.moves) : 0;
      return s;
    };
    const row = (r) => { const y = box.y + ch * (r + 0.5); const pts = []; for (let c = 0; c < 150; c++) { const x = box.x + cw * (c + 0.5); if (x > vis.left + 1 && x < vis.right - 1) pts.push([x, y]); } return pts; };
    const diag = (dx) => { const pts = []; const rowsVis = Math.floor((vis.bottom - box.y) / ch) - 2; for (let i = 0; i < 150; i++) { const c = (i + dx) % 150, r = Math.min(rowsVis, Math.round(i * rowsVis / 149)); const x = box.x + cw * (c + 0.5); if (x > vis.left + 1 && x < vis.right - 1) pts.push([x, box.y + ch * (r + 0.5)]); } return pts; };
    let r = 2, dx = 0;
    for (const [label, colour] of [['bg', 0], ['plum', 11]]) {
      await pickColour(colour);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      for (let rep = 1; rep <= 3; rep++) {
        res[`${label}_x4_row_${rep}`] = await stroke(row(r++), 16);
        res[`${label}_x4_diag_${rep}`] = await stroke(diag(dx += 7), 16);
      }
      res[`${label}_x4_row_burst`] = await stroke(row(r++), 0);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      res[`${label}_x1_row`] = await stroke(row(r++), 16);
    }
    res.rowCells = row(0).length;
    await cdp.detach();
    await page.waitForTimeout(2500); // let the fake autosave clear `dirty`, so no beforeunload dialog on the next goto
    out[vp.width] = res;
  }
  // Compact table: handler p50/p95/max, frame work p95, frames over 16 ms, cells rebuilt per move.
  const table = {};
  for (const [w, res] of Object.entries(out)) for (const [k, s] of Object.entries(res)) if (s && s.moves !== undefined) table[`${w}:${k}`] = `moves ${s.moves} | handler p50 ${s.handlerP50} p95 ${s.handlerP95} max ${s.handlerMax} | render p95 ${s.renderP95} | frame p95 ${s.frameWorkP95} max ${s.frameWorkMax} | >16ms ${s.over16}/${s.frames} | cells/move ${s.cellsRebuiltPerMove}`;
  return { meta: Object.fromEntries(Object.entries(out).map(([w, r]) => [w, { box: r.box, cellPx: r.cellPx, rowCells: r.rowCells }])), table, ua: await page.evaluate(() => navigator.userAgent) };
}
