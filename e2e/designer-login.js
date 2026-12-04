async (page) => {
  // Sign-up + seed for the designer smoke runs, entirely INSIDE a browser context of your own.
  // Run with Playwright MCP `browser_run_code_unsafe` (filename = this file, after filling the SET ME block).
  //
  // - Creates (or reuses) a browser context tagged `ctx.__e2eLabel = LABEL`. The MCP's default page may belong to
  //   someone else, so never sign in there. Later probes find this context with
  //     page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL)
  //   (the tag lives on the Playwright object for the life of the MCP server; probed 2026-12-03).
  // - Signs a throwaway user e2e+<label>-<ts>@example.test up with the context's own `request`, so the session
  //   cookie goes straight into the context's cookie jar. The password is made here and dropped; it is never
  //   returned, logged or written. Nothing is written to disk.
  // - Optional LOCALE: sets user.locale through Better Auth's update-user (same in-context request).
  // - Runs `e2e/designer-2a-seed.mjs` inside the page (same-origin fetch; the browser adds the cookie).
  // - Returns only ids: { userId, ...seed ids }. Never cookies, tokens, passwords or the storage state.
  //
  // To use the session in ANOTHER context (e.g. a different deviceScaleFactor), copy it inside one run_code call:
  //   await other.addCookies(await ctx.cookies());   // never return or print the result of cookies()
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  // BASE: origin of YOUR local dev or preview server. TRUSTED_ORIGIN: an origin Better Auth trusts for it (its
  // BETTER_AUTH_URL in local dev; probe S3: a :518x Origin gets 403 "Invalid origin").
  const BASE = 'http://localhost:<PORT>';
  const TRUSTED_ORIGIN = 'http://localhost:<AUTH_PORT>';
  const LABEL = '<label>'; // e.g. 'tester-2b'
  const MODES = []; // any of 'beads', 'usage', 'big', 'small', 'fill500'; 3a: 'peyote6x4', 'peyote7x4', 'brick5x3', 'bigPeyote', 'bigBrick', 'wordPeyote' (see designer-2a-seed.mjs)
  const LOCALE = null; // 'en' | 'pl' | null
  const VIEWPORT = { width: 1280, height: 800 }; // only used when the context is created here
  // PREVIEW: true on a production preview build (`vite preview`). Its Worker trusts only the BETTER_AUTH_URL baked
  // into the built wrangler.json (the production origin), so TRUSTED_ORIGIN must be exactly PREVIEW_ORIGIN. It is
  // only the value of the Origin header: every request still goes to the local BASE, never to that host. The
  // preview does not serve /e2e/, so the seed module is routed in from the repo (SEED_FILE, relative to the cwd).
  const PREVIEW = false;
  const PREVIEW_ORIGIN = 'https://studio.cimelia.pl'; // BETTER_AUTH_URL in wrangler.jsonc
  const SEED_FILE = 'studio/e2e/designer-2a-seed.mjs';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, TRUSTED_ORIGIN, LABEL].some((v) => v.includes('<'))) throw new Error('designer-login.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  if (PREVIEW ? TRUSTED_ORIGIN !== PREVIEW_ORIGIN : !LOCAL.test(TRUSTED_ORIGIN)) throw new Error('TRUSTED_ORIGIN must be a local origin (or PREVIEW_ORIGIN with PREVIEW = true)');

  const browser = page.context().browser();
  let ctx = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) {
    ctx = await browser.newContext({ viewport: VIEWPORT });
    ctx.__e2eLabel = LABEL;
  }
  if (PREVIEW && !ctx.__e2eSeedRouted) {
    await ctx.route(BASE + '/e2e/designer-2a-seed.mjs', (route) => route.fulfill({ path: SEED_FILE, contentType: 'text/javascript' }));
    ctx.__e2eSeedRouted = true;
  }
  const p = ctx.pages()[0] ?? (await ctx.newPage());
  await p.goto(BASE + '/login');
  // Another app can sit on a nearby port and share localhost cookies: check it is Cimelia before signing in.
  if (!/Cimelia/.test(await p.title())) throw new Error(`not Cimelia on ${BASE}`);

  let session = await (await p.request.get(BASE + '/api/auth/get-session')).json().catch(() => null);
  if (!session?.user?.id) {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const r = await p.request.post(BASE + '/api/auth/sign-up/email', {
      headers: { origin: TRUSTED_ORIGIN },
      data: { email: `e2e+${LABEL}-${Date.now()}@example.test`, password: 'e2e-' + Buffer.from(bytes).toString('hex'), name: `E2E ${LABEL}` },
    });
    if (r.status() !== 200) throw new Error(`sign-up: HTTP ${r.status()}`);
    session = await (await p.request.get(BASE + '/api/auth/get-session')).json().catch(() => null);
    if (!session?.user?.id) throw new Error('sign-up returned 200 but the context has no session');
  }
  const result = { label: LABEL, userId: session.user.id };

  if (LOCALE) {
    const r = await p.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale: LOCALE } });
    if (r.status() !== 200) throw new Error(`update-user: HTTP ${r.status()}`);
    result.locale = LOCALE;
  }
  if (MODES.length) Object.assign(result, await p.evaluate(async (modes) => (await import('/e2e/designer-2a-seed.mjs')).seed(modes), MODES));
  return result;
}
