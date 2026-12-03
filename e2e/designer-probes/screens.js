async (page) => {
  // Screenshots for step 2a.0b: list, new-design form and editor at 375 and 1280 px, light and dark.
  // Theme follows prefers-color-scheme (emulated); the check below reads the <html> class to confirm.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: the origin of the server you started (`pnpm --dir studio dev`, or `vite preview` for a build).
  // DIR: absolute path of the screenshot folder, for example <repo>/studio/e2e/evidence/<YYYY-MM-DD>.
  // run_code has no __dirname or fs, and a relative path would resolve against the Playwright MCP server's cwd.
  const BASE = 'http://localhost:<PORT>';
  const DIR = '<ABSOLUTE_PATH_TO>/studio/e2e/evidence/<YYYY-MM-DD>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || DIR.includes('<')) throw new Error('screens.js: set BASE and DIR at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const errors = [];
  const onConsole = (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${m.type()} ${new URL(page.url()).pathname}: ${m.text().slice(0, 300)}`); };
  const onPageError = (e) => errors.push(`pageerror ${new URL(page.url()).pathname}: ${String(e).slice(0, 300)}`);
  const onResp = (r) => { if (r.status() >= 400) errors.push(`http ${r.status()} ${r.url()}`); };
  page.on('console', onConsole); page.on('pageerror', onPageError); page.on('response', onResp);
  const shots = [];
  const themes = {};
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 800 });
      for (const [name, path] of [['list', '/designs'], ['new', '/designs/new'], ['editor', '/designs/d1'], ['editor-probe', '/designs/probe-150x200']]) {
        await page.goto(BASE + path);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(800);
        themes[`${scheme}-${width}-${name}`] = await page.evaluate(() => document.documentElement.className + ' | bg=' + getComputedStyle(document.body).backgroundColor);
        const file = `${DIR}/${name}-${width}-${scheme}.png`;
        await page.screenshot({ path: file });
        shots.push(file);
      }
    }
  }
  await page.emulateMedia({ colorScheme: null });
  page.off('console', onConsole); page.off('pageerror', onPageError); page.off('response', onResp);
  await page.goto('about:blank');
  return { shots, themes, errors };
}
