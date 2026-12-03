async (page) => {
  // Row L9 (AC22, plan §3.16): autosave backoff while every save fails. Same setup as row L6:
  //   1. e2e/domain-switch/dev.sh ""   → e2e/designer-login.js (BASE = OLD, TRUSTED_ORIGIN = canonical, LABEL)
  //      → ds-l6-open.js (same LABEL), which leaves editor pages A and B open on OLD with the HMR socket mocked.
  //   2. Restart the server with e2e/domain-switch/dev.sh 127.0.0.1, so every POST OLD/designs/:id/save → 308 →
  //      blocked by CORS (a failed save, as after Deploy B).
  //   3. MODE 'start': on page B, arm the listeners, make an eraser stroke on a new row every EDIT_EVERY_MS for
  //      DURATION_MS (edits keep coming while a retry is pending), and return at once.
  //   4. Wait > DURATION_MS, then MODE 'collect': stop, and return the POST times (ms after the first stroke), the
  //      gaps after the first failure, and the verdict. Pass: gaps ≈ 5, 15, 30, 30 … s (± one 1.5 s debounce);
  //      fail if any two saves after the first failure are < 5 s apart.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const OLD = 'http://127.0.0.1:<PORT>';
  const LABEL = '<label>';
  const MODE = '<start|collect>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  const DURATION_MS = 100000;
  const EDIT_EVERY_MS = 6000;
  const EVIDENCE_DIR = 'studio/e2e/evidence/domain-switch'; // relative to the MCP server's cwd (project root)
  const BASE = OLD;
  if ([BASE, LABEL, MODE].some((v) => v.includes('<'))) throw new Error('ds-l9-backoff.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}: run ds-l6-open.js first`);
  const B = ctx.pages().find((p) => p.__dsRole === 'B');
  if (!B) throw new Error('page B not found: run ds-l6-open.js first');
  const W = B.viewportSize().width;

  if (MODE === 'start') {
    const probe = await ctx.request.get(BASE + '/login?probe=l9', { maxRedirects: 0 });
    if (probe.status() !== 308) throw new Error('server does not redirect OLD yet: ' + probe.status());
    const st = { t0: Date.now(), posts: [], failures: [], statuses: [], strokes: [], done: false };
    B.__l9 = st;
    B.on('request', (q) => { const u = new URL(q.url()); if (q.method() === 'POST' && /\/save$/.test(u.pathname) && u.origin === BASE) st.posts.push(Date.now() - st.t0); });
    B.on('requestfailed', (q) => { const u = new URL(q.url()); if (q.method() === 'POST' && /\/save$/.test(u.pathname)) st.failures.push({ t: Date.now() - st.t0, err: q.failure()?.errorText }); });
    await B.bringToFront();
    await B.getByRole('radio', { name: 'Eraser' }).click();
    const m = await B.locator('canvas[aria-label^="Bead grid"]').getAttribute('aria-label');
    const [, cols, rows] = m.match(/(\d+) columns by (\d+) rows/).map(Number);
    const PAD = 24;
    let row = 0;
    const stroke = async () => {
      const b = await B.locator('[data-grid-drawing]').boundingBox();
      const gw = b.width - 2 * PAD, gh = b.height - 2 * PAD, cw = gw / cols;
      const y = b.y + PAD + (gh / rows) * ((row++ % rows) + 0.5); // a new row each time, so each stroke changes the grid
      await B.mouse.move(b.x + PAD + cw * 0.5, y); await B.mouse.down();
      for (let i = 1; i <= 8; i++) { await B.mouse.move(b.x + PAD + cw * 0.5 + (gw - cw) * i / 8, y); await B.waitForTimeout(16); }
      await B.mouse.up();
      st.strokes.push(Date.now() - st.t0);
    };
    st.t0 = Date.now();
    await stroke();
    st.editTimer = setInterval(() => { if (Date.now() - st.t0 < DURATION_MS - EDIT_EVERY_MS) stroke().catch((e) => st.strokes.push('ERR ' + e.message)); }, EDIT_EVERY_MS);
    st.statusTimer = setInterval(() => {
      B.evaluate(() => document.querySelector('[role=status][title]')?.title ?? null).then((s) => { if (st.statuses.at(-1)?.title !== s) st.statuses.push({ t: Date.now() - st.t0, title: s }); }).catch(() => {});
    }, 250);
    return { started: true, viewport: `${W}x${B.viewportSize().height}`, durationMs: DURATION_MS, editEveryMs: EDIT_EVERY_MS };
  }

  const st = B.__l9;
  if (!st) throw new Error("MODE 'start' has not run on this page");
  const elapsed = Date.now() - st.t0;
  if (elapsed < DURATION_MS) throw new Error(`collect too early: ${elapsed} ms of ${DURATION_MS}`);
  clearInterval(st.editTimer); clearInterval(st.statusTimer);
  await B.screenshot({ path: `${EVIDENCE_DIR}/l9-backoff-${W}.png` });
  const firstFailure = st.failures[0]?.t ?? null;
  const after = st.posts.filter((t) => firstFailure !== null && t > firstFailure);
  const series = firstFailure === null ? [] : [st.posts.filter((t) => t <= firstFailure).at(-1), ...after];
  const gaps = series.slice(1).map((t, i) => t - series[i]);
  const minGap = gaps.length ? Math.min(...gaps) : null;
  return {
    viewport: `${W}x${B.viewportSize().height}`,
    elapsedMs: elapsed,
    strokesMs: st.strokes,
    postsMs: st.posts,
    failuresMs: st.failures.map((f) => `${f.t} ${f.err}`),
    firstFailureMs: firstFailure,
    retryOffsetsFromFirstFailureMs: after.map((t) => t - firstFailure),
    gapsMs: gaps,
    minGapMs: minGap,
    verdict: firstFailure === null ? 'no failure seen' : minGap !== null && minGap < 5000 ? 'FAIL (gap < 5 s)' : 'gaps >= 5 s',
    statuses: st.statuses,
    url: B.url(),
  };
}
