// P1 (docs/plans/beadbrush-parity-probes.md; plan beadbrush-parity-phase-3a.md step 3a.0, §3.8 Copy, G12):
// does `navigator.clipboard.writeText(text)` called inside a click handler resolve on http://localhost:<port>
// for a 250 KB string, and does it REJECT (not throw synchronously) when the page may not write?
//
// Node script with its own browser launch (the Playwright MCP browser is Chromium only; WebKit needs a launch).
// No sign-in, no user data: it opens /login of a LOCAL Cimelia dev server, adds one test button to the page and
// clicks it for real (a user gesture). Nothing is written to disk.
//
// Run from the repo root, with any local Playwright (playwright-core >= 1.50, Chromium and WebKit installed):
//   PLAYWRIGHT_CORE=<dir of playwright-core> node studio/e2e/designer-probes/p1-clipboard.js
// Prints one JSON line per case.
//
// ── SET ME ──────────────────────────────────────────────────────────────────────────────────────────────
const BASE = 'http://localhost:<PORT>'; // your own dev server, e.g. the tester's :5281. Never :5173.
// ──────────────────────────────────────────────────────────────────────────────────────────────────────
if (BASE.includes('<')) throw new Error('p1-clipboard.js: set BASE in the SET ME block first');
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
if (!LOCAL.test(BASE)) throw new Error('BASE must be a local origin');
if (/:5173$/.test(BASE)) throw new Error('never the user\'s :5173');

const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const SIZE = 250 * 1024;
// 250 KB of word-chart-like text (ASCII, with the arrows and dash the chart uses), so it also checks non-ASCII.
const make = () => {
  let s = '';
  for (let n = 1; s.length < SIZE; n++) s += `Row ${n} (${n % 2 ? '→' : '←'}): 3A, 2B, 1_, 4C – ${n}\n`;
  return s.slice(0, SIZE);
};

/** Adds a button whose click handler calls writeText and records how the call ended. */
async function arm(page, text) {
  await page.evaluate((t) => {
    window.__p1 = { text: t, result: null };
    const b = document.createElement('button');
    b.id = 'p1-copy';
    b.textContent = 'P1 copy';
    b.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;width:120px;height:44px';
    b.addEventListener('click', () => {
      let ret;
      try {
        ret = navigator.clipboard.writeText(window.__p1.text);
      } catch (e) {
        window.__p1.result = { outcome: 'threw-sync', name: e.name, message: String(e.message).slice(0, 200) };
        return;
      }
      window.__p1.isPromise = ret instanceof Promise;
      ret.then(
        () => (window.__p1.result = { outcome: 'resolved' }),
        (e) => (window.__p1.result = { outcome: 'rejected', name: e.name, message: String(e.message).slice(0, 200) }),
      );
    });
    document.body.appendChild(b);
  }, text);
}

async function settle(page) {
  await page.waitForFunction(() => window.__p1.result !== null, null, { timeout: 5000 }).catch(() => {});
  return page.evaluate(() => ({ ...(window.__p1.result ?? { outcome: 'pending after 5 s' }), isPromise: window.__p1.isPromise }));
}

/** Reads the clipboard back: readText when allowed, else paste into a textarea (Meta/Control+V). */
async function readBack(page, browserName) {
  const viaApi = await page
    .evaluate(async () => {
      try {
        return { ok: true, text: await navigator.clipboard.readText() };
      } catch (e) {
        return { ok: false, error: `${e.name}: ${String(e.message).slice(0, 120)}` };
      }
    })
    .catch((e) => ({ ok: false, error: String(e.message).slice(0, 120) }));
  if (viaApi.ok) return { via: 'readText', text: viaApi.text };
  await page.evaluate(() => {
    const t = document.createElement('textarea');
    t.id = 'p1-paste';
    t.style.cssText = 'position:fixed;left:8px;top:60px;z-index:99999;width:200px;height:60px';
    document.body.appendChild(t);
  });
  await page.click('#p1-paste');
  await page.keyboard.press(browserName === 'webkit' || process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  await page.waitForTimeout(300);
  return { via: `paste (readText failed: ${viaApi.error})`, text: await page.inputValue('#p1-paste') };
}

async function run(browserName, label, setup) {
  const browser = await pw[browserName].launch({ headless: true });
  const out = { browser: `${browserName} ${browser.version()}`, case: label };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/login');
    if (!/Cimelia/.test(await page.title())) throw new Error(`not Cimelia on ${BASE}`);
    out.permissions = await setup(ctx, page, browser);
    const text = make();
    await arm(page, text);
    await page.click('#p1-copy');
    out.write = await settle(page);
    if (out.write.outcome === 'resolved') {
      const back = await readBack(page, browserName);
      out.readBack = { via: back.via, length: back.text.length, equal: back.text === text };
    }
    await ctx.close();
  } catch (e) {
    out.error = String(e.message).split('\n')[0].slice(0, 300);
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(out));
}

/** Chromium: sets a permission to "denied" through CDP (Playwright can only grant). */
async function denyChromium(ctx, page, names) {
  const cdp = await ctx.newCDPSession(page);
  const res = [];
  for (const name of names) {
    try {
      await cdp.send('Browser.setPermission', { permission: { name }, setting: 'denied', origin: BASE });
      res.push(`${name}=denied`);
    } catch (e) {
      res.push(`${name}: ${String(e.message).slice(0, 80)}`);
    }
  }
  return res;
}

(async () => {
  // 1. Chromium, clipboard-write and clipboard-read granted (read only for the round trip).
  await run('chromium', 'granted write+read', async (ctx) => {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    return ['clipboard-read', 'clipboard-write'];
  });
  // 2. Chromium, clipboard-write NOT granted (nothing granted; default state of a fresh context).
  await run('chromium', 'write not granted (default)', async () => []);
  // 3. Chromium, clipboard-read granted only, so the round trip can still be checked without write granted.
  await run('chromium', 'read granted, write not granted', async (ctx) => {
    await ctx.grantPermissions(['clipboard-read'], { origin: BASE });
    return ['clipboard-read'];
  });
  // 4. Chromium, clipboard write explicitly denied (CDP): the refusal path of smoke row 10.
  await run('chromium', 'write denied (CDP)', async (ctx, page) => denyChromium(ctx, page, ['clipboard-sanitized-write', 'clipboard-write']));
  // 5. WebKit, default (Playwright cannot grant clipboard permissions in WebKit; try, and record).
  await run('webkit', 'default, try grant write+read', async (ctx) => {
    try {
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
      return ['clipboard-read', 'clipboard-write'];
    } catch (e) {
      return [`grant failed: ${String(e.message).split('\n')[0].slice(0, 120)}`];
    }
  });
  // 6. WebKit, nothing granted.
  await run('webkit', 'nothing granted', async () => []);
})();
