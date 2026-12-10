// The decision part of the 3D bundle budget check (spec #170, ADR 0013 Q8, issue #180; two lazy entries since spec #201,
// ADR 0014 Q10, issue #204). Pure: no file, no network, no node: import, so test/bead-3d-budget.test.ts runs it in workerd
// on fixtures. The runner that reads `build/` and feeds it is scripts/check-bead-3d-budget.mjs; the discovery method is in
// docs/research/2026-12-09-bead-3d-probes.md section 2.

/**
 * The static chunk edges of one built JS chunk, as file names, each once, in order of appearance. Rolldown writes
 * `from"./x.js"` and also the bare side-effect form `import"./x.js"` (a `from`-only reader misses those). A dynamic
 * `import("./x.js")`, a parent path and a non-js file are not static edges. A string of app text that looks like an edge
 * would be a false positive; accepted (probe note).
 * @param {string} code
 * @returns {string[]}
 */
export function staticImports(code) {
  const names = new Set();
  for (const m of code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"'/]+\.js)["']/g)) names.add(m[1]);
  return [...names];
}

// String literals that no minifier changes and that only 3D code holds: our GLSL version line (bead-gl.client.ts), a
// warning OGL prints (node_modules/ogl/src/core/Program.js), `RENDER_MARKER` (the error of buildBeadMesh in
// app/lib/beading/bead-3d-render.ts, which holds the mesh, the passes and the turning), `GL_MARKER` (the error of
// openBeadCanvas in app/lib/beading/bead-gl.client.ts, the GL code the lazy chunks share) and `DESIGN_3D_MARKER`
// (app/lib/beading/design-3d.client.ts). test/bead-3d-budget.test.ts checks the copies of the last three against the app.
// Names are not enough: 3D code merged into a shared chunk would carry an unrelated name, but its literals come along.
const SHARED_MARKERS = [
  "#version 300 es",
  "More than 100 program warnings - stopping logs.",
  "bead-3d render: segs must be a whole number of at least 3 and arcSteps of at least 1",
  "bead-gl: WebGL2 is not available",
];
const DESIGN_3D_MARKER = "design-3d: the whole Design";

/**
 * The lazy entries, one per dynamically imported 3D module: its `name` (the module, which names its chunk), the markers that
 * must be found in its closure, and the closure's budget in gzip bytes (ADR 0013: at most 30 kB; ADR 0014: at most 35 kB;
 * Vite prints kB as 1000 bytes, so this is the stricter reading).
 */
const LAZY_ENTRIES = [
  { name: "bead-3d.client", markers: SHARED_MARKERS, budget: 30_000 },
  { name: "design-3d.client", markers: [...SHARED_MARKERS, DESIGN_3D_MARKER], budget: 35_000 },
];

/** Every marker of every lazy entry: none of them may be in the Worker bundle or in a chunk loaded up front. */
export const MARKERS = [...new Set(LAZY_ENTRIES.flatMap((entry) => entry.markers))];

/** Which of MARKERS a chunk's text holds. */
export function markersIn(code) {
  return MARKERS.filter((marker) => code.includes(marker));
}

/**
 * Whether `name` is the chunk file of the lazy entry `entry`, `<entry>-<hash>.js` (Rolldown names a dynamic entry after its
 * module).
 * @param {string} name
 * @param {string} [entry]
 */
export function isLazyChunkName(name, entry = "bead-3d.client") {
  return name.startsWith(`${entry}-`) && /^[\w-]+\.js$/.test(name.slice(entry.length + 1));
}

/**
 * @typedef {{ gzip: number, imports: string[], markers: string[] }} ClientChunk
 *   gzip size of the file, its static edges (see staticImports) and the MARKERS its text holds
 * @typedef {{ client: Record<string, ClientChunk>, staticSet: string[], server: Record<string, { markers: string[] }> }} BuildFacts
 *   client: every chunk of build/client/assets by file name; staticSet: what the browser loads up front (the manifest);
 *   server: every .js file of build/server by path, with its MARKERS
 * @typedef {{ kind: string, message: string, [key: string]: unknown }} Breach
 * @typedef {{ name: string, budget: number, lazyChunk: string | null, lazyGzip: number, lazyChunks: string[] }} EntryReport
 *   one lazy entry: its chunk (null when there is not exactly one), and the weight and files of its closure
 */

/**
 * Lists the breaches of the 3D budget in a build: any 3D marker in the Worker bundle or in a chunk loaded up front, and for
 * each lazy entry its chunk (not exactly one, or loaded up front, or its markers not found), and its gzip weight, counted
 * over the lazy chunk plus the chunks of its static closure that the browser does not load up front anyway. A chunk both
 * entries import counts toward both. Fails closed: an edge to a chunk that is not in the build is a breach, not a zero.
 * @param {BuildFacts} build
 * @returns {{ breaches: Breach[], entries: EntryReport[] }}
 */
export function checkBudget(build) {
  const staticSet = new Set(build.staticSet);
  /** @type {Breach[]} */
  const breaches = [];

  for (const name of build.staticSet) {
    if (!build.client[name]) breaches.push({ kind: "unknown-chunk", from: "the manifest", chunk: name, message: `the manifest loads ${name}, which is not in build/client/assets` });
  }
  for (const name of staticSet) {
    for (const marker of build.client[name]?.markers ?? [])
      breaches.push({ kind: "marker-in-static", chunk: name, marker, message: `3D code (${JSON.stringify(marker)}) is in ${name}, which the browser loads up front` });
  }
  for (const [file, { markers }] of Object.entries(build.server)) {
    for (const marker of markers)
      breaches.push({ kind: "marker-in-server", file, marker, message: `3D code (${JSON.stringify(marker)}) is in the Worker bundle, build/server/${file}` });
  }

  const entries = LAZY_ENTRIES.map((entry) => checkEntry(build, staticSet, entry, breaches));
  return { breaches, entries };
}

/**
 * The part of `checkBudget` for one lazy entry; adds what it finds to `breaches`.
 * @param {BuildFacts} build
 * @param {Set<string>} staticSet
 * @param {{ name: string, markers: string[], budget: number }} entry
 * @param {Breach[]} breaches
 * @returns {EntryReport}
 */
function checkEntry(build, staticSet, { name: entry, markers, budget }, breaches) {
  const lazyNames = Object.keys(build.client).filter((name) => isLazyChunkName(name, entry));
  if (lazyNames.length !== 1) {
    breaches.push({ kind: "lazy-chunk-count", entry, found: lazyNames, message: `expected exactly one ${entry}-<hash>.js chunk, found ${lazyNames.length}${lazyNames.length ? `: ${lazyNames.join(", ")}` : ""}` });
    return { name: entry, budget, lazyChunk: null, lazyGzip: 0, lazyChunks: [] };
  }
  const lazyChunk = lazyNames[0];
  if (staticSet.has(lazyChunk))
    breaches.push({ kind: "lazy-loaded-up-front", entry, chunk: lazyChunk, message: `${lazyChunk} is loaded up front by the browser, not on demand` });

  // The lazy chunk and its static closure, minus what the browser loads up front anyway.
  const own = new Set([lazyChunk]);
  const seen = new Set([lazyChunk]);
  const queue = [lazyChunk];
  while (queue.length) {
    const from = queue.shift();
    for (const to of build.client[from].imports) {
      if (seen.has(to)) continue;
      seen.add(to);
      if (!build.client[to]) {
        breaches.push({ kind: "unknown-chunk", from, chunk: to, message: `${from} imports ${to}, which is not in build/client/assets` });
        continue;
      }
      if (staticSet.has(to)) continue; // loaded up front, so its imports are too
      own.add(to);
      queue.push(to);
    }
  }
  const lazyChunks = [...own];
  const lazyGzip = lazyChunks.reduce((sum, name) => sum + build.client[name].gzip, 0);

  const found = new Set(lazyChunks.flatMap((name) => build.client[name].markers));
  for (const marker of markers) {
    if (!found.has(marker))
      breaches.push({ kind: "marker-missing", entry, marker, message: `the 3D marker ${JSON.stringify(marker)} is not in the ${entry} closure, so this check cannot see the 3D code` });
  }
  if (lazyGzip > budget)
    breaches.push({ kind: "lazy-over-budget", entry, gzip: lazyGzip, budget, message: `${entry} is ${lazyGzip} bytes gzip over ${lazyChunks.length} chunk(s), budget ${budget}` });

  return { name: entry, budget, lazyChunk, lazyGzip, lazyChunks };
}

const MANIFEST_PREFIX = "window.__reactRouterManifest=";

/**
 * The chunks the browser loads up front, as file names: the entry and, for every route, its module and its `imports`
 * (React Router's transitive static closure; it never lists dynamic imports). Every route, not only the editor's chain, so
 * a renamed route cannot leave the check looking at nothing: no route may load the 3D code up front.
 * @param {string} text the content of `build/client/assets/manifest-<hash>.js`
 * @returns {string[]}
 */
export function staticSetFromManifest(text) {
  const body = text.trim().replace(/;$/, "");
  if (!body.startsWith(MANIFEST_PREFIX)) throw new Error(`not the React Router manifest (no ${MANIFEST_PREFIX} prefix)`);
  const manifest = JSON.parse(body.slice(MANIFEST_PREFIX.length));
  const routes = Object.values(manifest.routes ?? {});
  if (routes.length === 0) throw new Error("the manifest has no routes");
  const names = new Set();
  const add = (entry) => {
    for (const path of [entry.module, ...(entry.imports ?? [])]) names.add(path.slice(path.lastIndexOf("/") + 1));
  };
  add(manifest.entry);
  for (const route of routes) add(route);
  return [...names];
}
