// Interim guard for the Bead 3D view (issue #176, spec #170, ADR 0013): the Worker never imports the 3D code, and the
// browser part is loaded by a dynamic import only. The build budget check of #180 (scripts/check-bead-3d-budget.mjs) reads the
// build output and covers the same ground; this source-level test stays, as it runs in `pnpm test` without a build, until
// #181 puts the budget check in CI.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob(["../app/**/*.{ts,tsx}", "../workers/**/*.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** The module specifiers a source file imports or re-exports statically (`import "x"`, `import ... from "x"`, `export ... from "x"`). */
function staticSpecifiers(source: string): string[] {
  const found: string[] = [];
  for (const m of source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm))
    found.push(m[1] ?? m[2]);
  return found;
}

/** A specifier of the 3D code: OGL itself, the pure model, the still sprite (pure and painter) or the browser module. */
const is3d = (specifier: string) => /(?:^|\/)bead-3d(?:-sprite)?(?:\.client)?$/.test(specifier) || /^ogl(?:\/|$)/.test(specifier);
/** A specifier of the browser-only part: OGL itself or a `.client` module. */
const isBrowserOnly = (specifier: string) => /(?:^|\/)bead-3d(?:-sprite)?\.client$/.test(specifier) || /^ogl(?:\/|$)/.test(specifier);

describe("the matchers of this guard", () => {
  it("staticSpecifiers reads static imports and exports, not dynamic ones", () => {
    const src = [
      `import { a } from "~/lib/beading/bead-3d";`,
      `import "ogl";`,
      `import type { T } from '../x';`,
      `export { b } from "./y";`,
      `const m = await import("~/lib/beading/bead-3d.client");`,
      `// import { c } from "~/lib/beading/bead-3d.client";`,
    ].join("\n");
    expect(staticSpecifiers(src)).toEqual(["~/lib/beading/bead-3d", "ogl", "../x", "./y"]);
  });

  it("is3d matches the 3D modules and OGL, and near misses do not match", () => {
    for (const hit of [
      "~/lib/beading/bead-3d",
      "~/lib/beading/bead-3d.client",
      "~/lib/beading/bead-3d-sprite",
      "./bead-3d-sprite.client",
      "./bead-3d",
      "ogl",
      "ogl/src/core/Mesh",
    ])
      expect(is3d(hit), hit).toBe(true);
    for (const miss of [
      "~/lib/beading/bead-view",
      "~/lib/beading/bead-3d-notes",
      "~/lib/beading/bead-3d-sprites",
      "~/lib/beading/bead-3d-sprite.test",
      "~/lib/beading/not-bead-3d",
      "oglow",
      "ogl-extra",
      "./bead-3d.test",
    ]) {
      expect(is3d(miss), miss).toBe(false);
    }
  });

  it("isBrowserOnly matches the .client module and OGL, not the pure model", () => {
    expect(isBrowserOnly("~/lib/beading/bead-3d.client")).toBe(true);
    expect(isBrowserOnly("ogl")).toBe(true);
    expect(isBrowserOnly("~/lib/beading/bead-3d-sprite.client")).toBe(true);
    expect(isBrowserOnly("~/lib/beading/bead-3d")).toBe(false);
    expect(isBrowserOnly("~/lib/beading/bead-3d-sprite")).toBe(false);
    expect(isBrowserOnly("~/lib/beading/bead-3d.client.test")).toBe(false);
  });
});

describe("the Bead 3D view stays out of the Worker (ADR 0013)", () => {
  const files = Object.entries(sources);

  it("the glob finds the 3D modules and the server files it guards", () => {
    const paths = Object.keys(sources);
    expect(paths.some((p) => p.endsWith("/app/lib/beading/bead-3d.ts"))).toBe(true);
    expect(paths.some((p) => p.endsWith("/app/lib/beading/bead-3d.client.ts"))).toBe(true);
    expect(paths.some((p) => p.includes("/app/server/inventory/"))).toBe(true);
    expect(paths.some((p) => p.endsWith("/workers/app.ts"))).toBe(true);
  });

  it("no server code imports the 3D modules or OGL", () => {
    const offenders = files
      .filter(([p]) => p.includes("/app/server/") || p.includes("/workers/"))
      .filter(([, src]) => staticSpecifiers(src).some(is3d))
      .map(([p]) => p);
    expect(offenders).toEqual([]);
  });

  it("only the lazy chunk imports OGL, and nothing imports the .client module statically", () => {
    const offenders = files
      .filter(([p]) => !p.endsWith("/app/lib/beading/bead-3d.client.ts"))
      .filter(([, src]) => staticSpecifiers(src).some(isBrowserOnly))
      .map(([p]) => p);
    expect(offenders).toEqual([]);
  });
});
