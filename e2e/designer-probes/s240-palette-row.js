async (page) => {
  // Issue #240 (slim palette row): signs a throwaway user up in a context of its own (as e2e/designer-login.js does) and
  // seeds one 20 x 20 loom whose palette has the rows that used to overlap: a long name short of stock, a bead of another
  // size, an archived bead, a long name both short and of another size, and a custom colour.
  // Run with Playwright MCP `browser_run_code_unsafe` against a LOCAL e2e dev server (empty D1, signup open).
  // Returns only ids. The password is made here and dropped; it is never returned, logged or written.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:5181';
  const TRUSTED_ORIGIN = 'http://localhost:5181';
  const LABEL = 'stylist-240';
  const LOCALE = null; // 'en' | 'pl' | null
  const VIEWPORT = { width: 1280, height: 800 };
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
  if (!LOCAL.test(TRUSTED_ORIGIN)) throw new Error('TRUSTED_ORIGIN must be a local origin');

  const browser = page.context().browser();
  let ctx = browser.contexts().find((c) => c.__e2eLabel === LABEL);
  if (!ctx) {
    ctx = await browser.newContext({ viewport: VIEWPORT });
    ctx.__e2eLabel = LABEL;
  }
  const p = ctx.pages()[0] ?? (await ctx.newPage());
  await p.goto(BASE + '/login');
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
  if (LOCALE) {
    const r = await p.request.post(BASE + '/api/auth/update-user', { headers: { origin: TRUSTED_ORIGIN }, data: { locale: LOCALE } });
    if (r.status() !== 200) throw new Error(`update-user: HTTP ${r.status()}`);
  }

  /** POST a form to a route action and take the new id from its redirect. */
  const created = async (path, form) => {
    const res = await p.request.post(BASE + path, { form, maxRedirects: 0 });
    const id = (res.headers().location ?? '').split('?')[0].split('/').pop();
    if (res.status() >= 400 || !id) throw new Error(`${path}: HTTP ${res.status()}`);
    return id;
  };
  const tag = Date.now().toString(36);
  const bead = async (name, code, sizeLabel, hex, stockGrams) => {
    const beadId = await created('/catalog/new', {
      intent: 'create', name, brand: 'TOHO', manufacturerCode: `${code}-${tag}`, sizeLabel, beadsPerGram: '100', unit: 'g', colorHex: hex,
    });
    if (stockGrams != null) {
      const itemId = await created('/items/new', { intent: 'create', name: `Stock ${name}`, unit: 'g', quantity: String(stockGrams) });
      const linked = await p.request.post(`${BASE}/catalog/${beadId}`, { form: { intent: 'linkItem', itemId } });
      if (linked.status() >= 400) throw new Error(`linkItem: HTTP ${linked.status()}`);
    }
    return beadId;
  };
  // 100 beads per gram; each colour below is painted in 80 cells, so it needs 0.8 g.
  const longShort = await bead('Toho Round Metallic Iris Purple Rainbow', 'TR-11-503', '11/0', '#5b3a7a', 0.2);
  const other = await bead('Miyuki Delica Silver Lined Crystal', 'DB-0041', '15/0', '#d9dde3', 50);
  const archived = await bead('Preciosa Charlotte Gold', 'PC-17', '11/0', '#c9a227', null);
  const both = await bead('Toho Round Transparent Rainbow Frosted Light Topaz', 'TR-15-162', '15/0', '#d4a373', 0.1);
  const ar = await p.request.post(`${BASE}/catalog/${archived}`, { form: { intent: 'archive' } });
  if (ar.status() >= 400) throw new Error(`archive: HTTP ${ar.status()}`);

  const id = await created('/designs/new', { intent: 'create', name: `Row ${tag}`, stitch: 'loom', bead: 'round-11', cols: '20', rows: '20', wristCm: '16,5' });
  const { revision } = await (await p.request.get(`${BASE}/designs/${id}/save`)).json();
  const palette = [
    { kind: 'bead', beadId: longShort, symbol: 'A' },
    { kind: 'bead', beadId: other, symbol: 'B' },
    { kind: 'bead', beadId: archived, symbol: 'C' },
    { kind: 'bead', beadId: both, symbol: 'D' },
    { kind: 'custom', hex: '#c0392b', label: 'Red', symbol: 'E' },
  ];
  const grid = ['0', '1', '2', '3', '4'].map((c) => c.repeat(80)).join('');
  const saved = await p.request.post(`${BASE}/designs/${id}/save`, { data: { revision, cols: 20, rows: 20, grid, mask: null, palette } });
  if (saved.status() !== 200) throw new Error(`save: HTTP ${saved.status()}`);
  return { label: LABEL, userId: session.user.id, design: id };
}
