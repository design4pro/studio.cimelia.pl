async (page) => {
  // R22 (plan rev 4 §7, step 2b.0c), Chromium half: what GridCanvas's own key handler does with a given key event
  // (arrows and Space with the frame focused; nothing while Alt, Ctrl or ⌘ is held, nor during IME composition;
  // `preventDefault` only when it acts). Keys go in through Playwright's keyboard (CDP `Input.dispatchKeyEvent`),
  // so this shows our handler's reaction to an event, NOT what a real keyboard or layout sends (2b row 24, user).
  // The editor-level shortcuts (§3.15.6 table) arrive with step 2b.6 and are not covered here.
  // Run with Playwright MCP `browser_run_code_unsafe` (filename = this file). Opens and closes its OWN context.
  // ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────
  const BASE = 'http://localhost:<PORT>'; // origin of YOUR local dev server
  // ──────────────────────────────────────────────────────────────────────────────────────────────────
  if (BASE.includes('<')) throw new Error('r22-keys.js: set BASE at the top first');
  const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
  if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');

  const ctx = await page.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
  const rows = [];
  const errors = [];
  try {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    p.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
    const cdp = await ctx.newCDPSession(p);
    const fresh = async (opts) => {
      await p.goto(BASE + '/login');
      if (!/Cimelia/.test(await p.title())) throw new Error('not Cimelia on ' + BASE);
      await p.evaluate(async (o) => (await import('/e2e/designer-probes/canvas-harness.mjs')).mount(o), opts);
      await p.waitForTimeout(250);
      await p.evaluate(() => {
        window.__keys = [];
        // Window, bubble phase: runs after React's root listener, so defaultPrevented shows what the canvas did.
        window.addEventListener('keydown', (e) => window.__keys.push({ key: e.key, alt: e.altKey, ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, repeat: e.repeat, composing: e.isComposing, prevented: e.defaultPrevented, onFrame: e.target === window.__h.frame }));
        window.__h.frame.focus();
      });
    };
    const snap = () => p.evaluate(() => ({ log: window.__h.log.length, cursor: window.__h.state.cursor, painted: window.__h.state.painted, st: window.__h.frame.scrollTop, sl: window.__h.frame.scrollLeft, keys: window.__keys.length }));
    const diff = async (before) => {
      await p.waitForTimeout(60);
      const a = await p.evaluate((n) => ({ log: window.__h.log.slice(n.log).map((l) => `${l.kind}:${l.args[0]}:${l.args[1] ?? ''}`), keys: window.__keys.slice(n.keys), cursor: window.__h.state.cursor, painted: window.__h.state.painted, st: window.__h.frame.scrollTop, sl: window.__h.frame.scrollLeft }), before);
      return { calls: a.log, prevented: a.keys.map((k) => k.prevented), composing: a.keys.map((k) => k.composing), cursor: a.cursor, painted: a.painted, scrolled: [a.sl - before.sl, a.st - before.st] };
    };
    const run = async (name, expect, fn) => { const b = await snap(); await fn(); rows.push({ name, expect, ...(await diff(b)) }); };

    // A design larger than the frame, scrolled a little, so "scrolls the frame" is visible.
    const big = { cols: 120, rows: 200, pxPerMm: 8 };
    await fresh(big);
    await p.evaluate(() => { window.__h.frame.scrollTop = 200; window.__h.frame.scrollLeft = 100; });
    await p.waitForTimeout(100);

    // ── Acts (prevented)
    await run('ArrowRight (first press)', 'cursor on top-left visible cell, prevented, no scroll', () => p.keyboard.press('ArrowRight'));
    await run('ArrowRight ×3, ArrowDown ×2', '5 moves, all prevented', async () => { for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown']) await p.keyboard.press(k); });
    await run('Space', 'one start+end stroke on the cursor cell and cursor "paint"; prevented', () => p.keyboard.press(' '));
    await run('Space held (3 auto-repeats)', 'paints once (repeat ignored), every keydown prevented', async () => { await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.up(' '); });
    await run('Shift+ArrowLeft', '(not in the spec) observe', () => p.keyboard.press('Shift+ArrowLeft'));

    // ── Modifiers: must do nothing and must NOT be prevented
    for (const mod of ['Alt', 'Control', 'Meta', 'Control+Alt']) {
      await run(`${mod}+ArrowRight`, 'no call, not prevented', () => p.keyboard.press(`${mod}+ArrowRight`));
      await run(`${mod}+Space`, 'no call, not prevented', () => p.keyboard.press(`${mod}+Space`));
    }

    // ── IME composition (a): CDP composition, then keys while it is open.
    await run('IME (CDP imeSetComposition) then ArrowRight, Space', 'no call while composing; not prevented', async () => {
      await cdp.send('Input.imeSetComposition', { text: 'ą', selectionStart: 1, selectionEnd: 1 });
      await p.keyboard.press('ArrowRight');
      await p.keyboard.press(' ');
      await cdp.send('Input.insertText', { text: '' });
    });
    // ── IME composition (b): synthetic events with isComposing = true dispatched on the frame (untrusted events; React
    //    still runs onKeyDown for them, so this exercises the handler's isComposing guard directly).
    await run('synthetic keydown isComposing ArrowRight + Space', 'no call; not prevented', () => p.evaluate(() => {
      for (const key of ['ArrowRight', ' ']) window.__h.frame.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, isComposing: true }));
    }));
    // Near miss for (b): the same synthetic event WITHOUT isComposing does act (so (b) tests the guard, not "synthetic events are ignored").
    await run('synthetic keydown ArrowRight, isComposing false (near miss)', 'one cursor move; prevented', () => p.evaluate(() => {
      window.__h.frame.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    }));

    // ── Keys the canvas must leave alone (near misses): not prevented, native behaviour.
    await run('PageDown', 'no call, not prevented, frame scrolls', () => p.keyboard.press('PageDown'));
    await run('End', 'no call, not prevented', () => p.keyboard.press('End'));
    await run('Home', 'no call, not prevented', () => p.keyboard.press('Home'));
    await run('b', 'no call, not prevented (editor shortcuts: 2b.6)', () => p.keyboard.press('b'));
    await run('Enter', 'no call, not prevented', () => p.keyboard.press('Enter'));

    // ── Focus elsewhere: arrows do nothing to the canvas.
    await p.evaluate(() => { window.__h.frame.blur(); document.body.focus(); });
    await run('ArrowRight with focus on body', 'no call', () => p.keyboard.press('ArrowRight'));

    // ── Hand tool (mode "pan"): Space must not paint.
    await p.evaluate(() => { window.__h.set.mode('pan'); window.__h.frame.focus(); });
    await run('mode pan: Space', 'no stroke (cursor already set); observe prevented', () => p.keyboard.press(' '));

    // ── Without onCursor (2a behaviour): arrows scroll natively, nothing prevented.
    await fresh({ ...big, cursorKeys: false });
    await p.evaluate(() => { window.__h.frame.scrollTop = 200; });
    await run('no onCursor: ArrowDown ×3', 'no call, not prevented, frame scrolls', async () => { for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowDown'); });
    await run('no onCursor: Space', 'no call, not prevented, frame scrolls', () => p.keyboard.press(' '));
  } finally {
    await ctx.close();
  }
  return { rows, errors };
}
