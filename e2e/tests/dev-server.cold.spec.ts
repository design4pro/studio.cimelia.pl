import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Runs first, on the cold dev server (playwright.config.ts starts it with `--force`, so the optimised-deps cache is
// always empty). When Vite finds a dependency only as a route module is first requested, it re-bundles every dependency
// under a new `?v=` hash and sends a full reload to every open page: a test in the middle of a form loses it. That made
// categories.spec.ts and bead-mode.spec.ts flaky on cold starts. `future.unstable_optimizeDeps` in
// react-router.config.ts makes Vite scan the client entry and every route module up front instead.

const root = path.resolve(import.meta.dirname, "../..");
const routeModules = [
  "/app/root.tsx",
  ...readdirSync(path.join(root, "app/routes"))
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => `/app/routes/${file}`),
];

const depImports = (code: string) => [...code.matchAll(/\/node_modules\/\.vite[^/]*\/deps\/[^"'\s]+/g)].map((match) => match[0]);
const depsHash = (url: string | undefined) => url?.match(/[?&]v=([\w-]+)/)?.[1];

test("the first visit to each route does not re-bundle dependencies and reload open pages", async ({ page }) => {
  // The deps hash the page first loaded with, and every time the page itself (not a fetch) was loaded.
  const firstDepRequest = new Promise<string>((resolve) =>
    page.on("request", (request) => {
      if (depImports(request.url()).length > 0) resolve(request.url());
    }),
  );
  let documentLoads = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentLoads++;
  });
  await page.goto("/login", { waitUntil: "networkidle" });
  const hashBefore = depsHash(await firstDepRequest);
  expect(hashBefore, "the page loaded optimised deps").toBeTruthy();

  // Request every route module the way a browser does on its first visit, then every dependency they import: a
  // request for a dependency still being optimised waits until the optimiser has finished.
  const codes = await Promise.all(routeModules.map(async (url) => (await page.request.get(url)).text()));
  const deps = [...new Set(codes.flatMap(depImports))];
  await Promise.all(deps.map((dep) => page.request.get(dep)));

  const rootDeps = depImports(await (await page.request.get("/app/root.tsx")).text());
  expect(depsHash(rootDeps[0]), "the deps hash open pages use").toBe(hashBefore);
  expect(documentLoads, "times the open page was loaded").toBe(1);
});
