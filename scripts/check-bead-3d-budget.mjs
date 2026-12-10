// 3D bundle budget check (spec #170, ADR 0013 Q8, issue #180; spec #201, ADR 0014 Q10, issue #204). Reads the output of
// `pnpm build` and fails when 3D code (OGL, our GLSL) is in the Worker bundle or in a chunk the browser loads up front, or
// when a lazy entry (the Bead 3D view, the Design 3D view) is not one chunk or is over its budget.
// The decision is pure, in scripts/bead-3d-budget.mjs (unit-tested in test/bead-3d-budget.test.ts); this file only reads.
// Chunk discovery: docs/research/2026-12-09-bead-3d-probes.md section 2 (React Router's manifest for what loads up front,
// the chunk name for a lazy chunk, static imports for its closure, string literals for the content).
// usage: pnpm build && node scripts/check-bead-3d-budget.mjs [build dir, default build]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { checkBudget, markersIn, staticImports, staticSetFromManifest } from "./bead-3d-budget.mjs";

/** The built JS files under a directory (not source maps), as paths relative to it. */
function jsFiles(dir, recursive) {
  return readdirSync(dir, { recursive, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1));
}

function run(buildDir) {
  const assets = join(buildDir, "client", "assets");
  const names = jsFiles(assets, false);
  const manifests = names.filter((name) => /^manifest-[\w-]+\.js$/.test(name));
  if (manifests.length !== 1) throw new Error(`expected one manifest-<hash>.js in ${assets}, found ${manifests.length}; run pnpm build first`);

  /** @type {Record<string, { gzip: number, imports: string[], markers: string[] }>} */
  const client = {};
  for (const name of names) {
    const buffer = readFileSync(join(assets, name));
    const code = buffer.toString("utf8");
    client[name] = { gzip: gzipSync(buffer).length, imports: staticImports(code), markers: markersIn(code) };
  }

  const server = {};
  const serverDir = join(buildDir, "server");
  for (const file of jsFiles(serverDir, true)) server[file] = { markers: markersIn(readFileSync(join(serverDir, file), "utf8")) };
  if (Object.keys(server).length === 0) throw new Error(`no .js files in ${serverDir}; run pnpm build first`);

  const staticSet = staticSetFromManifest(readFileSync(join(assets, manifests[0]), "utf8"));
  const report = checkBudget({ client, staticSet, server });
  return { report, counts: { client: names.length, staticSet: staticSet.length, server: Object.keys(server).length } };
}

try {
  const { report, counts } = run(process.argv[2] ?? "build");
  console.log(`bead-3d budget: ${counts.client} client chunks, ${counts.staticSet} loaded up front, ${counts.server} server files`);
  for (const { lazyChunk, lazyGzip, lazyChunks, budget } of report.entries) {
    if (lazyChunk)
      console.log(`lazy chunk ${lazyChunk}: ${(lazyGzip / 1000).toFixed(1)} kB gzip over ${lazyChunks.length} chunk(s) (budget ${budget / 1000} kB)`);
  }
  for (const breach of report.breaches) console.error(`BREACH ${breach.kind}: ${breach.message}`);
  console.log(report.breaches.length ? `bead-3d budget: FAILED, ${report.breaches.length} breach(es)` : "bead-3d budget: ok");
  process.exit(report.breaches.length ? 1 : 0);
} catch (error) {
  console.error(`bead-3d budget: cannot check: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
