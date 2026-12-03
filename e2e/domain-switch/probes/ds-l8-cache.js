async (page) => {
  // Row L8 (U15): does the browser keep a 308 (Cache-Control: max-age=86400) after the server stops redirecting?
  //  PHASE 1 (server: dev.sh 127.0.0.1): open OLD/login?l8=<tag> and OLD/designs?l8=<tag>; both end on BASE.
  //  PHASE 2 (server restarted: dev.sh ""): in the SAME context open the same URLs again, then near misses:
  //    the same path with another query (never cached), and the same URL in a fresh context. CDP reports whether
  //    each redirect came from the browser cache (redirectResponse.fromDiskCache) or from the server.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const OLD = 'http://127.0.0.1:<PORT>';
  const PHASE = 0; // 1 or 2
  const TAG = '<tag>'; // the same short string in both phases, e.g. a timestamp
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, OLD, TAG].some((v) => v.includes('<')) || ![1, 2].includes(PHASE)) throw new Error('ds-l8-cache.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE) || !LOCAL.test(OLD)) throw new Error('BASE and OLD must be local origins');
  const LABEL = 'tester-ds-l8';
  const browser = page.context().browser();
  let ctx = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (PHASE === 1) {
    if (ctx) await ctx.close();
    ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    ctx.__e2eLabel = LABEL;
  }
  if (!ctx) throw new Error(`no context tagged ${LABEL}: run PHASE 1 first`);

  // Opens url in a new page of c and reports the final URL plus every redirect hop as CDP saw it.
  const open = async (c, url) => {
    const p = await c.newPage();
    const cdp = await c.newCDPSession(p);
    await cdp.send('Network.enable');
    const hops = [];
    cdp.on('Network.requestWillBeSent', (e) => {
      if (e.redirectResponse) hops.push({ from: e.redirectResponse.url, status: e.redirectResponse.status, to: e.request.url, fromDiskCache: !!e.redirectResponse.fromDiskCache, cacheControl: e.redirectResponse.headers?.['cache-control'] ?? e.redirectResponse.headers?.['Cache-Control'] ?? null });
    });
    const t0 = Date.now();
    await p.goto(url);
    const res = { url, finalUrl: p.url(), ms: Date.now() - t0, hops };
    await p.close();
    return res;
  };
  const urls = [`${OLD}/login?l8=${TAG}`, `${OLD}/designs?l8=${TAG}`];
  const out = { phase: PHASE, at: new Date().toISOString(), sameContext: [] };
  for (const u of urls) out.sameContext.push(await open(ctx, u));
  if (PHASE === 2) {
    out.nearMiss_otherQuery = await open(ctx, `${OLD}/login?l8=${TAG}-other`);
    const fresh = await browser.newContext();
    fresh.__e2eLabel = LABEL + '-fresh';
    out.nearMiss_freshContext = await open(fresh, urls[0]);
    await fresh.close();
  }
  return out;
}
