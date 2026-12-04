/**
 * T9 (plan docs/plans/studio-staging.md §6.1, §3.7, D18; acceptance A24).
 *
 * 1. ACCESS_BYPASS_PATHS equals the §3.7 table of the Access Bypass app "Studio staging machine paths". The list
 *    below is a literal copy of that table, kept here on purpose: changing either side alone fails.
 * 2. No app route and no static file sits on a bypass prefix. A path covers its subpaths and whether Access's
 *    `/mcp` also matches `/mcpx` is undocumented (P40), so any first URL segment that merely *starts with* `mcp`,
 *    `.well-known` or `robots.txt` fails. A file in public/ is served at `/<its path>` by Workers Static Assets,
 *    past the Worker and its JWT check (§3.4), so its first segment counts the same way.
 * 3. public/_headers and public/_redirects must not exist: the vite build copies them into build/client/, so they
 *    would land in every artifact, and the deploy job's `place` step refuses any artifact that holds them (0h P46,
 *    A26). Staging's `_headers` is written by `place` itself (D18).
 *
 * workerd has no file system: routes come from app/routes.ts itself, files from Vite's import.meta.glob (keys only).
 * The glob patterns include dotfiles and dot directories; the fixture tree in test/fixtures/route-prefixes/public/
 * proves the same patterns see `.well-known/…`, `_headers` and `robots.txt`.
 */
import { describe, expect, it } from "vitest";
import routes from "../app/routes";
import { ACCESS_BYPASS_PATHS } from "~/server/app-env";

/** Plan §3.7, "Studio staging machine paths" (Bypass, Everyone). Copied by hand from the table. */
const SECTION_3_7_TABLE = [
  "/mcp",
  "/.well-known",
  "/api/auth/oauth2/token",
  "/api/auth/oauth2/register",
  "/api/auth/oauth2/revoke",
  "/api/auth/jwks",
  "/robots.txt",
];

const RESERVED_PREFIXES = ["mcp", ".well-known", "robots.txt"];
const BUILD_CONTROL_FILES = ["_headers", "_redirects"];

type RouteEntry = { path?: string; index?: boolean; children?: RouteEntry[] };

/** Every route's full URL path ("" for the index), joining layout children to their parents. */
export function routePaths(entries: readonly RouteEntry[], parent = ""): string[] {
  return entries.flatMap((r) => {
    const own = r.path ? [parent, r.path].filter(Boolean).join("/") : parent;
    const here = r.path !== undefined || r.index ? [own] : [];
    return [...here, ...(r.children ? routePaths(r.children, own) : [])];
  });
}

const firstSegment = (path: string) => path.replace(/^\/+/, "").split("/")[0] ?? "";

/** Broken A24 rules for a set of route paths and public/ file paths (relative to public/). Empty = fine. */
export function prefixProblems(paths: string[], publicFiles: string[]): string[] {
  const problems: string[] = [];
  const reserved = (seg: string) => RESERVED_PREFIXES.find((p) => seg.toLowerCase().startsWith(p));
  for (const path of paths) {
    const hit = reserved(firstSegment(path));
    if (hit) problems.push(`route "/${path}" starts with the bypass prefix "${hit}"`);
  }
  for (const file of publicFiles) {
    const hit = reserved(firstSegment(file));
    if (hit) problems.push(`public/${file} would be served at "/${file}", on the bypass prefix "${hit}", past the Worker`);
    if (BUILD_CONTROL_FILES.includes(file)) {
      problems.push(
        `public/${file} must not exist: the build copies it into every artifact and the deploy job's place step ` +
          `refuses it (plan studio-staging 0h, A26); staging's _headers is written by place itself (D18)`,
      );
    }
  }
  return problems;
}

/** import.meta.glob keys → paths relative to the globbed public/ directory. */
const relative = (keys: string[], base: string) => keys.map((k) => k.slice(k.indexOf(base) + base.length)).sort();

const PUBLIC_FILES = relative(
  Object.keys(import.meta.glob(["../public/**/*", "../public/**/.*", "../public/.*/**"], { query: "?url", import: "default" })),
  "/public/",
);
const FIXTURE_FILES = relative(
  Object.keys(
    import.meta.glob(
      ["./fixtures/route-prefixes/public/**/*", "./fixtures/route-prefixes/public/**/.*", "./fixtures/route-prefixes/public/.*/**"],
      { query: "?url", import: "default" },
    ),
  ),
  "/route-prefixes/public/",
);

describe("T9 ACCESS_BYPASS_PATHS equals the plan §3.7 table", () => {
  it("same entries, same order", () => {
    expect([...ACCESS_BYPASS_PATHS]).toEqual(SECTION_3_7_TABLE);
  });

  it("is frozen (no request can extend it at runtime)", () => {
    expect(Object.isFrozen(ACCESS_BYPASS_PATHS)).toBe(true);
  });
});

describe("T9 no route or static file on a bypass prefix (A24)", () => {
  it("the shipped app/routes.ts and public/ break no rule", () => {
    const paths = routePaths(routes as RouteEntry[]);
    expect(paths).toContain("login"); // sanity: the walk found the routes
    expect(paths).toContain("designs/:id/save"); // and the layout's children
    expect(PUBLIC_FILES).toContain("favicon.ico"); // and the glob found public/
    expect(prefixProblems(paths, PUBLIC_FILES)).toEqual([]);
  });

  it("public/ holds no _headers and no _redirects", () => {
    for (const f of BUILD_CONTROL_FILES) {
      expect(PUBLIC_FILES, `public/${f}: the build copies it into every artifact and place refuses it (0h, A26)`).not.toContain(f);
    }
  });

  it("the glob patterns see dotfiles, dot directories and _headers (fixture tree)", () => {
    expect(FIXTURE_FILES).toEqual([".well-known/security.txt", "_headers", "img/mcp.png.txt", "mcp-logo.svg", "robots.txt"]);
  });

  it("near misses in the fixture public/: robots.txt, .well-known/…, mcp-logo.svg and _headers fail; img/mcp… passes", () => {
    const problems = prefixProblems([], FIXTURE_FILES);
    expect(problems).toEqual([
      'public/.well-known/security.txt would be served at "/.well-known/security.txt", on the bypass prefix ".well-known", past the Worker',
      expect.stringMatching(/^public\/_headers must not exist: the build copies it into every artifact/),
      'public/mcp-logo.svg would be served at "/mcp-logo.svg", on the bypass prefix "mcp", past the Worker',
      'public/robots.txt would be served at "/robots.txt", on the bypass prefix "robots.txt", past the Worker',
    ]);
  });

  it("_redirects fails with its reason", () => {
    expect(prefixProblems([], ["_redirects"])).toEqual([expect.stringMatching(/^public\/_redirects must not exist/)]);
  });

  it.each([
    ["mcp-tools", 'route "/mcp-tools" starts with the bypass prefix "mcp"'],
    ["mcp", 'route "/mcp" starts with the bypass prefix "mcp"'],
    ["MCP/x", 'route "/MCP/x" starts with the bypass prefix "mcp"'],
    [".well-known-x/:id", 'route "/.well-known-x/:id" starts with the bypass prefix ".well-known"'],
    ["robots.txt.bak", 'route "/robots.txt.bak" starts with the bypass prefix "robots.txt"'],
  ])("a fixture route %j fails", (path, problem) => {
    expect(prefixProblems([path], [])).toEqual([problem]);
  });

  it.each(["tools/mcp", "settings/mcp-apps", "robots", "well-known", "a.well-known"])(
    "near miss: a fixture route %j passes (the prefix is not its first segment)",
    (path) => {
      expect(prefixProblems([path], [])).toEqual([]);
    },
  );

  it("routePaths joins layout children and keeps the index", () => {
    expect(routePaths([{ path: "a" }, { children: [{ index: true }, { path: "mcp-x", children: [{ path: "y" }] }] }])).toEqual([
      "a",
      "",
      "mcp-x",
      "mcp-x/y",
    ]);
  });
});
