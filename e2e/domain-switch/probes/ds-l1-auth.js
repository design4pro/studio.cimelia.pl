async (page) => {
  // Row L1 (e2e/domain-switch.smoke.md): sign up, sign out and sign in through the UI forms on the local dev server
  // started by e2e/domain-switch/dev.sh. Runs in its own labelled context (never the MCP's default page).
  // The password is made here, typed into the page's own fields, and dropped: it is never returned or written.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const VIEWPORT = { width: 0, height: 0 }; // 375x812 or 1280x800
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  // Relative to the Playwright MCP server's cwd, which is the project root (probed 2026-12-03). Git-ignored.
  const EVIDENCE_DIR = 'studio/e2e/evidence/domain-switch';
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<') || !VIEWPORT.width) throw new Error('ds-l1-auth.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const LABEL = `tester-ds-l1-${VIEWPORT.width}`;
  const browser = page.context().browser();
  let ctx = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: VIEWPORT, locale: 'en-US' });
  ctx.__e2eLabel = LABEL;
  const p = await ctx.newPage();
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  p.on('requestfailed', (r) => errors.push(`FAILED ${r.method()} ${new URL(r.url()).pathname} ${r.failure()?.errorText}`));
  const shot = (n) => p.screenshot({ path: `${EVIDENCE_DIR}/${n}-${VIEWPORT.width}.png` });
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const pw = 'e2e-' + Buffer.from(bytes).toString('hex');
  const email = `e2e+ds-l1-${VIEWPORT.width}-${Date.now()}@example.test`;
  const res = { viewport: `${VIEWPORT.width}x${VIEWPORT.height}` };
  const session = async () => (await (await p.request.get(BASE + '/api/auth/get-session')).json().catch(() => null))?.user?.id ?? null;

  await p.goto(BASE + '/signup');
  if (!/Cimelia/.test(await p.title())) throw new Error(`not Cimelia on ${BASE}`);
  await p.locator('input[name="name"]').fill('E2E ds L1');
  await p.locator('input[type="email"]').fill(email);
  for (const f of await p.locator('input[type="password"]').all()) await f.fill(pw);
  await p.locator('form button[type="submit"]').first().click();
  await p.waitForURL((u) => !u.pathname.startsWith('/signup'), { timeout: 10000 });
  res.afterSignup = { path: new URL(p.url()).pathname, signedIn: !!(await session()) };
  await shot('l1-after-signup');

  // Sign out through the sidebar form (at 375 px the sidebar is a sheet: open it first).
  const signOut = p.getByRole('button', { name: 'Sign out' });
  if (!(await signOut.isVisible())) await p.getByRole('button', { name: /toggle sidebar/i }).first().click();
  await signOut.click();
  await p.waitForURL(/\/login/, { timeout: 10000 });
  res.afterSignout = { path: new URL(p.url()).pathname, signedIn: !!(await session()) };
  await p.goto(BASE + '/designs');
  res.protectedAfterSignout = new URL(p.url()).pathname + new URL(p.url()).search;

  await p.locator('input[type="email"]').fill(email);
  await p.locator('input[type="password"]').fill(pw);
  await p.locator('form button[type="submit"]').first().click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 10000 });
  res.afterSignin = { path: new URL(p.url()).pathname, signedIn: !!(await session()) };
  await shot('l1-after-signin');
  // Cookie attributes, read inside this context and reduced to names and flags (never values).
  res.cookies = (await ctx.cookies(BASE)).map((c) => ({ name: c.name, domain: c.domain, httpOnly: c.httpOnly, sameSite: c.sameSite }));
  res.errors = errors;
  await ctx.close();
  return res;
}
