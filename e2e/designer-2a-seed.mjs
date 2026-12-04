// Seeds data for the designer smoke runs (`e2e/designer-2a.smoke.md`, `e2e/designer-2b.smoke.md`) through the
// app's own routes on a LOCAL dev or preview server. Never point it at a deployed host.
//
// It runs INSIDE the browser page, so the session cookie stays in the browser context: this module never sees,
// prints or writes a cookie, token or password, and writes no file at all. It returns only ids.
//
// Use it through `e2e/designer-login.js` (a Playwright MCP `browser_run_code_unsafe` function), which signs a
// throwaway user up in the page's own context and then calls `seed()` here:
//
//   await page.evaluate(async (modes) => (await import('/e2e/designer-2a-seed.mjs')).seed(modes), ['beads', 'big']);
//
// Modes (run in the order given; "usage" needs "beads" in the same call):
//   beads    8 catalog beads (two of them archived)                       → { beads: { black, white, … }, archived }
//   usage    10 small designs: 7 use "Used By Seven", 2 use "Used By Two", 1 uses "Archived Used" → { usage: [{ id, name }] }
//   big      one 150 × 200 loom design, 12 colours, ~48 % background      → { big: id }
//   bigMask  "big" again, every 5th row locked (20 % of cells)           → { bigMask: id }
//   bigEmpty 150 × 200 loom design, the same 12 colours, every cell empty → { bigEmpty: id }
//   small    one 20 × 40 loom design, 2 colours                           → { small: id }
//
// Phase 3a modes (plan docs/plans/beadbrush-parity-phase-3a.md, step 3a.0). They need the 3a server (stitch enum
// with peyote and brick, step 3a.4); before that /designs/new answers 400 and the mode throws. Bead: cylinder 11/0.
//   peyote6x4  6 × 4 peyote (even count), 3 colours + 1 empty cell, the word-chart fixture  → { peyote6x4: id }
//              Grid, top row first (k0…k3): "AABBCC" "ABBCC_" "CCCAAA" "BBAAAA" (A Black, B Red, C Blue).
//              Expected chart text: test/beading-word-chart.test.ts "word chart of the 6 × 4 peyote seed".
//   peyote7x4  7 × 4 peyote (odd count), 2 colours in columns                → { peyote7x4: id }
//   brick5x3   5 × 3 brick, 2 colours, row k filled with colour k % 2        → { brick5x3: id }
//   bigPeyote  150 × 200 peyote, the 12 colours and bands of "big"           → { bigPeyote: id } (P3, P4)
//   bigBrick   150 × 200 brick, the same                                     → { bigBrick: id } (P3, P4)
//   bigPeyoteEmpty / bigBrickEmpty  150 × 200, the 12 colours, every cell empty (N2 whole-grid fill, step 3a.9)
//              → { bigPeyoteEmpty: id } / { bigBrickEmpty: id }
//   wordPeyote 30 × 1 000 peyote, every bead differs from its chart neighbours (P5) → { wordPeyote: id }
//
// On a production preview (`vite preview`) `/e2e/` is not served: in the same run_code call, before designer-login.js
// runs, route it to this file with `await ctx.route('**/e2e/designer-2a-seed.mjs', (r) => r.fulfill({ path:
// 'studio/e2e/designer-2a-seed.mjs', contentType: 'text/javascript' }))` (path relative to the project root).
//   fill500  creates designs until the server answers 409 `limit`         → { bulkCreated, bulkStopStatus }
//
// Requests are same-origin `fetch` calls from the page, so the browser adds the session cookie itself. Better Auth
// calls (sign-up, sign-in, update-user) are NOT made here: they need `Origin: TRUSTED_ORIGIN`, which a page cannot
// set; `designer-login.js` makes them with the context's `request`.

const LOCAL = /^(localhost|127\.0\.0\.1)$/;

/**
 * POST a form to a route action. The fetch follows the action's redirect, so the final URL is where the app sent
 * us (a page cannot read a Location header: `redirect: "manual"` gives an opaque response).
 * → { status, redirected, path } where `path` is the final pathname (no query) when the action redirected.
 */
async function action(path, fields) {
  const r = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
  await r.body?.cancel();
  return { status: r.status, redirected: r.redirected, path: r.redirected ? new URL(r.url).pathname : null };
}

async function bead(name, colorHex, sizeLabel) {
  const r = await action("/catalog/new", { intent: "create", name, brand: "E2E", colorHex, sizeLabel, shape: "round", unit: "g" });
  if (!r.path?.startsWith("/catalog/")) throw new Error(`bead ${name}: HTTP ${r.status}`);
  return r.path.split("/").pop();
}
async function design(name, beadKey, cols, rows, stitch = "loom") {
  const r = await action("/designs/new", { intent: "create", name, stitch, bead: beadKey, cols: String(cols), rows: String(rows), wristCm: "16,5" });
  if (!r.path?.startsWith("/designs/")) throw new Error(`design ${name}: HTTP ${r.status}`);
  return { id: r.path.split("/").pop(), status: r.status };
}
async function saveGrid(id, body) {
  const g = await fetch(`/designs/${id}/save`, { credentials: "same-origin" });
  const { revision } = await g.json();
  const r = await fetch(`/designs/${id}/save`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, revision }),
  });
  if (r.status !== 200) throw new Error(`save ${id}: HTTP ${r.status}`);
}

export async function seed(modes) {
  if (!LOCAL.test(location.hostname)) throw new Error(`designer-2a-seed.mjs: local hosts only, got ${location.hostname}`);
  const me = await (await fetch("/api/auth/get-session", { credentials: "same-origin" })).json().catch(() => null);
  if (!me?.user?.id) throw new Error("designer-2a-seed.mjs: not signed in in this context (run designer-login.js first)");
  const out = { userId: me.user.id };

  for (const mode of modes) {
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
      out.archived = { archivedTeal: (await action(`/catalog/${out.beads.archivedTeal}`, { intent: "archive" })).status };
    } else if (mode === "usage") {
      const B = out.beads;
      if (!B) throw new Error('"usage" needs "beads" earlier in the same call');
      out.usage = [];
      const mk = async (name, beadIds) => {
        const { id } = await design(name, "round-11", 10, 20);
        const palette = beadIds.map((beadId, i) => ({ kind: "bead", beadId, symbol: "ABCDEFG"[i] }));
        const grid = Array.from({ length: 200 }, (_, i) => String(i % beadIds.length)).join("");
        await saveGrid(id, { cols: 10, rows: 20, grid, mask: null, palette });
        out.usage.push({ id, name });
      };
      for (let i = 1; i <= 7; i++) await mk(`E2E seven ${i}`, [B.usedBySeven, B.black, B.white]);
      for (let i = 1; i <= 2; i++) await mk(`E2E two ${i}`, [B.usedByTwo, B.white]);
      await mk("E2E archived-used", [B.archivedUsed, B.black]);
      // Archived after it is in a design: the "already archived" variant of the in-use dialog.
      out.archived = { ...out.archived, archivedUsed: (await action(`/catalog/${B.archivedUsed}`, { intent: "archive" })).status };
    } else if (mode === "big") {
      const { id } = await design("E2E big 150x200", "round-11", 150, 200);
      const hexes = ["#f5f5f5", "#111111", "#c0392b", "#2980b9", "#27ae60", "#f1c40f", "#e67e22", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad"];
      const palette = hexes.map((hex, i) => ({ kind: "custom", hex, label: `C${i}`, symbol: "ABCDEFGHJKLM"[i] }));
      let grid = "";
      for (let r = 0; r < 200; r++) {
        for (let c = 0; c < 150; c++) {
          const band = ((r + c) >> 3) % 2; // diagonal bands: half background
          const k = 1 + ((r * 3 + c) % 11); // 1..11
          grid += band === 0 ? "0" : k < 10 ? String(k) : "AB"[k - 10]; // grid alphabet: "A" = 10, "B" = 11
        }
      }
      await saveGrid(id, { cols: 150, rows: 200, grid, mask: null, palette });
      out.big = id;
    } else if (mode === "bigMask") {
      // The "big" design again (own id), with every 5th row locked: 40 rows × 150 = 6 000 cells = 20 % (N1, step 2b.7).
      // Mask text: 6 cells per character, so a 150-cell row is 25 characters ("_" = 6 locked, "A" = none).
      const { id } = await design("E2E big masked 150x200", "round-11", 150, 200);
      const hexes = ["#f5f5f5", "#111111", "#c0392b", "#2980b9", "#27ae60", "#f1c40f", "#e67e22", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad"];
      const palette = hexes.map((hex, i) => ({ kind: "custom", hex, label: `C${i}`, symbol: "ABCDEFGHJKLM"[i] }));
      let grid = "";
      for (let r = 0; r < 200; r++) {
        for (let c = 0; c < 150; c++) {
          const band = ((r + c) >> 3) % 2;
          const k = 1 + ((r * 3 + c) % 11);
          grid += band === 0 ? "0" : k < 10 ? String(k) : "AB"[k - 10];
        }
      }
      let mask = "";
      for (let r = 0; r < 200; r++) mask += (r % 5 === 0 ? "_" : "A").repeat(25);
      await saveGrid(id, { cols: 150, rows: 200, grid, mask, palette });
      out.bigMask = id;
    } else if (mode === "bigEmpty") {
      // 150 × 200, the same 12 colours, every cell empty (B18 "fill of the whole empty grid", step 2b.7).
      const { id } = await design("E2E big empty 150x200", "round-11", 150, 200);
      const hexes = ["#f5f5f5", "#111111", "#c0392b", "#2980b9", "#27ae60", "#f1c40f", "#e67e22", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad"];
      const palette = hexes.map((hex, i) => ({ kind: "custom", hex, label: `C${i}`, symbol: "ABCDEFGHJKLM"[i] }));
      await saveGrid(id, { cols: 150, rows: 200, grid: ".".repeat(30000), mask: null, palette });
      out.bigEmpty = id;
    } else if (mode === "peyote6x4") {
      const { id } = await design("E2E peyote 6x4", "cyl-11", 6, 4, "peyote");
      const palette = [
        { kind: "custom", hex: "#111111", label: "Black", symbol: "A" },
        { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
        { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "C" },
      ];
      // "." is an empty cell. Must stay equal to SEED in test/beading-word-chart.test.ts.
      await saveGrid(id, { cols: 6, rows: 4, grid: "001122" + "01122." + "222000" + "110000", mask: null, palette });
      out.peyote6x4 = id;
    } else if (mode === "peyote7x4") {
      const { id } = await design("E2E peyote 7x4", "cyl-11", 7, 4, "peyote");
      const palette = [{ kind: "custom", hex: "#c0392b", label: "R", symbol: "A" }, { kind: "custom", hex: "#2980b9", label: "B", symbol: "B" }];
      await saveGrid(id, { cols: 7, rows: 4, grid: Array.from({ length: 28 }, (_, i) => String((i % 7) % 2)).join(""), mask: null, palette });
      out.peyote7x4 = id;
    } else if (mode === "brick5x3") {
      const { id } = await design("E2E brick 5x3", "cyl-11", 5, 3, "brick");
      const palette = [{ kind: "custom", hex: "#c0392b", label: "R", symbol: "A" }, { kind: "custom", hex: "#2980b9", label: "B", symbol: "B" }];
      await saveGrid(id, { cols: 5, rows: 3, grid: Array.from({ length: 15 }, (_, i) => String(Math.floor(i / 5) % 2)).join(""), mask: null, palette });
      out.brick5x3 = id;
    } else if (mode === "bigPeyote" || mode === "bigBrick") {
      const stitch = mode === "bigPeyote" ? "peyote" : "brick";
      const { id } = await design(`E2E big ${stitch} 150x200`, "cyl-11", 150, 200, stitch);
      const hexes = ["#f5f5f5", "#111111", "#c0392b", "#2980b9", "#27ae60", "#f1c40f", "#e67e22", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad"];
      const palette = hexes.map((hex, i) => ({ kind: "custom", hex, label: `C${i}`, symbol: "ABCDEFGHJKLM"[i] }));
      let grid = "";
      for (let r = 0; r < 200; r++) {
        for (let c = 0; c < 150; c++) {
          const band = ((r + c) >> 3) % 2;
          const k = 1 + ((r * 3 + c) % 11);
          grid += band === 0 ? "0" : k < 10 ? String(k) : "AB"[k - 10];
        }
      }
      await saveGrid(id, { cols: 150, rows: 200, grid, mask: null, palette });
      out[mode] = id;
    } else if (mode === "bigPeyoteEmpty" || mode === "bigBrickEmpty") {
      const stitch = mode === "bigPeyoteEmpty" ? "peyote" : "brick";
      const { id } = await design(`E2E big empty ${stitch} 150x200`, "cyl-11", 150, 200, stitch);
      const hexes = ["#f5f5f5", "#111111", "#c0392b", "#2980b9", "#27ae60", "#f1c40f", "#e67e22", "#16a085", "#7f8c8d", "#d35400", "#2c3e50", "#8e44ad"];
      const palette = hexes.map((hex, i) => ({ kind: "custom", hex, label: `C${i}`, symbol: "ABCDEFGHJKLM"[i] }));
      await saveGrid(id, { cols: 150, rows: 200, grid: ".".repeat(30000), mask: null, palette });
      out[mode] = id;
    } else if (mode === "wordPeyote") {
      // Colour (c + 2k) % 3: neighbours along every chart line differ, so 30 000 runs (P5 worst case).
      const { id } = await design("E2E word chart 30x1000", "cyl-11", 30, 1000, "peyote");
      const palette = ["#111111", "#c0392b", "#2980b9"].map((hex, i) => ({ kind: "custom", hex, label: `W${i}`, symbol: "ABC"[i] }));
      let grid = "";
      for (let k = 0; k < 1000; k++) for (let c = 0; c < 30; c++) grid += String((c + 2 * k) % 3);
      await saveGrid(id, { cols: 30, rows: 1000, grid, mask: null, palette });
      out.wordPeyote = id;
    } else if (mode === "small") {
      const { id } = await design("E2E small 20x40", "round-11", 20, 40);
      const palette = [{ kind: "custom", hex: "#c0392b", label: "R", symbol: "A" }, { kind: "custom", hex: "#2980b9", label: "B", symbol: "B" }];
      await saveGrid(id, { cols: 20, rows: 40, grid: Array.from({ length: 800 }, (_, i) => String(i % 2)).join(""), mask: null, palette });
      out.small = id;
    } else if (mode === "fill500") {
      let n = 0;
      let last;
      for (;;) {
        const r = await action("/designs/new", { intent: "create", name: `E2E bulk ${n + 1}`, stitch: "loom", bead: "round-11", cols: "4", rows: "4" });
        last = r.status;
        if (!r.path?.startsWith("/designs/") || r.path === "/designs/new") break;
        if (++n > 600) break;
      }
      out.bulkCreated = n;
      out.bulkStopStatus = last;
    } else {
      throw new Error(`designer-2a-seed.mjs: unknown mode ${mode}`);
    }
  }
  return out;
}
