// Seam 3 of spec #170 (ADR 0013, Q8): the decision part of the Bead 3D bundle budget check, `scripts/bead-3d-budget.mjs`.
// Pure, so it runs here on fixtures; `scripts/check-bead-3d-budget.mjs` reads `build/` and feeds it (run after `pnpm build`).
// The names and sizes below are shaped like the real output of 2026-12-09 (React Router 8.5.3, Vite 8.4.0 / Rolldown).
import { describe, expect, it } from "vitest";
import { RENDER_MARKER } from "~/lib/beading/bead-3d-render";
import { GL_MARKER } from "~/lib/beading/bead-gl.client";
import { DESIGN_3D_MARKER } from "~/lib/beading/design-3d.client";
import { checkBudget, isLazyChunkName, MARKERS, markersIn, staticImports, staticSetFromManifest } from "../scripts/bead-3d-budget.mjs";

describe("staticImports (the chunk-discovery edge reader)", () => {
  it("reads `from` edges and the bare side-effect `import` that Rolldown writes", () => {
    const code = `import{n as e}from"./bead-3d-CZRO7X7Q.js";import"./separator-AbC123.js";import { a } from "./x-1.js";export{b}from"./y-2.js";`;
    expect(staticImports(code)).toEqual(["bead-3d-CZRO7X7Q.js", "separator-AbC123.js", "x-1.js", "y-2.js"]);
  });

  it("near misses are not static edges: dynamic import, parent paths, non-js, plain words", () => {
    expect(staticImports(`const m=import("./lazy-1.js");const n=import( './lazy-2.js' );`)).toEqual([]);
    expect(staticImports(`import{a}from"../outside.js";import{b}from"./style.css";import{c}from"react";`)).toEqual([]);
    expect(staticImports(`const s="important./x.js";`)).toEqual([]);
  });

  it("lists each chunk once", () => {
    expect(staticImports(`import{a}from"./x-1.js";import{b}from"./x-1.js";import"./x-1.js";`)).toEqual(["x-1.js"]);
  });
});

/** The shape of `build/client/assets/manifest-<hash>.js`: `window.__reactRouterManifest={...};`, trimmed to a few routes. */
const manifestText = `window.__reactRouterManifest=${JSON.stringify({
  entry: { module: "/assets/entry.client-A.js", imports: ["/assets/runtime-A.js", "/assets/react-A.js"], css: [] },
  routes: {
    root: { id: "root", module: "/assets/root-A.js", imports: ["/assets/runtime-A.js", "/assets/ui-A.js"], css: [] },
    "routes/design": {
      id: "routes/design",
      parentId: "root",
      module: "/assets/design-A.js",
      imports: ["/assets/bead-3d-A.js", "/assets/ui-A.js"],
      css: [],
    },
    "routes/logout": { id: "routes/logout", parentId: "root", module: "/assets/logout-A.js", imports: [], css: [] },
  },
  url: "/assets/manifest-A.js",
  version: "A",
})};`;

describe("markersIn (string literals that survive minification)", () => {
  it("finds the GLSL version line and the OGL warning literal", () => {
    expect(markersIn("a`#version 300 es\nin vec3 position;`b")).toEqual(["#version 300 es"]);
    expect(markersIn("x&&console.warn(`More than 100 program warnings - stopping logs.`)")).toEqual([
      "More than 100 program warnings - stopping logs.",
    ]);
    expect(markersIn("`#version 300 es`;`More than 100 program warnings - stopping logs.`")).toHaveLength(2);
  });

  it("finds the error string of the mesh, passes and turning module, as the app writes it", () => {
    expect(MARKERS).toContain(RENDER_MARKER); // the copy in the script must not drift from the app's
    expect(markersIn(`throw new RangeError("${RENDER_MARKER}")`)).toEqual([RENDER_MARKER]);
  });

  it("ADR 0014 Q10: finds the error string of the shared GL module, as the app writes it", () => {
    expect(MARKERS).toContain(GL_MARKER); // the copy in the script must not drift from the app's
    expect(markersIn(`throw Error("${GL_MARKER}")`)).toEqual([GL_MARKER]);
    // near misses: the bare message another library could throw, and the module's file name in an import
    expect(markersIn(`throw Error("WebGL2 is not available")`)).toEqual([]);
    expect(markersIn(`import{n as e}from"./bead-gl-CZRO7X7Q.js";`)).toEqual([]);
  });

  it("near misses do not match: another GLSL version, a changed count, the model's own text", () => {
    expect(markersIn("`#version 100\nattribute vec3 p;`")).toEqual([]);
    expect(markersIn("version 300 es")).toEqual([]);
    expect(markersIn("More than 99 program warnings - stopping logs.")).toEqual([]);
    expect(markersIn(`import{n as e}from"./bead-3d-CZRO7X7Q.js";const FINISH_MATERIAL={};`)).toEqual([]);
    // the spec module's own names and its keys, and a changed render message
    expect(markersIn(`const bead3dSpec=1;const o={roughness:.3,clearcoat:.4};import"./bead-3d-render-A.js"`)).toEqual([]);
    expect(markersIn("bead-3d render: segs must be a whole number of at least 4 and arcSteps of at least 1")).toEqual([]);
  });
});

describe("isLazyChunkName", () => {
  it("matches the hashed lazy module file and nothing near it", () => {
    for (const hit of ["bead-3d.client-DY_l2WgF.js", "bead-3d.client-C7mNu2DO.js", "bead-3d.client-a-b_c.js"])
      expect(isLazyChunkName(hit, "bead-3d.client"), hit).toBe(true);
    for (const miss of [
      "bead-3d-CZRO7X7Q.js", // the shared pure model chunk, loaded up front on purpose
      "bead-3d.client-DY_l2WgF.js.map",
      "xbead-3d.client-DY_l2WgF.js",
      "bead-3d.client.js",
      "bead-3d.client-DY_l2WgF.css",
      "bead-3d.client.test-DY_l2WgF.js",
      "share-image.client-jzoRpStw.js",
    ])
      expect(isLazyChunkName(miss, "bead-3d.client"), miss).toBe(false);
  });
});

describe("staticSetFromManifest (what the browser loads up front)", () => {
  it("is the entry and every route module with its imports, as file names", () => {
    expect(staticSetFromManifest(manifestText).sort()).toEqual([
      "bead-3d-A.js",
      "design-A.js",
      "entry.client-A.js",
      "logout-A.js",
      "react-A.js",
      "root-A.js",
      "runtime-A.js",
      "ui-A.js",
    ]);
  });

  it("throws on text that is not the manifest, instead of passing an empty set", () => {
    expect(() => staticSetFromManifest("export default {}")).toThrow(/manifest/);
    expect(() =>
      staticSetFromManifest(`window.__reactRouterManifest={"entry":{"module":"/assets/a.js","imports":[]},"routes":{}};`),
    ).toThrow(/no routes/);
  });
});

// ------------------------------------------------------------------ the decision

const GLSL = "#version 300 es";
const OGL = "More than 100 program warnings - stopping logs.";
const RENDER = RENDER_MARKER;
const SHARED_GL = GL_MARKER;
const DESIGN = DESIGN_3D_MARKER;
type Chunk = { gzip: number; imports: string[]; markers: string[] };
type Build = { client: Record<string, Chunk>; staticSet: string[]; server: Record<string, { markers: string[] }> };

/** A clean build: the pure model chunk is shared and static, and each lazy chunk holds its own 3D code. */
function cleanBuild(): Build {
  return {
    client: {
      "entry.client-A.js": { gzip: 400, imports: ["runtime-A.js"], markers: [] },
      "runtime-A.js": { gzip: 300, imports: [], markers: [] },
      "design-A.js": { gzip: 9000, imports: ["bead-3d-A.js", "ui-A.js"], markers: [] },
      "bead-3d-A.js": { gzip: 1200, imports: [], markers: [] },
      "ui-A.js": { gzip: 5000, imports: [], markers: [] },
      "bead-3d.client-A.js": { gzip: 14_900, imports: ["bead-3d-A.js", "ui-A.js"], markers: [GLSL, OGL, RENDER, SHARED_GL] },
      "design-3d.client-A.js": { gzip: 15_800, imports: ["bead-3d-A.js", "ui-A.js"], markers: [GLSL, OGL, RENDER, SHARED_GL, DESIGN] },
    },
    staticSet: ["entry.client-A.js", "runtime-A.js", "design-A.js", "bead-3d-A.js", "ui-A.js"],
    server: {
      "index.js": { markers: [] },
      "assets/server-build-A.js": { markers: [] },
      "assets/bead-3d.client-S.js": { markers: [] }, // the 139-byte stub the server build holds for the `.client` module
    },
  };
}
const kinds = (build: Build) => checkBudget(build).breaches.map((b: { kind: string }) => b.kind);
/** What the report says about the Bead 3D view's lazy entry. */
const beadEntry = (report: ReturnType<typeof checkBudget>) => {
  const entry = report.entries.find((e) => e.name === "bead-3d.client");
  if (!entry) throw new Error("no bead-3d.client entry in the report");
  return entry;
};

describe("checkBudget", () => {
  it("a clean build has no breach, and the report names the lazy chunk and its weight", () => {
    const report = checkBudget(cleanBuild());
    expect(report.breaches).toEqual([]);
    expect(beadEntry(report).lazyChunk).toBe("bead-3d.client-A.js");
    expect(beadEntry(report).lazyGzip).toBe(14_900);
    expect(beadEntry(report).lazyChunks).toEqual(["bead-3d.client-A.js"]);
  });

  it("the server's `.client` stub is not counted: a stub with no 3D bytes is clean", () => {
    const build = cleanBuild();
    expect(Object.keys(build.server).some((name) => /bead-3d\.client/.test(name))).toBe(true);
    expect(kinds(build)).toEqual([]);
  });

  it("a 3D marker in a chunk the editor loads up front is a breach, named with its chunk", () => {
    const build = cleanBuild();
    build.client["ui-A.js"].markers = [GLSL]; // 3D code merged into a shared chunk with an unrelated name
    const { breaches } = checkBudget(build);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toMatchObject({ kind: "marker-in-static", chunk: "ui-A.js", marker: GLSL });
  });

  it("the mesh, passes and turning module in the chunk the editor loads up front is a breach (the spec chunk must hold the spec only)", () => {
    const build = cleanBuild();
    build.client["bead-3d-A.js"].markers = [RENDER]; // buildBeadMesh back in the module `bead-preview.tsx` imports statically
    const { breaches } = checkBudget(build);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toMatchObject({ kind: "marker-in-static", chunk: "bead-3d-A.js", marker: RENDER });
  });

  it("near miss: the spec chunk with only the spec and its material table is clean", () => {
    const build = cleanBuild();
    build.client["bead-3d-A.js"] = {
      gzip: 1200,
      imports: [],
      markers: markersIn(`const FINISH_MATERIAL={transparent:{roughness:.08}};function bead3dSpec(){}`),
    };
    expect(build.client["bead-3d-A.js"].markers).toEqual([]);
    expect(kinds(build)).toEqual([]);
  });

  it("the render marker must be in the lazy part too: a check that cannot see the mesh code fails", () => {
    const build = cleanBuild();
    build.client["bead-3d.client-A.js"].markers = [GLSL, OGL, SHARED_GL]; // buildBeadMesh's string gone or renamed
    const { breaches } = checkBudget(build);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toMatchObject({ kind: "marker-missing", marker: RENDER });
  });

  it("a 3D marker in the Worker bundle is a breach, named with its file", () => {
    const build = cleanBuild();
    build.server["assets/server-build-A.js"].markers = [OGL];
    const { breaches } = checkBudget(build);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toMatchObject({ kind: "marker-in-server", file: "assets/server-build-A.js", marker: OGL });
  });

  it("a lazy chunk over the budget is a breach; exactly at the budget passes", () => {
    const build = cleanBuild();
    build.client["bead-3d.client-A.js"].gzip = 30_000;
    expect(kinds(build)).toEqual([]);
    build.client["bead-3d.client-A.js"].gzip = 30_001;
    expect(kinds(build)).toEqual(["lazy-over-budget"]);
    expect(checkBudget(build).breaches[0]).toMatchObject({ gzip: 30_001, budget: 30_000 });
  });

  it("the budget counts the lazy chunk's own closure (an OGL vendor chunk), not chunks the editor loads anyway", () => {
    const build = cleanBuild();
    build.client["bead-3d.client-A.js"] = {
      gzip: 14_000,
      imports: ["ogl-V.js", "bead-3d-A.js", "ui-A.js"],
      markers: [GLSL, RENDER, SHARED_GL],
    };
    build.client["ogl-V.js"] = { gzip: 15_000, imports: ["math-V.js"], markers: [OGL] };
    build.client["math-V.js"] = { gzip: 1_500, imports: ["ui-A.js"], markers: [] };
    const report = checkBudget(build);
    // 14_000 + 15_000 + 1_500; bead-3d-A.js (1_200) and ui-A.js (5_000) are static, so not counted
    expect(beadEntry(report).lazyGzip).toBe(30_500);
    expect(beadEntry(report).lazyChunks.sort()).toEqual(["bead-3d.client-A.js", "math-V.js", "ogl-V.js"]);
    expect(report.breaches.map((b: { kind: string }) => b.kind)).toEqual(["lazy-over-budget"]);
  });

  it("an import cycle in the lazy closure ends and counts each chunk once", () => {
    const build = cleanBuild();
    build.client["bead-3d.client-A.js"].imports.push("a-V.js");
    build.client["a-V.js"] = { gzip: 100, imports: ["b-V.js"], markers: [] };
    build.client["b-V.js"] = { gzip: 200, imports: ["a-V.js", "bead-3d.client-A.js"], markers: [] };
    expect(beadEntry(checkBudget(build)).lazyGzip).toBe(15_200);
  });

  it("a lazy chunk the editor loads up front is a breach", () => {
    const build = cleanBuild();
    build.staticSet.push("bead-3d.client-A.js");
    expect(kinds(build)).toContain("lazy-loaded-up-front");
  });

  it("the markers must be found in the lazy part: a check that cannot see the 3D code fails", () => {
    const build = cleanBuild();
    build.client["bead-3d.client-A.js"].markers = [GLSL, RENDER, SHARED_GL]; // OGL literal gone (e.g. the library changed its message)
    const { breaches } = checkBudget(build);
    expect(breaches).toHaveLength(1);
    expect(breaches[0]).toMatchObject({ kind: "marker-missing", marker: OGL });
  });

  it("no lazy chunk, or two, is a breach (a merge or a rename must not pass)", () => {
    const none = cleanBuild();
    delete none.client["bead-3d.client-A.js"];
    expect(kinds(none)).toEqual(["lazy-chunk-count"]);
    const two = cleanBuild();
    two.client["bead-3d.client-B.js"] = { gzip: 10, imports: [], markers: [] };
    expect(kinds(two)).toEqual(["lazy-chunk-count"]);
  });

  it("an import edge to a chunk that is not in the build is a breach, not a silent zero", () => {
    const build = cleanBuild();
    build.client["bead-3d.client-A.js"].imports.push("gone-A.js");
    expect(kinds(build)).toEqual(["unknown-chunk"]);
    const manifestOnly = cleanBuild();
    manifestOnly.staticSet.push("gone-B.js");
    expect(kinds(manifestOnly)).toEqual(["unknown-chunk"]);
  });

  it("each breach has a message that names what to look at", () => {
    const build = cleanBuild();
    build.client["ui-A.js"].markers = [GLSL];
    build.server["index.js"].markers = [OGL];
    build.client["bead-3d.client-A.js"].gzip = 40_000;
    const messages = checkBudget(build).breaches.map((b: { message: string }) => b.message);
    expect(messages).toHaveLength(3);
    expect(messages.join("\n")).toMatch(/ui-A\.js/);
    expect(messages.join("\n")).toMatch(/index\.js/);
    expect(messages.join("\n")).toMatch(/40000|40\.0/);
  });
});

/** Split as the real build is: two small lazy chunks over one shared chunk that holds OGL, the shader and the bead mesh. */
function sharedBuild(): Build {
  const build = cleanBuild();
  build.client["bead-3d.client-A.js"] = { gzip: 2_800, imports: ["bead-gl.client-A.js", "bead-3d-A.js"], markers: [] };
  build.client["design-3d.client-A.js"] = { gzip: 900, imports: ["bead-gl.client-A.js", "bead-3d-A.js"], markers: [DESIGN] };
  build.client["bead-gl.client-A.js"] = { gzip: 17_000, imports: [], markers: [GLSL, OGL, RENDER, SHARED_GL] };
  return build;
}

describe("checkBudget, the two lazy entries", () => {
  it("ADR 0014 Q10: both under budget pass, and the shared OGL chunk counts toward both closures", () => {
    const report = checkBudget(sharedBuild());
    expect(report.breaches).toEqual([]);
    expect(report.entries).toEqual([
      {
        name: "bead-3d.client",
        budget: 30_000,
        lazyChunk: "bead-3d.client-A.js",
        lazyGzip: 19_800,
        lazyChunks: ["bead-3d.client-A.js", "bead-gl.client-A.js"],
      },
      {
        name: "design-3d.client",
        budget: 35_000,
        lazyChunk: "design-3d.client-A.js",
        lazyGzip: 17_900,
        lazyChunks: ["design-3d.client-A.js", "bead-gl.client-A.js"],
      },
    ]);
  });

  it("ADR 0014 Q10: no design-3d.client chunk, or two, is a breach", () => {
    const none = sharedBuild();
    delete none.client["design-3d.client-A.js"];
    expect(checkBudget(none).breaches).toMatchObject([{ kind: "lazy-chunk-count", entry: "design-3d.client", found: [] }]);
    const two = sharedBuild();
    two.client["design-3d.client-B.js"] = { gzip: 10, imports: [], markers: [] };
    expect(checkBudget(two).breaches).toMatchObject([
      { kind: "lazy-chunk-count", entry: "design-3d.client", found: ["design-3d.client-A.js", "design-3d.client-B.js"] },
    ]);
  });

  it("ADR 0014 Q10: the Design 3D view's marker in the Worker bundle is a breach", () => {
    const build = sharedBuild();
    build.server["assets/server-build-A.js"].markers = [DESIGN];
    expect(checkBudget(build).breaches).toMatchObject([{ kind: "marker-in-server", file: "assets/server-build-A.js", marker: DESIGN }]);
  });

  it("ADR 0014 Q10: the Design 3D view's marker in a chunk loaded up front is a breach", () => {
    const build = sharedBuild();
    build.client["design-A.js"].markers = [DESIGN]; // the Design 3D view merged into the editor's own chunk
    expect(checkBudget(build).breaches).toMatchObject([{ kind: "marker-in-static", chunk: "design-A.js", marker: DESIGN }]);
  });

  it("ADR 0014 Q10: design-3d.client's closure at 35 kB passes, one byte over is a breach of that entry only", () => {
    const build = sharedBuild();
    build.client["design-3d.client-A.js"].gzip = 18_000; // plus the shared 17_000
    expect(kinds(build)).toEqual([]);
    build.client["design-3d.client-A.js"].gzip = 18_001;
    expect(checkBudget(build).breaches).toMatchObject([
      { kind: "lazy-over-budget", entry: "design-3d.client", gzip: 35_001, budget: 35_000 },
    ]);
  });

  it("ADR 0014 Q10: a heavier shared chunk breaks the 30 kB entry before the 35 kB one", () => {
    const build = sharedBuild();
    build.client["bead-gl.client-A.js"].gzip = 30_000; // closures: 32_800 and 30_900
    expect(checkBudget(build).breaches).toMatchObject([{ kind: "lazy-over-budget", entry: "bead-3d.client", gzip: 32_800 }]);
  });

  it("the Design 3D view's marker must be in its closure: a check that cannot see its code fails", () => {
    const build = sharedBuild();
    build.client["design-3d.client-A.js"].markers = [];
    expect(checkBudget(build).breaches).toMatchObject([{ kind: "marker-missing", entry: "design-3d.client", marker: DESIGN }]);
  });
});

describe("the Design 3D view's chunk name and marker", () => {
  it("matches the hashed design-3d.client file and nothing near it", () => {
    for (const hit of ["design-3d.client-BmBjzEyq.js", "design-3d.client-a-b_c.js"])
      expect(isLazyChunkName(hit, "design-3d.client"), hit).toBe(true);
    for (const miss of [
      "design-3d-CZRO7X7Q.js", // the pure layout, were it split out
      "design-3d.client-BmBjzEyq.js.map",
      "xdesign-3d.client-BmBjzEyq.js",
      "design-3d.client.js",
      "design-3d.client-.js",
      "design-3d.client.test-BmBjzEyq.js",
      "design-3dxclient-BmBjzEyq.js",
      "bead-3d.client-DY_l2WgF.js",
    ])
      expect(isLazyChunkName(miss, "design-3d.client"), miss).toBe(false);
  });

  it("ADR 0014 Q10: finds the Design 3D view's string, as the app writes it", () => {
    expect(MARKERS).toContain(DESIGN_3D_MARKER); // the copy in the script must not drift from the app's
    expect(markersIn(`n.canvas.dataset.view=\`${DESIGN_3D_MARKER}\``)).toEqual([DESIGN_3D_MARKER]);
    // near misses: the dialog's lazy import and its translation keys are in the editor's own chunk
    expect(markersIn(`import("./design-3d.client-BmBjzEyq.js");t("designs.view3d.title")`)).toEqual([]);
    expect(markersIn("design-3d: the whole design")).toEqual([]);
  });
});
