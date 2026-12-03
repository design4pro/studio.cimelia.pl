/**
 * Bug: an unknown URL answers 500 instead of 404 (reported 2026-12-03 on the dev server: `GET /sign-up` logs
 * "No route matches URL", then "Error: No value found for context").
 *
 * These tests call the real Worker default export (workers/app.ts), like test/body-limit.test.ts. The React
 * Router server build is a virtual module that only the Vite plugin provides, so it is mocked with a build made
 * from the real route modules (root with its middleware, loader, Layout and ErrorBoundary; the app layout with
 * its guard; a few real pages) and the REAL document renderer (app/entry.server.tsx), because the renderer reads
 * the i18next instance from the router context too. Everything from the Worker to the rendered HTML is real.
 *
 * Framing: the Requests are built in JS. These are GETs without a body, so the body-size check is not involved.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("virtual:react-router/server-build", async () => {
  const entry = await import("~/entry.server");
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const login = await import("~/routes/login");
  const signup = await import("~/routes/signup");
  const designs = await import("~/routes/designs");
  const design = await import("~/routes/design");
  const designSave = await import("~/routes/design-save");
  const rr = await import("react-router");
  // The Vite plugin wraps each route's components so they get loaderData, params and error as props; do the same.
  const wrap = (mod: Record<string, unknown>) => {
    const out: Record<string, unknown> = { ...mod };
    if (typeof mod.default === "function") out.default = rr.UNSAFE_withComponentProps(mod.default as never);
    if (typeof mod.ErrorBoundary === "function") out.ErrorBoundary = rr.UNSAFE_withErrorBoundaryProps(mod.ErrorBoundary as never);
    return out;
  };
  type Def = { id: string; parentId?: string; path?: string; index?: boolean; module: Record<string, unknown> };
  const defs: Def[] = [
    { id: "root", path: "", module: root },
    { id: "routes/login", parentId: "root", path: "login", module: login },
    { id: "routes/signup", parentId: "root", path: "signup", module: signup },
    { id: "routes/app-layout", parentId: "root", module: layout },
    { id: "routes/designs", parentId: "routes/app-layout", path: "designs", module: designs },
    { id: "routes/design", parentId: "routes/app-layout", path: "designs/:id", module: design },
    { id: "routes/design-save", parentId: "routes/app-layout", path: "designs/:id/save", module: designSave },
  ];
  const routes = Object.fromEntries(defs.map((d) => [d.id, { ...d, module: wrap(d.module) }]));
  const assetRoutes = Object.fromEntries(
    defs.map((r) => [
      r.id,
      {
        id: r.id,
        parentId: r.parentId,
        path: r.path,
        index: r.index,
        module: "",
        hasAction: typeof r.module.action === "function",
        hasLoader: typeof r.module.loader === "function",
        hasClientAction: false,
        hasClientLoader: false,
        hasClientMiddleware: false,
        hasErrorBoundary: typeof r.module.ErrorBoundary === "function",
      },
    ]),
  );
  return {
    entry: { module: entry },
    routes,
    assets: { entry: { module: "", imports: [] }, routes: assetRoutes, url: "", version: "test" },
    publicPath: "/",
    assetsBuildDirectory: "build/client",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
    // vi.mock throws on any missing export, so the optional build fields are listed explicitly.
    basename: undefined,
    allowedActionOrigins: undefined,
    unstable_apiOnly: undefined,
    unstable_apiServerOrigin: undefined,
    unstable_getCriticalCss: undefined,
  };
});

const { default: worker } = await import("../workers/app");

const ORIGIN = "http://localhost:5173";
const enc = new TextEncoder();

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

/** GET a page and read the whole body (so a streamed render error is not missed). */
async function get(path: string, cookie?: string, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { accept: "text/html", ...extra };
  if (cookie) headers.cookie = cookie;
  const res = await callWorker(new Request(`${ORIGIN}${path}`, { headers }));
  const text = await res.text();
  return { status: res.status, location: res.headers.get("location"), text };
}

/** Signs a new user up through the Worker (Better Auth); the session cookie stays inside this test file. */
async function signUp() {
  const email = `not-found+${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  // Explicit Content-Length, as a real client sends it (workerd does not add one to a constructed Request).
  const json = enc.encode(JSON.stringify({ name: "Not Found", email, password }));
  const res = await callWorker(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json", "content-length": String(json.byteLength) },
      body: json,
    }),
  );
  expect(res.status).toBe(200);
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

// The first render pulls the whole UI component tree; keep that out of each test's 5 s budget.
beforeAll(async () => {
  await get("/login");
}, 30_000);

describe("unknown URLs answer 404, not 500", () => {
  describe("signed out", () => {
    it("GET /sign-up (the reported URL; the real page is /signup) -> 404 with the not-found page", async () => {
      const res = await get("/sign-up");
      expect(res.status, res.text.slice(0, 300)).toBe(404);
      expect(res.text).toContain("<html");
      // The translated heading, so a fallback i18n instance without resources (raw key) fails.
      expect(res.text).toContain("Page not found");
      expect(res.text).not.toContain("errors.notFoundTitle");
    });

    it("an unknown nested URL under a real route, /designs/x/y -> 404", async () => {
      const res = await get("/designs/x/y");
      expect(res.status, res.text.slice(0, 300)).toBe(404);
    });

    it("an unknown .data URL (client navigation) -> 404, not 500", async () => {
      const res = await get("/sign-up.data");
      expect(res.status, res.text.slice(0, 300)).toBe(404);
    });

    it("near miss: the real /signup page renders (200), so the harness renders pages", async () => {
      const res = await get("/signup");
      expect(res.status, res.text.slice(0, 300)).toBe(200);
      expect(res.text).toContain("<html");
    });

    it("near miss: a matched route keeps the per-request locale: /login with Accept-Language pl -> lang=\"pl\"", async () => {
      const res = await get("/login", undefined, { "accept-language": "pl" });
      expect(res.status, res.text.slice(0, 300)).toBe(200);
      expect(res.text).toMatch(/<html[^>]*\slang="pl"/);
    });

    it("near miss: a known signed-in route still redirects a signed-out user to /login (not 404)", async () => {
      const res = await get("/designs");
      expect(res.status).toBeGreaterThanOrEqual(300);
      expect(res.status).toBeLessThan(400);
      expect(res.location).toMatch(/^\/login/);
    });
  });

  describe("signed in", () => {
    it("GET /sign-up -> 404", async () => {
      const cookie = await signUp();
      const res = await get("/sign-up", cookie);
      expect(res.status, res.text.slice(0, 300)).toBe(404);
    });

    it("an unknown nested URL /designs/x/y -> 404", async () => {
      const cookie = await signUp();
      const res = await get("/designs/x/y", cookie);
      expect(res.status, res.text.slice(0, 300)).toBe(404);
    });

    it("near miss: a known route renders for the signed-in user (200)", async () => {
      const cookie = await signUp();
      const res = await get("/designs", cookie);
      expect(res.status, res.text.slice(0, 300)).toBe(200);
    });
  });
});
