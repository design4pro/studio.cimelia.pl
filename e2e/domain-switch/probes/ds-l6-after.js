async (page) => {
  // Row L6 (U9), phase 2 of 2. Server restarted with e2e/domain-switch/dev.sh 127.0.0.1, so OLD now answers 308 to
  // the canonical origin. Uses the pages ds-l6-open.js left open (same LABEL), without reloading them first:
  //  B: an edit that autosaves → record the save request, whether it fails, and what the editor shows.
  //  A: click an in-app link (sidebar "Designs") → record what the tab shows.
  //  A, then B: reload → expect <canonical>/login?next=…
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const OLD = 'http://127.0.0.1:<PORT>';
  const LABEL = '<label>';
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  const EVIDENCE_DIR = 'studio/e2e/evidence/domain-switch'; // relative to the MCP server's cwd (project root)
  const BASE = OLD;
  if ([BASE, LABEL].some((v) => v.includes('<'))) throw new Error('ds-l6-after.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}: run ds-l6-open.js first`);
  const A = ctx.pages().find((p) => p.__dsRole === 'A');
  const B = ctx.pages().find((p) => p.__dsRole === 'B');
  if (!A || !B) throw new Error('pages A/B not found: run ds-l6-open.js first');
  const W = A.viewportSize().width;
  const out = { viewport: `${W}x${A.viewportSize().height}` };

  // The server must redirect OLD now (else the row tests nothing).
  const probe = await ctx.request.get(BASE + '/login?probe=1', { maxRedirects: 0 });
  out.serverCheck = { status: probe.status(), location: probe.headers()['location'] ?? null, cacheControl: probe.headers()['cache-control'] ?? null };
  if (probe.status() !== 308) throw new Error('server does not redirect OLD yet: ' + probe.status());
  out.beforeActions = { A: A.url(), B: B.url() };
  for (const p of [A, B]) p.__dsLog.push('--- phase 2 starts (server now redirects OLD)');

  const visibleText = (p) => p.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    return main.innerText.replace(/\s+/g, ' ').trim().slice(0, 300);
  });

  // ── B: autosave ──
  B.__dsLog.push('--- B: eraser stroke');
  const tStroke = Date.now();
  const saveTimes = []; // ms after the stroke of each POST …/save the tab sends to OLD
  B.on('request', (q) => { const u = new URL(q.url()); if (q.method() === 'POST' && /\/save$/.test(u.pathname) && u.origin === BASE) saveTimes.push(Date.now() - tStroke); });
  await B.bringToFront();
  await B.getByRole('radio', { name: 'Eraser' }).click();
  const m = await B.locator('canvas[aria-label^="Bead grid"]').getAttribute('aria-label');
  const [, cols, rows] = m.match(/(\d+) columns by (\d+) rows/).map(Number);
  const PAD = 24;
  const b = await B.locator('[data-grid-drawing]').boundingBox();
  const gw = b.width - 2 * PAD, gh = b.height - 2 * PAD, cw = gw / cols, y = b.y + PAD + (gh / rows) * 1.5;
  await B.mouse.move(b.x + PAD + cw * 0.5, y); await B.mouse.down();
  for (let i = 1; i <= 8; i++) { await B.mouse.move(b.x + PAD + cw * 0.5 + (gw - cw) * i / 8, y); await B.waitForTimeout(16); }
  await B.mouse.up();
  const statuses = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    const s = await B.evaluate(() => { const el = document.querySelector('[role=status][title]'); return el ? el.title : null; });
    if (statuses.at(-1)?.title !== s) statuses.push({ t: Date.now() - t0, title: s });
    await B.waitForTimeout(250);
  }
  const perSecond = {};
  for (const t of saveTimes) perSecond[Math.floor(t / 1000)] = (perSecond[Math.floor(t / 1000)] ?? 0) + 1;
  out.B_autosave = { savePosts: saveTimes.length, firstPostsMs: saveTimes.slice(0, 6), postsPerSecond: perSecond, statuses, url: B.url(), alerts: await B.evaluate(() => [...document.querySelectorAll('[role=alert], [data-sonner-toast], [role=alertdialog]')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean)) };
  await B.screenshot({ path: `${EVIDENCE_DIR}/l6-1-autosave-${W}.png` });

  // ── A: in-app link ──
  A.__dsLog.push('--- A: click sidebar link /designs');
  await A.bringToFront();
  let link = A.locator('a[href="/designs"]').filter({ visible: true }).first();
  if (!(await link.count())) { await A.getByRole('button', { name: /toggle sidebar/i }).first().click(); await A.waitForTimeout(400); link = A.locator('a[href="/designs"]').filter({ visible: true }).first(); }
  await link.click();
  await A.waitForTimeout(3000);
  out.A_link = { url: A.url(), heading: await A.evaluate(() => document.querySelector('h1, h2')?.innerText ?? null), text: await visibleText(A) };
  await A.screenshot({ path: `${EVIDENCE_DIR}/l6-2-link-${W}.png` });

  // ── Reloads ──
  A.__dsLog.push('--- A: reload');
  await A.reload();
  await A.waitForLoadState('load');
  out.A_reload = { url: A.url(), title: await A.title() };
  await A.screenshot({ path: `${EVIDENCE_DIR}/l6-3-reload-${W}.png` });
  B.__dsLog.push('--- B: reload');
  await B.reload();
  await B.waitForLoadState('load');
  out.B_reload = { url: B.url(), title: await B.title() };

  // Logs, with ids masked and repeats counted (the autosave can repeat a request hundreds of times).
  const squash = (log) => { const m = new Map(); for (const x of log) { const k = x.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>').slice(0, 260); m.set(k, (m.get(k) ?? 0) + 1); } return [...m].map(([k, n]) => (n > 1 ? `${n} x ${k}` : k)); };
  out.logA = squash(A.__dsLog);
  out.logB = squash(B.__dsLog);
  return out;
}
