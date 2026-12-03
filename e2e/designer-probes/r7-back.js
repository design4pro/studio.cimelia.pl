async (page) => {
  // Probe R7, browser Back inside the app (same document). Run after r7-blocker.js (it installs the
  // beforeunload mute init script). Editor ?probe=1 (full load, turns the probe on) -> sidebar
  // "Designs" (clean, must not block) -> design card (client nav) -> paint -> history.back().
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  const BASE = 'http://localhost:<PORT>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<')) throw new Error('r7-back.js: set BASE at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  await page.setViewportSize({ width: 1280, height: 800 });
  const status = () => page.evaluate(() => document.querySelector('[role=status]')?.textContent?.trim() ?? null);
  const paintWide = async () => {
    await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].filter((r) => r.closest('[aria-label="Palette"]'))[1].click());
    const box = await page.locator('svg[aria-label^="Bead grid"]').boundingBox();
    const y = box.y + 60 + Math.floor(Math.random() * 400);
    await page.mouse.move(box.x + 5, y); await page.mouse.down();
    for (let i = 1; i <= 20; i++) { await page.mouse.move(box.x + 5 + (box.width - 10) * i / 20, y); await page.waitForTimeout(16); }
    await page.mouse.up();
  };
  const out = {};
  for (const run of [1, 2, 3]) {
    await page.goto(`${BASE}/designs/probe-150x200?probe=1`);
    await page.waitForFunction(() => window.__designerProbe && document.querySelector('svg[aria-label^="Bead grid"]'));
    await page.waitForTimeout(1000);
    await page.locator('[data-sidebar="sidebar"] a, nav a').filter({ hasText: 'Designs' }).first().click();
    await page.waitForURL((u) => u.pathname === '/designs');
    await page.locator('main a[href="/designs/d1"]').first().click();
    await page.waitForURL((u) => u.pathname === '/designs/d1');
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__designerProbe.reset());
    await paintWide();
    const statusBefore = await status();
    const t = await page.evaluate(() => Math.round(performance.now()));
    await page.evaluate(() => history.back());
    const samples = [];
    for (const ms of [100, 300, 450]) { await page.waitForTimeout(ms - (samples.length ? [100, 300, 450][samples.length - 1] : 0)); samples.push(`${ms}ms:${new URL(page.url()).pathname}`); }
    await page.waitForURL((u) => u.pathname === '/designs', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    out[`back_${run}`] = { statusBefore, backAt: t, urlSamples: samples, url: new URL(page.url()).pathname, log: await page.evaluate(() => window.__designerProbe.r7log) };
  }
  await page.goto('about:blank');
  return out;
}
