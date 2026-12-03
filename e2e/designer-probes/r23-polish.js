async (page) => {
  // Row 23 (designer-2a.smoke.md): Polish on every page. Flags any visible text, aria-label, title or
  // placeholder that equals an English-only locale string (made by e2e/designer-probes/en-only-strings.mjs, flattening
  // app/locales en vs pl). Also: tab titles, "≈" and decimal commas in the editor, the thousands separator in
  // the summary, and the spinner's label while an autosave runs. Set BASE and EVIDENCE_DIR in the SET ME
  // block, and the ids for your seed.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  // EVIDENCE_DIR: absolute path of the screenshot folder, normally <repo>/studio/e2e/evidence/<YYYY-MM-DD>.
  // run_code has no __dirname or fs, and a relative path would resolve against the Playwright MCP server's cwd.
  const BASE = 'http://localhost:<PORT>';
  const EVIDENCE_DIR = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // TRUSTED_ORIGIN: an origin Better Auth trusts for this server (its BETTER_AUTH_URL, the user's dev origin).
  // Better Auth refuses /api/auth calls from any other Origin (probe S3: :518x gets 403 "Invalid origin").
  const TRUSTED_ORIGIN = 'http://localhost:<AUTH_PORT>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<') || TRUSTED_ORIGIN.includes('<')) throw new Error('r23-polish.js: set BASE, EVIDENCE_DIR and TRUSTED_ORIGIN at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || !LOCAL.test(TRUSTED_ORIGIN)) throw new Error('BASE and TRUSTED_ORIGIN must be local origins');
  const BEAD = '19776fd1-805a-40d5-8df3-04040ce8530d'; // seed `beads`: usedBySeven
  const BIG = '480e7f59-4010-46e7-b494-13ffba3f6d6c'; // seed `big`: 150 x 200
  // run_code has no fs: paste the array from e2e/.tmp/en-only.json (node e2e/designer-probes/en-only-strings.mjs) here.
  const EN = /*EN*/[];
  const { width: W } = page.viewportSize();
  const errors = [];
  const onCons = (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); };
  const onResp = (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); };
  page.on('console', onCons); page.on('response', onResp);
  // Language: the server half of the switch (user.locale), as seed mode `locale` does.
  const lr = await page.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale: 'pl' } });
  const res = { viewport: W, setLocale: lr.status(), pages: {} };
  const scan = () => page.evaluate((EN) => {
    const set = new Set(EN);
    const hits = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim();
      const el = n.parentElement;
      if (!t || !el || el.closest('script,style,[aria-hidden=true]')) continue;
      if (set.has(t)) hits.add(`text:${t}`);
    }
    for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]'))
      for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a)?.trim(); if (v && set.has(v)) hits.add(`${a}:${v}`); }
    return { lang: document.documentElement.lang, title: document.title, english: [...hits] };
  }, EN);
  const pages = ['/', '/items/new', '/low-stock', '/categories', '/locations', '/catalog', '/catalog/new', `/catalog/${BEAD}`, '/designs', '/designs/new', `/designs/${BIG}`, '/settings'];
  try {
    for (const p of pages) {
      await page.goto(BASE + p); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400);
      res.pages[p] = await scan();
    }
    await page.screenshot({ path: `${EVIDENCE_DIR}/r23-settings-pl-${W}.png` });
    // Editor details on the big design.
    await page.goto(`${BASE}/designs/${BIG}`); await page.waitForSelector('[data-grid-drawing]'); await page.waitForTimeout(800);
    res.editor = await page.evaluate(() => {
      const summary = document.querySelector('[role=region] ~ p, p[id]')?.textContent;
      const aside = document.querySelector('aside')?.innerText ?? '';
      return { summary, canvasLabel: document.querySelector('canvas[aria-label]')?.getAttribute('aria-label'), approx: (aside.match(/≈ ?[\d ,.]+ ?\w*/g) ?? []).slice(0, 4), decimals: (aside.match(/\d+[.,]\d+/g) ?? []).slice(0, 6) };
    });
    // Materials tab (desktop aside, or the sheet on a phone).
    const mat = page.getByRole('tab', { name: 'Materiały' }).filter({ visible: true }).first();
    if (await mat.count()) { await mat.click(); await page.waitForTimeout(400); res.materials = (await page.getByRole('tabpanel').filter({ visible: true }).first().innerText()).slice(0, 600); }
    else {
      await page.getByRole('button', { name: /^Materiały$/ }).filter({ visible: true }).last().click(); await page.waitForTimeout(500);
      res.materials = (await page.locator('[role=dialog]').innerText()).slice(0, 600);
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    }
    await page.screenshot({ path: `${EVIDENCE_DIR}/r23-editor-pl-${W}.png` });
    res.editorScan = await scan();
    // Spinner label: record every spinner that appears while a stroke autosaves.
    await page.evaluate(() => {
      window.__spin = new Set();
      new MutationObserver(() => document.querySelectorAll('[data-slot=spinner]').forEach((s) => window.__spin.add(s.getAttribute('aria-label')))).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    const tool = page.getByRole('radio', { name: 'Gumka' }).filter({ visible: true }).first();
    res.eraserFound = await tool.count();
    if (res.eraserFound) await tool.click();
    const b = await page.locator('[data-grid-drawing]').boundingBox();
    const fr = await page.locator('[role=region]:has([data-grid-drawing])').boundingBox();
    const y = Math.max(b.y, fr.y) + 40, x0 = Math.max(b.x, fr.x) + 30;
    await page.mouse.move(x0, y); await page.mouse.down();
    for (let i = 1; i <= 15; i++) { await page.mouse.move(x0 + 8 * i, y + 3 * i); await page.waitForTimeout(16); }
    await page.mouse.up();
    await page.waitForTimeout(3000);
    res.spinnerLabels = await page.evaluate(() => [...window.__spin]);
    res.statusAfter = await page.locator('[role=status][title]').first().getAttribute('title');
  } catch (e) { res.error = String(e).slice(0, 300); }
  page.off('console', onCons); page.off('response', onResp);
  res.errors = errors;
  return res;
}
