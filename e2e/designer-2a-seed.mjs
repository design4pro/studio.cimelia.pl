// Seeds data for the Phase 2a designer smoke run (`e2e/designer-2a.smoke.md`), through the app's own HTTP
// routes on a LOCAL dev or preview server. Never point BASE at a deployed host.
//
//   node e2e/designer-2a-seed.mjs <mode> [label]      (run from studio/)
//   BASE=http://localhost:5192 (default)
//
// Modes:
//   signup <label>  new throwaway user e2e+<label>-<ts>@example.test; password generated here and kept only in
//                   e2e/.tmp/<label>.cookies (the session cookie jar) — the password itself is never written.
//                   Also writes e2e/.tmp/<label>.login.js for Playwright `browser_run_code_unsafe` (adds the cookies).
//   locale <label> <en|pl>  sets user.locale (the language switch's server half; see the mode for why)
//   beads <label>   8 catalog beads (two of them archived); ids in e2e/.tmp/<label>.seed.json
//   usage <label>   10 small designs: 7 use "Used By Seven", 2 use "Used By Two", 1 uses "Archived Used"
//   big <label>     one 150 × 200 loom design, 12 colours, ~48 % background (row 24, row 20)
//   fill500 <label> creates designs until the server answers 409 `limit` (row (d)); reports the count
//
// Sign-up sends `Origin: http://localhost:5173`, the origin Better Auth trusts in local dev.
// Everything under e2e/.tmp/ is throwaway and is deleted after the run.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TMP = path.join(path.dirname(fileURLToPath(import.meta.url)), ".tmp");
const BASE = process.env.BASE ?? "http://localhost:5192";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error(`BASE must be a local origin, got ${BASE}`);
const [mode, label = "main"] = process.argv.slice(2);
fs.mkdirSync(TMP, { recursive: true });
const jarFile = path.join(TMP, `${label}.cookies`);
const seedFile = path.join(TMP, `${label}.seed.json`);
const out = fs.existsSync(seedFile) ? JSON.parse(fs.readFileSync(seedFile, "utf8")) : {};
const save = () => fs.writeFileSync(seedFile, JSON.stringify(out, null, 2));

/** Session cookies from a Set-Cookie list → { name: value }. */
function parseSetCookie(list) {
  const jar = {};
  for (const c of list) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return jar;
}
const jar = () => JSON.parse(fs.readFileSync(jarFile, "utf8"));
const cookieHeader = () => Object.entries(jar()).map(([k, v]) => `${k}=${v}`).join("; ");

async function post(p, fields) {
  const r = await fetch(BASE + p, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: cookieHeader(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
  return { status: r.status, location: r.headers.get("location") };
}
async function bead(name, colorHex, sizeLabel) {
  const r = await post("/catalog/new", { intent: "create", name, brand: "E2E", colorHex, sizeLabel, shape: "round", unit: "g" });
  if (r.status !== 302 || !r.location) throw new Error(`bead ${name}: HTTP ${r.status}`);
  return r.location.split("?")[0].split("/").pop();
}
async function design(name, beadKey, cols, rows) {
  const r = await post("/designs/new", { intent: "create", name, stitch: "loom", bead: beadKey, cols: String(cols), rows: String(rows), wristCm: "16,5" });
  if (r.status !== 302 || !r.location) throw new Error(`design ${name}: HTTP ${r.status}`);
  return r.location.split("/").pop();
}
async function saveGrid(id, body) {
  const g = await fetch(`${BASE}/designs/${id}/save`, { headers: { cookie: cookieHeader() } });
  const { revision } = await g.json();
  const r = await fetch(`${BASE}/designs/${id}/save`, {
    method: "POST",
    headers: { cookie: cookieHeader(), "content-type": "application/json" },
    body: JSON.stringify({ ...body, revision }),
  });
  if (r.status !== 200) throw new Error(`save ${id}: HTTP ${r.status} ${await r.text()}`);
}

if (mode === "signup") {
  const email = `e2e+${label}-${Date.now()}@example.test`;
  const password = `e2e-${crypto.randomBytes(12).toString("hex")}`;
  const r = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    body: JSON.stringify({ email, password, name: `E2E ${label}` }),
  });
  if (r.status !== 200) throw new Error(`sign-up: HTTP ${r.status} ${await r.text()}`);
  const cookies = parseSetCookie(r.headers.getSetCookie());
  fs.writeFileSync(jarFile, JSON.stringify(cookies));
  const pw = Object.entries(cookies).map(([name, value]) => ({ name, value, domain: "localhost", path: "/", httpOnly: true, secure: false, sameSite: "Lax" }));
  fs.writeFileSync(
    path.join(TMP, `${label}.login.js`),
    `async (page) => { await page.context().addCookies(${JSON.stringify(pw)}); return 'ok'; }\n`,
  );
  out.email = email;
  out.userId = (await r.json()).user?.id;
}

if (mode === "locale") {
  // The app's own /preferences calls Better Auth's update-user with the page's Origin; on a dev server that is
  // not on :5173 Better Auth refuses it, so user.locale (which wins over the cookie) would not change.
  const locale = process.argv[4];
  if (locale !== "en" && locale !== "pl") throw new Error("locale must be en or pl");
  const r = await fetch(`${BASE}/api/auth/update-user`, {
    method: "POST",
    headers: { cookie: cookieHeader(), origin: "http://localhost:5173", "content-type": "application/json" },
    body: JSON.stringify({ locale }),
  });
  if (r.status !== 200) throw new Error(`update-user: HTTP ${r.status}`);
  const fresh = parseSetCookie(r.headers.getSetCookie());
  fs.writeFileSync(jarFile, JSON.stringify({ ...jar(), ...fresh }));
  out.locale = locale;
}

if (mode === "beads") {
  out.beads = {
    black: await bead("E2E Black 11/0", "#111111", "11/0"),
    white: await bead("E2E White 11/0", "#fafafa", "11/0"),
    red8: await bead("E2E Red 8/0", "#c0392b", "8/0"),
    archivedTeal: await bead("E2E Archived Teal 11/0", "#1abc9c", "11/0"),
    usedBySeven: await bead("E2E Used By Seven 11/0", "#8e44ad", "11/0"),
    usedByTwo: await bead("E2E Used By Two 11/0", "#f39c12", "11/0"),
    archivedUsed: await bead("E2E Archived Used 11/0", "#2c3e50", "11/0"),
    unused: await bead("E2E Unused 11/0", "#27ae60", "11/0"),
  };
  out.archived = {};
  for (const k of ["archivedTeal"]) out.archived[k] = (await post(`/catalog/${out.beads[k]}`, { intent: "archive" })).status;
}

if (mode === "usage") {
  const B = out.beads;
  out.usage = [];
  const mk = async (name, beadIds) => {
    const id = await design(name, "round-11", 10, 20);
    const palette = beadIds.map((beadId, i) => ({ kind: "bead", beadId, symbol: "ABCDEFG"[i] }));
    const grid = Array.from({ length: 200 }, (_, i) => String(i % beadIds.length)).join("");
    await saveGrid(id, { cols: 10, rows: 20, grid, mask: null, palette });
    out.usage.push({ id, name });
  };
  for (let i = 1; i <= 7; i++) await mk(`E2E seven ${i}`, [B.usedBySeven, B.black, B.white]);
  for (let i = 1; i <= 2; i++) await mk(`E2E two ${i}`, [B.usedByTwo, B.white]);
  await mk("E2E archived-used", [B.archivedUsed, B.black]);
  // Archived after it is in a design: the "already archived" variant of the in-use dialog.
  out.archived = { ...out.archived, archivedUsed: (await post(`/catalog/${B.archivedUsed}`, { intent: "archive" })).status };
}

if (mode === "big") {
  const id = await design("E2E big 150x200", "round-11", 150, 200);
  const hexes = ["#f5f5f5", "#111111", "#c0392b", "#2980b9", "#27ae60", "#f1c40f", "#e67e22", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad"];
  const palette = hexes.map((hex, i) => ({ kind: "custom", hex, label: `C${i}`, symbol: "ABCDEFGHJKLM"[i] }));
  let grid = "";
  for (let r = 0; r < 200; r++) {
    for (let c = 0; c < 150; c++) {
      const band = ((r + c) >> 3) % 2; // diagonal bands: half background
      grid += band === 0 ? "0" : String.fromCharCode(48 + 1 + ((r * 3 + c) % 11)); // "1".."9", ":"..
    }
  }
  // Characters past "9" must use the grid alphabet ("A" = 10, "B" = 11).
  grid = grid.replace(/:/g, "A").replace(/;/g, "B");
  await saveGrid(id, { cols: 150, rows: 200, grid, mask: null, palette });
  out.big = id;
}

if (mode === "fill500") {
  let n = 0;
  let last;
  for (;;) {
    const r = await post("/designs/new", { intent: "create", name: `E2E bulk ${n + 1}`, stitch: "loom", bead: "round-11", cols: "4", rows: "4" });
    last = r.status;
    if (r.status !== 302) break;
    if (++n > 600) break;
  }
  out.bulkCreated = n;
  out.bulkStopStatus = last;
}

save();
console.log(JSON.stringify(out, null, 2));
