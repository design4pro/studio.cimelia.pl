async (page) => {
  // Probe R7 (plan bead-designer-phase-2-designer §8, step 2a.0b): useBlocker holds in-app navigation
  // (sidebar link, browser Back) while a 500 ms save runs, then proceed() after the await navigates.
  // With ?state=error the save fails and "Leave without saving?" must appear.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  const BASE = 'http://localhost:<PORT>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<')) throw new Error('r7-blocker.js: set BASE at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  await page.setViewportSize({ width: 1280, height: 800 });
  // The Playwright MCP swallows a run's result when a beforeunload dialog shows, so a capture listener
  // registered before the app's own stops beforeunload while window.__muteBeforeUnload is true.
  // beforeunload is not part of R7 (it covers leaving the document, not in-app navigation).
  if (!globalThis.__r7InitDone) {
    await page.context().addInitScript(() => {
      window.__muteBeforeUnload = true;
      window.addEventListener('beforeunload', (e) => { if (window.__muteBeforeUnload) e.stopImmediatePropagation(); }, true);
    });
    globalThis.__r7InitDone = true;
  }
  const dialogs = [];
  const onDialog = (d) => { dialogs.push(d.type()); d.accept().catch(() => {}); };
  page.on('dialog', onDialog);
  const t0 = () => page.evaluate(() => Math.round(performance.now()));
  const paint = async () => {
    const box = await page.locator('svg[aria-label^="Bead grid"]').boundingBox();
    const y = box.y + 30 + Math.random() * 200;
    await page.mouse.move(box.x + 10, y); await page.mouse.down();
    for (let i = 1; i < 12; i++) { await page.mouse.move(box.x + 10 + i * 6, y); await page.waitForTimeout(16); }
    await page.mouse.up();
  };
  const status = () => page.evaluate(() => document.querySelector('[role=status]')?.textContent?.trim() ?? null);
  const open = async (q = '') => {
    await page.goto(`${BASE}/designs/probe-150x200?probe=1${q}`);
    await page.waitForFunction(() => window.__designerProbe && document.querySelector('svg[aria-label^="Bead grid"]'));
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.__designerProbe.reset());
  };
  const sidebarLink = (name) => page.locator('[data-sidebar="sidebar"] a, nav a').filter({ hasText: name }).first();
  const out = {};

  // 1. Sidebar link while dirty.
  await open();
  await paint();
  const s1 = await t0();
  await sidebarLink('Catalog').click();
  await page.waitForURL('**/catalog', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  out.sidebar = { start: s1, url: new URL(page.url()).pathname, log: await page.evaluate(() => window.__designerProbe.r7log), dialogs: [...dialogs] };

  // 2. Browser Back inside the app (same document): editor reached by client navigation.
  await open();
  await sidebarLink('Designs').click(); // not dirty yet: must navigate at once
  await page.waitForURL('**/designs');
  out.cleanLeave = { url: new URL(page.url()).pathname, log: await page.evaluate(() => window.__designerProbe.r7log) };
  // The list (without ?probe=1) does not show the probe design; any design works, the probe stays enabled
  // for the document once switched on.
  const card = page.locator('main a[href^="/designs/"]:not([href="/designs/new"])').first();
  out.back_design = await card.getAttribute('href');
  await card.click();
  await page.waitForURL((u) => /^\/designs\/(?!new)[^/]+$/.test(u.pathname));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__designerProbe.reset());
  await paint();
  const s2 = await t0();
  const statusBefore = await status();
  await page.evaluate(() => history.back());
  await page.waitForTimeout(150);
  const midUrl = new URL(page.url()).pathname;
  await page.waitForURL((u) => u.pathname === '/designs', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  out.back = { start: s2, statusBefore, urlAt150ms: midUrl, url: new URL(page.url()).pathname, log: await page.evaluate(() => window.__designerProbe.r7log), dialogs: [...dialogs] };

  // 3. ?state=error: sidebar link -> "Leave without saving?" dialog; Stay keeps the editor; Leave goes.
  await open('&state=error');
  await paint();
  await sidebarLink('Catalog').click();
  await page.waitForTimeout(1200);
  const dlg = page.getByRole('alertdialog');
  out.errorSidebar = { url: new URL(page.url()).pathname, dialogVisible: await dlg.isVisible().catch(() => false), dialogText: await dlg.textContent().catch(() => null), log: await page.evaluate(() => window.__designerProbe.r7log) };
  const buttons = await dlg.getByRole('button').allTextContents().catch(() => []);
  out.errorSidebar.buttons = buttons;
  // Stay = first non-destructive button; find by text from the list.
  const stay = dlg.getByRole('button').filter({ hasText: /stay|zosta/i }).first();
  await stay.click().catch((e) => (out.errorSidebar.stayErr = String(e)));
  await page.waitForTimeout(400);
  out.errorStay = { url: new URL(page.url()).pathname, dialogVisible: await dlg.isVisible().catch(() => false) };
  await page.evaluate(() => window.__designerProbe.reset());
  await page.evaluate(() => history.length).then((n) => (out.errorStay.historyLength = n));
  await sidebarLink('Catalog').click();
  await page.waitForTimeout(1200);
  const leave = dlg.getByRole('button').filter({ hasText: /leave|wyjd|opu/i }).first();
  out.errorLeaveDialog = await dlg.isVisible().catch(() => false);
  await leave.click().catch((e) => (out.errorLeaveErr = String(e)));
  await page.waitForURL('**/catalog', { timeout: 3000 }).catch(() => {});
  out.errorLeave = { url: new URL(page.url()).pathname, log: await page.evaluate(() => window.__designerProbe.r7log) };

  // 4. ?state=error + POP navigation: we are now on /catalog (client nav from the editor document).
  // history.back() returns to the editor (forced dirty), then history.forward() must be blocked too.
  await page.evaluate(() => history.back());
  await page.waitForURL((u) => u.pathname.startsWith('/designs/probe-150x200'), { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__designerProbe.reset());
  await paint();
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(1200);
  out.errorForward = { url: new URL(page.url()).pathname, dialogVisible: await dlg.isVisible().catch(() => false), log: await page.evaluate(() => window.__designerProbe.r7log) };
  await dlg.getByRole('button').filter({ hasText: /stay|zosta/i }).first().click().catch(() => {});
  await page.waitForTimeout(400);
  out.errorForwardStay = { url: new URL(page.url()).pathname };
  // Cross-document Back: the editor was a full page load, so Back from it leaves the document.
  // useBlocker cannot hold that; only beforeunload can (Chrome shows it only after a user gesture).
  out.dialogs = dialogs;
  await page.goto('about:blank').catch(() => {});
  page.off('dialog', onDialog);
  return out;
}
