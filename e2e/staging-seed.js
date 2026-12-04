/*
 * Cimelia Studio: synthetic data for STAGING (plan docs/plans/studio-staging.md §3.8, D9; smoke rows L6 to L8, Y11).
 *
 * A classic script: paste all of it into the DevTools console of a staging tab, signed in to Cloudflare Access and to
 * your staging Studio account, and press Enter. It creates, through the app's own forms:
 *   beads      8 catalog beads (2 archived)
 *   usage      10 small loom designs that use those beads
 *   small      one 20 x 40 loom design, 2 colours
 *   inventory  3 categories, 2 locations, 20 stock items (6 below their low-stock level)
 * Every name starts with "Sample". A second run creates nothing new: it looks each name up first and reuses it.
 *
 * Where it runs: only on localhost, 127.0.0.1 or exactly preview-studio.cimelia.pl, and only on a page whose
 * <meta name="robots"> says noindex (the staging marker, rendered only when APP_ENV is "staging"). It refuses
 * studio.cimelia.pl, inventory.cimelia.pl and any *.workers.dev host by name, before it sends any request.
 *
 * What it never does: read, print or write a cookie, token or password; write a file; call another origin. Requests
 * are same-origin fetches, so the browser adds the session itself. It prints ids and counts only.
 *
 * Result: printed with console.log, kept in window.__stagingSeedResult, and the value of the pasted expression.
 */
(async () => {
  "use strict";

  // ---- host guard: before any request -------------------------------------------------------------------------
  const host = location.hostname;
  const PRODUCTION = ["studio.cimelia.pl", "inventory.cimelia.pl"];
  if (PRODUCTION.includes(host) || host === "workers.dev" || host.endsWith(".workers.dev")) {
    throw new Error(`staging-seed.js: refused on ${host}: that is production`);
  }
  const ALLOWED = ["localhost", "127.0.0.1", "preview-studio.cimelia.pl"];
  if (!ALLOWED.includes(host)) throw new Error(`staging-seed.js: refused on ${host}: staging and local hosts only`);
  if (location.protocol !== "https:" && host === "preview-studio.cimelia.pl") {
    throw new Error("staging-seed.js: refused: staging is served over https only");
  }
  const robots = document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "";
  if (!/(^|[\s,])noindex([\s,]|$)/i.test(robots)) {
    throw new Error("staging-seed.js: refused: this page has no noindex robots meta tag, so it is not staging");
  }

  // ---- same-origin helpers --------------------------------------------------------------------------------------
  const get = async (path) => {
    const r = await fetch(path, { credentials: "same-origin" });
    if (!r.ok) throw new Error(`GET ${path.split("?")[0]}: HTTP ${r.status}`);
    return r;
  };
  /** Parses the page at `path` and maps the exact text of each link that matches `selector` to the id in its href. */
  const linkNames = async (path, selector, idPattern) => {
    const html = await (await get(path)).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const out = new Map();
    for (const a of doc.querySelectorAll(selector)) {
      const m = idPattern.exec(a.getAttribute("href") ?? "");
      const name = a.textContent.trim();
      if (m && name && !out.has(name)) out.set(name, m[1]);
    }
    return out;
  };
  /** POSTs a form to a route action; the fetch follows the action's redirect, so `path` is where the app sent us. */
  const post = async (path, fields) => {
    const r = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    });
    await r.body?.cancel();
    return { status: r.status, path: r.redirected ? new URL(r.url).pathname : null };
  };
  const idFrom = (r, prefix, what) => {
    if (!r.path?.startsWith(prefix) || r.path === `${prefix}new`) throw new Error(`${what}: HTTP ${r.status}`);
    return r.path.slice(prefix.length);
  };

  const session = await (await get("/api/auth/get-session")).json().catch(() => null);
  if (!session?.user?.id) throw new Error("staging-seed.js: not signed in to Studio in this tab");
  const result = { userId: session.user.id, created: {}, reused: {} };
  const count = (kind, wasCreated) => {
    const bucket = wasCreated ? result.created : result.reused;
    bucket[kind] = (bucket[kind] ?? 0) + 1;
  };

  // ---- beads ------------------------------------------------------------------------------------------------------
  // The bead picker route answers JSON: at most 40 beads, archived ones included with showArchived=1.
  const pickerRes = await get("/designs/bead-picker?q=Sample&showArchived=1");
  if (!(pickerRes.headers.get("content-type") ?? "").includes("json")) throw new Error("bead picker did not answer JSON");
  const beadByName = new Map((await pickerRes.json()).map((b) => [b.name, b.id]));
  const BEADS = [
    ["black", "Sample Black 11/0", "#111111", "11/0", false],
    ["white", "Sample White 11/0", "#fafafa", "11/0", false],
    ["red8", "Sample Red 8/0", "#c0392b", "8/0", false],
    ["teal", "Sample Archived Teal 11/0", "#1abc9c", "11/0", true],
    ["purple", "Sample Purple 11/0", "#8e44ad", "11/0", false],
    ["amber", "Sample Amber 11/0", "#f39c12", "11/0", false],
    ["navy", "Sample Archived Navy 11/0", "#2c3e50", "11/0", true],
    ["green", "Sample Green 11/0", "#27ae60", "11/0", false],
  ];
  const beads = {};
  const toArchive = [];
  for (const [key, name, colorHex, sizeLabel, archive] of BEADS) {
    if (beadByName.has(name)) {
      beads[key] = beadByName.get(name);
      count("beads", false);
      continue;
    }
    const r = await post("/catalog/new", { intent: "create", name, brand: "Sample", colorHex, sizeLabel, shape: "round", unit: "g" });
    beads[key] = idFrom(r, "/catalog/", `bead ${name}`);
    count("beads", true);
    if (archive) toArchive.push(key);
  }
  result.beads = beads;

  // ---- designs: usage and small -----------------------------------------------------------------------------------
  const designByName = await linkNames("/designs?q=Sample&limit=100", "a[data-card-link]", /^\/designs\/([^/?#]+)$/);
  const saveGrid = async (id, body) => {
    const { revision } = await (await get(`/designs/${id}/save`)).json();
    const r = await fetch(`/designs/${id}/save`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, revision }),
    });
    await r.body?.cancel();
    if (r.status !== 200) throw new Error(`save design: HTTP ${r.status}`);
  };
  const design = async (name, cols, rows, grid, palette) => {
    if (designByName.has(name)) {
      count("designs", false);
      return designByName.get(name);
    }
    const r = await post("/designs/new", { intent: "create", name, stitch: "loom", bead: "round-11", cols: String(cols), rows: String(rows), wristCm: "16,5" });
    const id = idFrom(r, "/designs/", `design ${name}`);
    await saveGrid(id, { cols, rows, grid, mask: null, palette });
    count("designs", true);
    return id;
  };
  const usageDesign = (name, keys) =>
    design(
      name,
      10,
      20,
      Array.from({ length: 200 }, (_, i) => String(i % keys.length)).join(""),
      keys.map((k, i) => ({ kind: "bead", beadId: beads[k], symbol: "ABCDEFG"[i] })),
    );
  result.usage = [];
  for (let i = 1; i <= 7; i++) result.usage.push(await usageDesign(`Sample usage purple ${String(i).padStart(2, "0")}`, ["purple", "black", "white"]));
  for (let i = 1; i <= 2; i++) result.usage.push(await usageDesign(`Sample usage amber ${String(i).padStart(2, "0")}`, ["amber", "white"]));
  result.usage.push(await usageDesign("Sample usage archived navy", ["navy", "black"]));
  result.small = await design(
    "Sample small 20x40",
    20,
    40,
    Array.from({ length: 800 }, (_, i) => String(i % 2)).join(""),
    [
      { kind: "custom", hex: "#c0392b", label: "R", symbol: "A" },
      { kind: "custom", hex: "#2980b9", label: "B", symbol: "B" },
    ],
  );
  // Archived only after the designs use them, and only the beads this run created (a rerun changes nothing).
  for (const key of toArchive) {
    const r = await post(`/catalog/${beads[key]}`, { intent: "archive" });
    if (r.status >= 400) throw new Error(`archive bead: HTTP ${r.status}`);
  }
  result.archived = toArchive.length;

  // ---- inventory: categories, locations, items --------------------------------------------------------------------
  const ensureNamed = async (kind, listPath, idPattern, names, fields) => {
    let have = await linkNames(listPath, "a[href]", idPattern);
    const ids = {};
    for (const name of names) {
      if (!have.has(name)) {
        const r = await post(listPath, { intent: "create", name, ...fields(name) });
        if (r.status >= 400) throw new Error(`${kind} ${name}: HTTP ${r.status}`);
        have = await linkNames(listPath, "a[href]", idPattern);
        if (!have.has(name)) throw new Error(`${kind} ${name}: not listed after create`);
        count(kind, true);
      } else count(kind, false);
      ids[name] = have.get(name);
    }
    return ids;
  };
  const cats = await ensureNamed("categories", "/categories", /^\/\?categoryId=([^&#]+)$/, ["Sample Seed beads", "Sample Threads", "Sample Findings"], () => ({}));
  const locs = await ensureNamed("locations", "/locations", /^\/\?locationId=([^&#]+)$/, ["Sample Drawer A", "Sample Box 2"], () => ({ description: "Sample data" }));

  const itemByName = await linkNames("/?view=table&q=Sample&limit=200", "a[href^='/items/']", /^\/items\/([^/?#]+)$/);
  // [name, category, location, unit, quantity, minQuantity, sizeLabel, colorFamily]; 6 rows are below their minimum.
  const ITEMS = [
    ["Sample Toho 11/0 Opaque Black", "Sample Seed beads", "Sample Drawer A", "g", 42, 10, "11/0", "black"],
    ["Sample Toho 11/0 Opaque White", "Sample Seed beads", "Sample Drawer A", "g", 35, 10, "11/0", "white"],
    ["Sample Toho 11/0 Silver-Lined Gold", "Sample Seed beads", "Sample Drawer A", "g", 4, 10, "11/0", "gold"],
    ["Sample Toho 11/0 Transparent Red", "Sample Seed beads", "Sample Drawer A", "g", 18, 5, "11/0", "red"],
    ["Sample Toho 8/0 Matte Teal", "Sample Seed beads", "Sample Drawer A", "g", 2, 8, "8/0", "teal"],
    ["Sample Miyuki Delica 11/0 Blue", "Sample Seed beads", "Sample Drawer A", "g", 12, 5, "11/0", "blue"],
    ["Sample Miyuki Delica 11/0 Purple", "Sample Seed beads", "Sample Drawer A", "g", 1, 5, "11/0", "purple"],
    ["Sample Miyuki 15/0 Clear", "Sample Seed beads", "Sample Drawer A", "g", 9, 3, "15/0", "clear"],
    ["Sample Miyuki 6/0 Bronze", "Sample Seed beads", "Sample Drawer A", "g", 25, 5, "6/0", "bronze"],
    ["Sample Miyuki 11/0 Green AB", "Sample Seed beads", "Sample Drawer A", "g", 3, 5, "11/0", "green"],
    ["Sample Nymo D Black thread", "Sample Threads", "Sample Box 2", "spool", 3, 1, null, "black"],
    ["Sample Nymo D White thread", "Sample Threads", "Sample Box 2", "spool", 0, 1, null, "white"],
    ["Sample FireLine 6 lb Smoke", "Sample Threads", "Sample Box 2", "m", 40, 10, null, "gray"],
    ["Sample KO thread Beige", "Sample Threads", "Sample Box 2", "spool", 2, 1, null, "beige"],
    ["Sample Silk cord 1 mm Pink", "Sample Threads", "Sample Box 2", "m", 5, 2, null, "pink"],
    ["Sample Lobster clasp Silver", "Sample Findings", "Sample Box 2", "pcs", 24, 10, null, "silver"],
    ["Sample Jump rings 5 mm Gold", "Sample Findings", "Sample Box 2", "pcs", 3, 20, null, "gold"],
    ["Sample Crimp beads Silver", "Sample Findings", "Sample Box 2", "pcs", 60, 20, null, "silver"],
    ["Sample Ear hooks Bronze", "Sample Findings", "Sample Box 2", "pcs", 12, 6, null, "bronze"],
    ["Sample Magnetic clasp Black", "Sample Findings", "Sample Box 2", "pcs", 8, 4, null, "black"],
  ];
  result.items = [];
  result.belowMinimum = ITEMS.filter((r) => r[4] < r[5]).length;
  for (const [i, [name, cat, loc, unit, quantity, minQuantity, sizeLabel, colorFamily]] of ITEMS.entries()) {
    if (itemByName.has(name)) {
      result.items.push(itemByName.get(name));
      count("items", false);
      continue;
    }
    const fields = {
      intent: "create",
      name,
      brand: "Sample",
      manufacturerCode: `S-${String(i + 1).padStart(3, "0")}`,
      categoryId: cats[cat],
      locationId: locs[loc],
      unit,
      quantity: String(quantity),
      minQuantity: String(minQuantity),
      colorFamily,
    };
    if (sizeLabel) fields.sizeLabel = sizeLabel;
    result.items.push(idFrom(await post("/items/new", fields), "/items/", `item ${name}`));
    count("items", true);
  }
  result.categories = Object.values(cats);
  result.locations = Object.values(locs);

  window.__stagingSeedResult = result;
  console.log("staging-seed.js done", JSON.stringify({ created: result.created, reused: result.reused }));
  return result;
})();
