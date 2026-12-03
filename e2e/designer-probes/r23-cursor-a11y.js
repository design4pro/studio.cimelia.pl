async (page) => {
  // R23 (plan rev 4 §3.15.6, step 2b.0c), Chromium half: the canvas frame in Chromium's accessibility tree with
  // role="region" (as shipped) and role="application" (set by hand, as the plan's candidate): it can be focused
  // (programmatically and with Tab), and arrows and Space reach the canvas handler. Real VoiceOver: 2b row 25 (user).
  // Run with Playwright MCP `browser_run_code_unsafe` (filename = this file). Opens and closes its OWN context.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>'; // origin of YOUR local dev server
  const EVIDENCE_DIR = 'studio/e2e/evidence/<YYYY-MM-DD>'; // relative to the Playwright MCP server's cwd (repo root)
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<') || EVIDENCE_DIR.includes('<')) throw new Error('r23-cursor-a11y.js: set BASE at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');

  const ctx = await page.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
  const out = {};
  const errors = [];
  try {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    p.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
    for (const role of ['region', 'application']) {
      await p.goto(BASE + '/login');
      if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
      await p.evaluate(async (o) => (await import('/e2e/designer-probes/canvas-harness.mjs')).mount(o), { cols: 20, rows: 40, pxPerMm: 8, role });
      await p.waitForTimeout(250);
      // Mark the frame so the AX node can be found by its backend DOM node.
      await p.evaluate(() => window.__h.frame.setAttribute('data-probe-frame', ''));
      const cdp = await ctx.newCDPSession(p);
      await cdp.send('DOM.enable');
      await cdp.send('Accessibility.enable');
      const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-probe-frame]' });
      const ax = (await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })).nodes[0];
      const props = Object.fromEntries((ax.properties ?? []).map((q) => [q.name, q.value?.value]));
      const prop = (n) => props[n];
      // Children: the canvas (role img + label + description) is what a screen reader reaches inside the frame.
      const { nodeId: cId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-probe-frame] canvas[role=img]' });
      const axCanvas = (await cdp.send('Accessibility.getPartialAXTree', { nodeId: cId, fetchRelatives: false })).nodes[0];

      // Tab from the top of the page until the frame has focus (the login form's fields come first).
      await p.evaluate(() => { document.activeElement?.blur(); });
      let tabs = 0;
      let reached = false;
      for (; tabs < 40; tabs++) {
        await p.keyboard.press('Tab');
        if (await p.evaluate(() => document.activeElement === window.__h.frame)) { reached = true; tabs++; break; }
      }
      const focusVisible = reached ? await p.evaluate(() => window.__h.frame.matches(':focus-visible')) : null;
      // Keys reach the handler.
      const n0 = await p.evaluate(() => window.__h.log.length);
      if (reached) { await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown'); await p.keyboard.press(' '); }
      await p.waitForTimeout(60);
      const calls = await p.evaluate((n) => window.__h.log.slice(n).map((l) => `${l.kind}:${l.args[0]}:${l.args[1] ?? ''}`), n0);
      await p.screenshot({ path: `${EVIDENCE_DIR}/2b0c-r23-${role}-1280.png` }).catch(() => {});
      out[role] = {
        domRole: await p.evaluate(() => window.__h.frame.getAttribute('role')),
        axRole: ax.role?.value, axName: ax.name?.value, ignored: ax.ignored, focusable: prop('focusable'), focused: prop('focused'),
        canvas: { role: axCanvas.role?.value, name: axCanvas.name?.value, description: axCanvas.description?.value },
        tabReachedFrame: reached, tabPresses: tabs, focusVisible, keysReachedHandler: calls,
      };
      await cdp.detach();
    }
  } finally {
    await ctx.close();
  }
  return { ...out, errors };
}
