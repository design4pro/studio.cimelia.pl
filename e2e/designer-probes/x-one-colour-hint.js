async (page) => {
  // One-colour hint (2b.11 extra check, fix of the 375 "no reason shown" failure in the run log).
  // At 375 px, in a design with exactly one colour, "More tools" shows the muted hint "Add a second colour first"
  // under "Gradient" and under "Second colour"; each disabled item points to its hint with aria-describedby.
  // Remount: /designs and back, the hints are still there. Polish: "Najpierw dodaj drugi kolor". 1280: the rail
  // tooltip on Gradient is unchanged ("Add a second colour first").
  // Run in the context that the sign-up helper tagged LABEL (seed mode 'small', 2 colours R and B: this probe removes
  // B in the UI, so the design has exactly one colour). Expected texts come from the brief, not from the app code.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const LABEL = '<label>';
  const SMALL_ID = '<SMALL_DESIGN_ID>';
  const EVIDENCE_DIR = 'studio/e2e/evidence/<YYYY-MM-DD>';
  const ORIGIN = '<ORIGIN>'; // Origin header for update-user (the server's BETTER_AUTH_URL; preview: the production URL)
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, SMALL_ID, EVIDENCE_DIR, ORIGIN].some((v) => v.includes('<'))) throw new Error('x-one-colour-hint.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  page = ctx.pages()[0] ?? (await ctx.newPage());
  const wait = (ms) => page.waitForTimeout(ms);
  const out = { errors: [], failedRequests: [] };
  page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => out.errors.push('PAGEERROR ' + String(e).slice(0, 160)));
  page.on('response', (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

  const open = async (vp) => {
    await page.setViewportSize(vp);
    await page.goto(`${BASE}/designs/${SMALL_ID}`);
    if (!/Cimelia/.test(await page.title())) throw new Error('not Cimelia on ' + BASE);
    await page.waitForSelector('canvas[role=img]');
    await wait(800);
  };
  // Opens "More tools" and reads the two items, their aria-describedby targets and the hint text.
  const readMenu = async (moreName, gradName) => {
    await page.getByRole('button', { name: moreName }).click();
    await wait(300);
    const r = await page.evaluate((gradName) => {
      const menu = document.querySelector('[role=menu]');
      if (!menu) return { menu: false };
      const items = [...menu.querySelectorAll('[role=menuitemradio],[role=menuitem],[data-slot=dropdown-menu-sub-trigger]')];
      const desc = (el) => {
        const id = el?.getAttribute('aria-describedby');
        const t = id ? document.getElementById(id) : null;
        const cs = t ? getComputedStyle(t) : null;
        const r = t?.getBoundingClientRect();
        return el ? {
          text: el.textContent.trim().slice(0, 40), disabled: el.getAttribute('aria-disabled') ?? el.hasAttribute('data-disabled'), describedby: id,
          hint: t ? t.textContent.trim() : null, hintInMenu: t ? menu.contains(t) : null, hintVisible: r ? r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' : null,
          hintColor: cs?.color, itemColor: getComputedStyle(el).color,
          hintBelowItem: t ? !!(el.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) && r.top >= el.getBoundingClientRect().bottom - 1 : null,
        } : null;
      };
      return {
        menu: true,
        gradient: desc(items.find((e) => e.getAttribute('role') === 'menuitemradio' && e.textContent.trim().startsWith(gradName))) ?? null,
        second: desc(items.find((e) => e.matches('[data-slot=dropdown-menu-sub-trigger]'))),
        hintsInMenu: [...menu.querySelectorAll('p')].map((p) => p.textContent.trim()),
        menuRight: Math.round(menu.getBoundingClientRect().right), pageScrollW: document.documentElement.scrollWidth,
      };
    }, gradName);
    return r;
  };

  try {
    // ── one colour: remove B ────────────────────────────────────────────────────────────────────────
    await open({ width: 375, height: 812 });
    await page.getByRole('button', { name: 'Palette' }).first().click();
    await wait(400);
    await page.getByRole('button', { name: 'Remove B' }).click();
    await wait(200);
    const conf = page.getByRole('alertdialog');
    if (await conf.count()) await conf.getByRole('button', { name: 'Remove colour' }).click();
    await wait(300);
    await page.keyboard.press('Escape');
    await wait(3000); // autosave
    out.status = await page.evaluate(() => document.querySelector('[role=status]')?.textContent?.trim() ?? null);

    // ── 375, en ───────────────────────────────────────────────────────────────────────────────────────
    out.en375 = await readMenu(/^More tools/, 'Gradient');
    await page.screenshot({ path: `${EVIDENCE_DIR}/hint-en-375.png`, scale: 'css' });
    await page.keyboard.press('Escape');
    await wait(200);

    // ── remount: /designs and back (in-app navigation, then Back is not used: open by URL from the list) ──
    await page.getByRole('link', { name: /All designs/ }).first().click().catch(async () => { await page.goto(`${BASE}/designs`); });
    await page.waitForURL(/\/designs(\?|$)/);
    await wait(500);
    out.remountVia = page.url().replace(BASE, '');
    await page.goBack();
    await page.waitForSelector('canvas[role=img]');
    await wait(800);
    out.en375AfterRemount = await readMenu(/^More tools/, 'Gradient');
    await page.screenshot({ path: `${EVIDENCE_DIR}/hint-en-375-remount.png`, scale: 'css' });
    await page.keyboard.press('Escape');
    await wait(200);

    // ── 1280 rail tooltip (en) ────────────────────────────────────────────────────────────────────────
    await open({ width: 1280, height: 800 });
    const gr = page.getByRole('radio', { name: 'Gradient', exact: true });
    out.rail1280 = { disabled: await gr.isDisabled(), describedby: await gr.getAttribute('aria-describedby') };
    await gr.locator('xpath=..').hover();
    await wait(800);
    out.rail1280.tooltip = await page.locator('[data-slot=tooltip-content]').allTextContents();
    await page.screenshot({ path: `${EVIDENCE_DIR}/hint-rail-1280.png`, scale: 'css' });

    // ── 375, pl ───────────────────────────────────────────────────────────────────────────────────────
    out.setPl = (await page.request.post(BASE + '/api/auth/update-user', { headers: { origin: ORIGIN }, data: { locale: 'pl' } })).status();
    await open({ width: 375, height: 812 });
    out.lang = await page.evaluate(() => document.documentElement.lang);
    out.pl375 = await readMenu(/^Więcej narzędzi/, 'Przejście kolorów');
    await page.screenshot({ path: `${EVIDENCE_DIR}/hint-pl-375.png`, scale: 'css' });
    await page.keyboard.press('Escape');
    out.resetEn = (await page.request.post(BASE + '/api/auth/update-user', { headers: { origin: ORIGIN }, data: { locale: 'en' } })).status();
  } catch (e) {
    out.failure = String(e).slice(0, 300);
  }
  return out;
}
