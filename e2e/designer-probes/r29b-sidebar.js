async (page) => {
  // Row 29b (designer-2a.smoke.md): phone sidebar sheet, locale pl, 375 px. Hidden title "Menu boczne";
  // Back closes it; a link tap closes it; it stays closed after Back/Forward; it closes after a remount.
  // Near miss: a history entry that differs only in the query string (/designs?q=… → /designs).
  // Assumes the user's locale is already pl (r23-polish.js sets it). Set BASE and EVIDENCE_DIR in the SET ME block.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  // EVIDENCE_DIR: absolute path of the screenshot folder, normally <repo>/studio/e2e/evidence/<YYYY-MM-DD>.
  // run_code has no __dirname or fs, and a relative path would resolve against the Playwright MCP server's cwd.
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<')) throw new Error('r29b-sidebar.js: set BASE and EVIDENCE_DIR at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const { width: W } = page.viewportSize();
  const errors = [];
  const onCons = (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); };
  page.on('console', onCons);
  const sheet = () => page.evaluate(() => {
    const d = document.querySelector('[data-slot=sheet-content], [role=dialog]');
    if (!d) return { open: false, url: location.pathname + location.search };
    const title = d.querySelector('[data-slot=sheet-title]')?.textContent ?? null;
    const labelledby = d.getAttribute('aria-labelledby');
    const name = labelledby ? document.getElementById(labelledby)?.textContent : d.getAttribute('aria-label');
    return { open: true, state: d.getAttribute('data-state'), title, accessibleName: name, description: d.querySelector('[data-slot=sheet-description]')?.textContent ?? null, url: location.pathname + location.search };
  });
  const toggle = () => page.getByRole('button', { name: 'Pokaż lub ukryj menu' }).filter({ visible: true }).first();
  const openSheet = async () => { await toggle().click(); await page.waitForTimeout(500); };
  const shot = (n) => page.screenshot({ path: `${EVIDENCE_DIR}/${n}-${W}.png` });
  const res = { viewport: W };
  try {
    // History: /catalog (page load) -> /designs (client nav via the sheet link).
    await page.goto(BASE + '/catalog'); await page.waitForLoadState('networkidle');
    await openSheet();
    res.a_open = await sheet(); await shot('r29b-sheet-open');
    res.a_srHeader = await page.locator('[data-slot=sheet-header]').evaluate((h) => ({ cls: h.className.includes('sr-only'), text: h.textContent })).catch(() => null);
    await page.getByRole('link', { name: 'Projekty' }).filter({ visible: true }).first().click();
    await page.waitForURL(/\/designs$/); await page.waitForTimeout(500);
    res.b_afterLinkTap = await sheet();
    // Open, then Back (pathname changes /designs -> /catalog).
    await openSheet(); res.c_openBeforeBack = (await sheet()).open;
    await page.goBack(); await page.waitForTimeout(700);
    res.c_afterBack = await sheet(); await shot('r29b-after-back');
    // Open, then Forward (/catalog -> /designs).
    await openSheet(); res.d_openBeforeForward = (await sheet()).open;
    await page.goForward(); await page.waitForTimeout(700);
    res.d_afterForward = await sheet();
    // Back then Forward with the sheet closed: it must stay closed.
    await page.goBack(); await page.waitForTimeout(500); res.e_afterBack2 = await sheet();
    await page.goForward(); await page.waitForTimeout(500); res.e_afterForward2 = await sheet();
    // Remount: go to an editor and back, then repeat open + Back.
    await page.locator('a[href^="/designs/"]:not([href="/designs/new"])').filter({ visible: true }).first().click();
    await page.waitForSelector('[data-grid-drawing]'); await page.waitForTimeout(500);
    await openSheet(); res.f_openInEditor = (await sheet()).open;
    await page.goBack(); await page.waitForTimeout(700);
    res.f_afterBackFromEditor = await sheet();
    // Near miss: two history entries with the same pathname and a different query string.
    // /designs?probe=a (page load) -> sheet link "Projekty" -> /designs (client nav), then open + Back.
    await page.goto(BASE + '/designs?probe=a'); await page.waitForLoadState('networkidle');
    await openSheet();
    await page.getByRole('link', { name: 'Projekty' }).filter({ visible: true }).first().click();
    await page.waitForURL(/\/designs$/); await page.waitForTimeout(500);
    res.g_url = await page.evaluate(() => location.pathname + location.search);
    await openSheet(); res.g_open = (await sheet()).open;
    await page.goBack(); await page.waitForTimeout(700);
    res.g_afterBackQueryOnly = await sheet(); await shot('r29b-nearmiss-query-back');
    if (res.g_afterBackQueryOnly.open) await page.keyboard.press('Escape');
  } catch (e) { res.error = String(e).slice(0, 300); }
  page.off('console', onCons);
  res.errors = errors;
  return res;
}
