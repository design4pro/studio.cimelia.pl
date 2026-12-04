// Runs `async (page) => {…}` probe files (the Playwright MCP `browser_run_code_unsafe` form) in a browser this
// script launches itself, so no shared MCP browser can close the contexts mid-run (2b run notes). Step 3a.9/3a.10.
//
// 1. Signs a throwaway user up with `e2e/designer-login.js` (its SET ME block is filled from the flags below) and
//    seeds MODES. Only ids come back.
// 2. Runs each PROBE file with its SET ME constants replaced (`--set NAME=<js literal>`; BASE, LABEL and the seed
//    ids are filled automatically: `--set DESIGN_ID=ids.bigPeyote` reads a seed id).
// 3. Prints one JSON object. Closes the browser. Nothing else is written except the probes' own screenshots.
//
// Run from the REPO ROOT (paths such as studio/e2e/evidence/… are relative to it):
//   PLAYWRIGHT_CORE=<dir of playwright-core> node studio/e2e/designer-probes/run-node.cjs \
//     --base http://localhost:5282 --preview --label tester-3a9 --modes bigPeyote,bigBrick \
//     --probe studio/e2e/designer-probes/p3a-perf.js --set "PARTS=['pencil']"
// Flags: --base (local origin, required), --trusted (Origin header for auth; dev default http://localhost:5173,
// only a header value, nothing is sent there), --preview (production preview build: designer-login PREVIEW mode),
// --label, --modes a,b, --locale en|pl, --probe file (repeatable), --set NAME=VALUE (repeatable), --headed, --browser chromium|webkit.
// ── SET ME: nothing; every value comes from flags, and the script throws when --base or --label is missing. ──
const fs = require('node:fs');

const args = process.argv.slice(2);
const flag = (name) => args.includes('--' + name);
const val = (name) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const vals = (name) => args.flatMap((a, i) => (a === '--' + name ? [args[i + 1]] : []));
const BASE = val('base');
const LABEL = val('label');
if (!BASE || !LABEL) throw new Error('run-node.cjs: --base and --label are required');
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) throw new Error('--base must be a local origin');
if (/:5173$/.test(BASE)) throw new Error("never the user's :5173");
const PREVIEW = flag('preview');
const TRUSTED = val('trusted') ?? (PREVIEW ? 'https://studio.cimelia.pl' : 'http://localhost:5173');
const MODES = (val('modes') ?? '').split(',').filter(Boolean);
const LOCALE = val('locale') ?? null;

/** Replaces `const NAME = …;` (first occurrence, one line) in an MCP-style probe file. */
function setConst(text, name, literal) {
  const re = new RegExp(`(^\\s*const ${name} = ).*?;(\\s*//.*)?$`, 'm');
  if (!re.test(text)) throw new Error(`SET ME constant ${name} not found`);
  return text.replace(re, (_, a) => `${a}${literal};`);
}
const load = (file, sets) => {
  let text = fs.readFileSync(file, 'utf8');
  for (const [k, v] of Object.entries(sets)) text = setConst(text, k, v);
  return eval('(' + text + ')');
};

(async () => {
  const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  const engine = val('browser') ?? 'chromium'; // chromium | webkit (row 10's WebKit copy)
  const browser = await pw[engine].launch({ headless: !flag('headed') });
  const out = { ua: null };
  try {
    const host = await (await browser.newContext()).newPage();
    out.ua = engine + ' ' + browser.version();
    const login = load('studio/e2e/designer-login.js', {
      BASE: JSON.stringify(BASE), TRUSTED_ORIGIN: JSON.stringify(TRUSTED), LABEL: JSON.stringify(LABEL),
      MODES: JSON.stringify(MODES), LOCALE: JSON.stringify(LOCALE), PREVIEW: String(PREVIEW),
    });
    const ids = await login(host);
    delete ids.label;
    out.ids = ids;
    for (const file of vals('probe')) {
      const sets = { BASE: JSON.stringify(BASE), LABEL: JSON.stringify(LABEL) };
      for (const s of vals('set')) {
        const i = s.indexOf('=');
        const k = s.slice(0, i), v = s.slice(i + 1);
        sets[k] = v.startsWith('ids.') ? JSON.stringify(ids[v.slice(4)]) : v;
      }
      const t0 = Date.now();
      try { out[file.split('/').pop()] = await load(file, sets)(host); }
      catch (e) { out[file.split('/').pop()] = { THREW: String(e.stack || e).slice(0, 800) }; }
      out[file.split('/').pop() + ':ms'] = Date.now() - t0;
    }
  } finally {
    await browser.close();
  }
  process.stdout.write(JSON.stringify(out, null, 1) + '\n');
})().catch((e) => { console.error(String(e.stack || e)); process.exit(1); });
