async (page) => {
  // Probe R11 (plan bead-designer-phase-2-designer §8, step 2a.0b): one-finger touch drag on the grid
  // (touch-action: none + setPointerCapture) paints and does not scroll; the same drag on an area
  // without touch-none (canvas padding inside the same scroller) scrolls. Chrome touch emulation via
  // CDP; touches are sent with Input.dispatchTouchEvent, so they go through Chrome's gesture pipeline.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  const BASE = 'http://localhost:<PORT>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<')) throw new Error('r11-touch.js: set BASE at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const URL = `${BASE}/designs/probe-150x200?probe=1`;
  await page.setViewportSize({ width: 375, height: 812 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 3, mobile: true });
  await page.goto(URL);
  await page.waitForFunction(() => window.__designerProbe && document.querySelector('svg[aria-label^="Bead grid"]'));
  await page.waitForTimeout(1500);
  // Zoom in so the canvas scroller overflows both ways (otherwise there is nothing to scroll).
  for (let i = 0; i < 3; i++) await page.evaluate(() => [...document.querySelectorAll('button[aria-label="Zoom in"]')].find((b) => b.offsetParent)?.click());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    window.__r11 = [];
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'gotpointercapture', 'lostpointercapture'])
      document.addEventListener(t, (e) => window.__r11.push({ t, type: e.pointerType, coalesced: e.getCoalescedEvents ? e.getCoalescedEvents().length : 'n/a', target: e.target.tagName }), true);
  });
  const snap = () => page.evaluate(() => {
    const sc = document.querySelector('.overflow-auto.overscroll-contain');
    const svg = document.querySelector('svg[aria-label^="Bead grid"]');
    const html = [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')?.length ?? 0).join(',');
    return { winY: window.scrollY, docTop: document.scrollingElement.scrollTop, scTop: sc.scrollTop, scLeft: sc.scrollLeft, scH: sc.scrollHeight, scClient: sc.clientHeight, svgTa: getComputedStyle(svg).touchAction, scTa: getComputedStyle(sc).touchAction, pathSig: html };
  });
  const drag = async (x0, y0, x1, y1, steps = 20) => {
    await page.evaluate(() => { window.__r11.length = 0; window.__designerProbe.reset(); });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps, id: 1 }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(500);
    const log = await page.evaluate(() => window.__r11);
    const count = (t) => log.filter((e) => e.t === t).length;
    return { pointerdown: count('pointerdown'), pointermove: count('pointermove'), pointercancel: count('pointercancel'), gotCapture: count('gotpointercapture'), touchmove: count('touchmove'), pointerType: log.find((e) => e.t === 'pointerdown')?.type, coalescedOnMove: log.find((e) => e.t === 'pointermove')?.coalesced, targets: [...new Set(log.map((e) => e.target))], probe: await page.evaluate(() => window.__designerProbe.summary()) };
  };
  const geo = await page.evaluate(() => {
    const sc = document.querySelector('.overflow-auto.overscroll-contain').getBoundingClientRect();
    const svg = document.querySelector('svg[aria-label^="Bead grid"]').getBoundingClientRect();
    return { sc: { x: sc.x, y: sc.y, w: sc.width, h: sc.height }, svg: { x: svg.x, y: svg.y, w: svg.width, h: svg.height } };
  });
  const res = { geo, ua: await page.evaluate(() => navigator.userAgent), maxTouchPoints: await page.evaluate(() => navigator.maxTouchPoints) };
  // A: vertical one-finger drag on the grid (upwards, as a scroll gesture would be).
  const gx = Math.max(geo.svg.x, geo.sc.x) + 60, gy0 = Math.max(geo.svg.y, geo.sc.y) + 300;
  res.before_grid = await snap();
  res.grid_vertical = await drag(gx, gy0, gx, gy0 - 200);
  res.after_grid_vertical = await snap();
  // B: horizontal drag on the grid.
  res.grid_horizontal = await drag(gx, gy0 - 50, gx + 150, gy0 - 50);
  res.after_grid_horizontal = await snap();
  // Control: same vertical drag on the scroller's padding (no touch-none). Scroll back to show the padding first.
  await page.evaluate(() => { const sc = document.querySelector('.overflow-auto.overscroll-contain'); sc.scrollTop = 0; sc.scrollLeft = 0; });
  await page.waitForTimeout(200);
  const geo2 = await page.evaluate(() => { const r = document.querySelector('svg[aria-label^="Bead grid"]').getBoundingClientRect(); const s = document.querySelector('.overflow-auto.overscroll-contain').getBoundingClientRect(); return { svgX: r.x, svgY: r.y, scX: s.x, scY: s.y, scH: s.height }; });
  const cx = geo2.scX + Math.max(4, (geo2.svgX - geo2.scX) / 2); // padding strip left of the grid
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + '.' + String(e.className?.baseVal ?? e.className).slice(0, 60) + ' ta=' + getComputedStyle(e).touchAction; }, [cx, geo2.scY + 400]);
  res.control_hit = hit;
  res.before_control = await snap();
  res.control_vertical = await drag(cx, geo2.scY + 400, cx, geo2.scY + 200);
  res.after_control = await snap();
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await cdp.detach();
  return res;
}
