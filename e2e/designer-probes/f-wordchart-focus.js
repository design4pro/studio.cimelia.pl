async (page) => {
  // Word chart dialog: focus returns to its opener on close (rows F1–F8 of e2e/designer-3a-minors.smoke.md).
  // Runs in the context that e2e/designer-login.js (e2e/designer-login.js with LABEL 'tester-3a-focus' and MODES ['peyote6x4'])
  // created and seeded with 'peyote6x4'. Returns only names, counts and file names: never cookies or passwords.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const LABEL = '<label>';
  const DESIGN_ID = '<peyote6x4 id>';
  const EVIDENCE = 'studio/e2e/evidence/3a-minors'; // relative to the repo root
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, DESIGN_ID].some((v) => v.includes('<'))) throw new Error('f-wordchart-focus.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error('no context with that label: run the login probe first');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const p = ctx.pages()[0] ?? (await ctx.newPage());

  const consoleErrors = [];
  const failed = [];
  if (!p.__focusHooks) {
    p.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text().slice(0, 200)));
    p.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 200)));
    p.on('requestfailed', (r) => failed.push(`${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
    p.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${new URL(r.url()).pathname}`));
    p.__focusHooks = true;
  }

  const active = () =>
    p.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { name: '<body>', tag: a?.tagName ?? null };
      const name = a.getAttribute('aria-label') || a.textContent?.trim() || '';
      return { name, tag: a.tagName, expanded: a.getAttribute('aria-expanded') };
    });
  const tooltips = () => p.evaluate(() => [...document.querySelectorAll('[data-slot="tooltip-content"],[role="tooltip"]')].map((t) => t.textContent?.trim()).filter(Boolean));
  const dialog = () => p.getByRole('dialog', { name: 'Word chart' });

  async function openFromBar() {
    await p.getByRole('button', { name: 'Word chart', exact: true }).click();
    await dialog().waitFor({ state: 'visible' });
  }
  async function openFromMore() {
    await p.getByRole('button', { name: 'More actions' }).click();
    await p.getByRole('menuitem', { name: 'Word chart' }).click();
    await dialog().waitFor({ state: 'visible' });
  }
  const closers = {
    esc: async () => p.keyboard.press('Escape'),
    closeButton: async () => dialog().locator('[data-slot="dialog-footer"]').getByRole('button', { name: 'Close', exact: true }).click(),
    x: async () => dialog().locator('[data-slot="dialog-close"]').click(),
    outside: async () => p.mouse.click(5, 5),
  };
  async function closeAndRead(how) {
    await closers[how]();
    await dialog().waitFor({ state: 'hidden' });
    await p.waitForTimeout(250);
    return { focus: await active(), tooltips: await tooltips() };
  }

  const rows = {};
  // ── 1280 ──
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(`${BASE}/designs/${DESIGN_ID}`);
  await p.getByRole('button', { name: 'Word chart', exact: true }).waitFor();
  // The bar "Close" and the X: report the X's accessible name too.
  for (const [row, how] of [['F1', 'esc'], ['F2', 'closeButton'], ['F3', 'x'], ['F4', 'outside']]) {
    await openFromBar();
    if (how === 'x') rows.xName = await dialog().locator('[data-slot="dialog-close"]').evaluate((b) => b.getAttribute('aria-label') || b.textContent?.trim());
    if (row === 'F1') await p.screenshot({ path: `${EVIDENCE}-f1-open-1280.png`, scale: 'css' });
    rows[row] = { viewport: 1280, ...(await closeAndRead(how)) };
  }
  await p.screenshot({ path: `${EVIDENCE}-f4-closed-1280.png`, scale: 'css' });

  // ── below lg ──
  for (const width of [768, 375]) {
    await p.setViewportSize({ width, height: width === 375 ? 812 : 1024 });
    await p.goto(`${BASE}/designs/${DESIGN_ID}`);
    await p.getByRole('button', { name: 'More actions' }).waitFor();
    for (const [row, how] of [['F5', 'esc'], ['F6', 'closeButton']]) {
      await openFromMore();
      if (row === 'F5') await p.screenshot({ path: `${EVIDENCE}-f5-open-${width}.png`, scale: 'css' });
      rows[`${row}@${width}`] = { viewport: width, ...(await closeAndRead(how)) };
    }
  }

  // ── F7: repeat, then Tab twice from the restored focus (no loop back into a closed dialog) ──
  const f7 = [];
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(`${BASE}/designs/${DESIGN_ID}`);
  await p.getByRole('button', { name: 'Word chart', exact: true }).waitFor();
  for (let i = 0; i < 4; i++) {
    await openFromBar();
    f7.push({ how: ['esc', 'closeButton', 'x', 'outside'][i], ...(await closeAndRead(['esc', 'closeButton', 'x', 'outside'][i])) });
  }
  await p.keyboard.press('Tab');
  const afterTab = await active();
  await p.mouse.move(640, 600);
  await p.waitForTimeout(400);
  const tooltipsAfterMove = await tooltips();
  const dialogsOpen = await p.getByRole('dialog').count();
  await p.setViewportSize({ width: 375, height: 812 });
  await p.goto(`${BASE}/designs/${DESIGN_ID}`);
  await p.getByRole('button', { name: 'More actions' }).waitFor();
  for (let i = 0; i < 3; i++) {
    await openFromMore();
    f7.push({ how: 'more+' + ['esc', 'closeButton', 'outside'][i], viewport: 375, ...(await closeAndRead(['esc', 'closeButton', 'outside'][i])) });
  }

  // ── F8: Copy, then read the clipboard ──
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(`${BASE}/designs/${DESIGN_ID}`);
  await p.getByRole('button', { name: 'Word chart', exact: true }).waitFor();
  await openFromBar();
  const pre = await dialog().locator('pre').innerText();
  await dialog().getByRole('button', { name: 'Copy', exact: true }).click();
  await p.waitForTimeout(400);
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch((e) => 'readText failed: ' + e);
  const toast = await p.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map((t) => t.textContent?.trim()));
  await p.screenshot({ path: `${EVIDENCE}-f8-copied-1280.png`, scale: 'css' });
  const f8close = await closeAndRead('esc');
  const f8 = {
    firstLine: clip.split('\n')[0],
    lines: clip.split('\n').length,
    equalsPre: clip.replace(/\n$/, '') === pre.replace(/\n$/, ''),
    toast,
    focusAfterEsc: f8close.focus,
  };

  return { rows, f7, afterTab, tooltipsAfterMove, dialogsOpen, f8, consoleErrors, failed };
}
