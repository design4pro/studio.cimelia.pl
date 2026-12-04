async (page) => {
  // Row 4 / probe P2 (plan beadbrush-parity-phase-3a G3, G4; run log e2e/designer-3a.smoke.md): hit test at
  // half-bead offsets. For peyote 6 × 4 and brick 5 × 4 (empty, pencil, colour 0), at dpr 1, 2, 3 (1280 × 800) and
  // dpr 3 (375 × 812): click 1 device px inside each edge (midpoint of left, right, top, bottom) of beads in an even
  // and an odd column (peyote) or row (brick); every click must paint exactly that bead. Notch clicks (the half bead
  // of empty space above an odd peyote column / below an even one, left of an odd brick row / right of an even one)
  // must paint nothing. Each click is checked by a state diff (React fiber read, as s3a-smoke.js) and undone.
  // Run after e2e/designer-login.js (LABEL); each dpr runs in its own context with the cookies copied inside here.
  // ── SET ME ────────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>';
  const LABEL = '<label>';
  const EVIDENCE_DIR = 'studio/e2e/evidence/<dir>';
  const RUNS = [{ w: 1280, h: 800, dpr: 1 }, { w: 1280, h: 800, dpr: 2 }, { w: 1280, h: 800, dpr: 3 }, { w: 375, h: 812, dpr: 3 }];
  // ──────────────────────────────────────────────────────────────────────────────────────────────────────
  if ([BASE, LABEL, EVIDENCE_DIR].some((v) => v.includes('<'))) throw new Error('p3a-hits.js: fill the SET ME block first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  const ctx = page.context().browser().contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) throw new Error(`no context tagged ${LABEL}`);
  const host = ctx.pages()[0] ?? (await ctx.newPage());
  const PAD = 24;
  const out = { errors: [], failedRequests: [], res: {} };
  const PAL = [{ kind: 'custom', hex: '#111111', label: 'Black', symbol: 'A' }];

  const mk = (name, stitch, cols, rows) => host.evaluate(async ({ name, stitch, cols, rows, PAL }) => {
    const r = await fetch('/designs/new', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ intent: 'create', name, stitch, bead: 'cyl-11', cols: String(cols), rows: String(rows), wristCm: '16,5' }) });
    const id = new URL(r.url).pathname.split('/').pop();
    const { revision } = await (await fetch(`/designs/${id}/save`)).json();
    await fetch(`/designs/${id}/save`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cols, rows, grid: '.'.repeat(cols * rows), mask: null, palette: PAL, revision }) });
    return id;
  }, { name, stitch, cols, rows, PAL });
  await host.goto(BASE + '/designs');
  const ids = { peyote: await mk('E2E r4 hits peyote', 'peyote', 6, 4), brick: await mk('E2E r4 hits brick', 'brick', 5, 4) };

  const S = (p) => p.evaluate(() => {
    const el = document.querySelector('[data-grid-drawing]');
    const k = Object.keys(el).find((x) => x.startsWith('__reactFiber$'));
    const hook = (f) => { for (let h = f.memoizedState; h && typeof h === 'object' && 'next' in h; h = h.next) { const s = h.memoizedState; if (s && s.doc && s.doc.grid && Array.isArray(s.undo)) return s; } return null; };
    let type = null, top = null;
    for (let f = el[k]; f; f = f.return) { if (!type && hook(f)) type = f.type; top = f; }
    const st = [top.stateNode.current];
    while (st.length) { const f = st.pop(); if (f.type === type && hook(f)) { const s = hook(f); return { cells: Array.from(s.doc.grid.cells), undo: s.undo.length, tool: s.tool, color: s.color }; } if (f.sibling) st.push(f.sibling); if (f.child) st.push(f.child); }
    return null;
  });

  for (const run of RUNS) {
    const key = `${run.w}@${run.dpr}x`;
    const R = (out.res[key] = {});
    const c2 = await page.context().browser().newContext({ viewport: { width: run.w, height: run.h }, deviceScaleFactor: run.dpr });
    try {
      await c2.addCookies(await ctx.cookies()); // stays inside this function
      const p = await c2.newPage();
      p.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)); });
      p.on('response', (r) => { if (r.status() >= 400) out.failedRequests.push(`${r.status()} ${new URL(r.url()).pathname}`); });
      for (const [stitch, cols, rows] of [['peyote', 6, 4], ['brick', 5, 4]]) {
        await p.goto(`${BASE}/designs/${ids[stitch]}`);
        await p.waitForSelector('[data-grid-drawing]');
        await p.waitForTimeout(900);
        // At fit zoom (the default view); the starting tool and colour are recorded (expected: pencil, colour 0).
        const s0 = await S(p);
        const g = await p.evaluate(({ PAD, stitch, cols, rows }) => {
          const d = document.querySelector('[data-grid-drawing]').getBoundingClientRect();
          return { x: d.x, y: d.y, bw: (d.width - 2 * PAD) / (cols + (stitch === 'brick' ? 0.5 : 0)), bh: (d.height - 2 * PAD) / (rows + (stitch === 'peyote' ? 0.5 : 0)) };
        }, { PAD, stitch, cols, rows });
        const box = (c, k) => {
          const x0 = g.x + PAD + g.bw * (c + (stitch === 'brick' && k % 2 ? 0.5 : 0));
          const y0 = g.y + PAD + g.bh * (k + (stitch === 'peyote' && c % 2 ? 0.5 : 0));
          return { x0, y0, x1: x0 + g.bw, y1: y0 + g.bh };
        };
        const e = 1 / run.dpr;
        const clickDiff = async (x, y) => {
          const a = await S(p);
          await p.mouse.click(x, y);
          await p.waitForTimeout(120);
          const b = await S(p);
          const ch = [];
          for (let i = 0; i < a.cells.length; i++) if (a.cells[i] !== b.cells[i]) ch.push(i);
          if (b.undo > a.undo) { await p.keyboard.press('ControlOrMeta+z'); await p.waitForTimeout(100); }
          return ch;
        };
        const T = (R[stitch] = { tool: s0.tool, color: s0.color, bead: [+g.bw.toFixed(2), +g.bh.toFixed(2)], edgeClicks: 0, edgeOk: 0, edgeBad: [], notchClicks: 0, notchOk: 0, notchBad: [] });
        // Beads: even and odd column (peyote) / row (brick), inner and edge positions.
        const beads = stitch === 'peyote' ? [[2, 1], [3, 1], [0, 0], [5, 3]] : [[2, 2], [2, 1], [0, 1], [4, 0]];
        for (const [c, k] of beads) {
          const b = box(c, k), mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
          for (const [side, x, y] of [['L', b.x0 + e, my], ['R', b.x1 - e, my], ['T', mx, b.y0 + e], ['B', mx, b.y1 - e]]) {
            const ch = await clickDiff(x, y);
            T.edgeClicks++;
            if (ch.length === 1 && ch[0] === k * cols + c) T.edgeOk++; else T.edgeBad.push(`${c},${k}${side}→[${ch}]`);
          }
        }
        // Notches: the half bead of empty space the stagger leaves at the drawing's edges.
        const notches = [];
        if (stitch === 'peyote') {
          for (const c of [1, 3]) { const b = box(c, 0); notches.push([`above odd col ${c}`, (b.x0 + b.x1) / 2, b.y0 - g.bh / 4]); }
          for (const c of [0, 2]) { const b = box(c, rows - 1); notches.push([`below even col ${c}`, (b.x0 + b.x1) / 2, b.y1 + g.bh / 4]); }
        } else {
          for (const k of [1, 3]) { const b = box(0, k); notches.push([`left of odd row ${k}`, b.x0 - g.bw / 4, (b.y0 + b.y1) / 2]); }
          for (const k of [0, 2]) { const b = box(cols - 1, k); notches.push([`right of even row ${k}`, b.x1 + g.bw / 4, (b.y0 + b.y1) / 2]); }
        }
        for (const [name, x, y] of notches) {
          const ch = await clickDiff(x, y);
          T.notchClicks++;
          if (!ch.length) T.notchOk++; else T.notchBad.push(`${name}→[${ch}]`);
        }
        if (run.dpr === 3) T.shot = await (async () => { const f = `r4-hits-${stitch}-${run.w}-dpr${run.dpr}.png`; await p.screenshot({ path: `${EVIDENCE_DIR}/${f}` }); return f; })();
      }
    } finally { await c2.close(); }
  }
  return out;
}
