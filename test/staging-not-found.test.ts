/**
 * Smoke defect D1 / row L1b (e2e/studio-staging.smoke-run-2026-12-04.md; plan docs/plans/studio-staging.md §3.4, A7):
 * on staging a URL that matches no route (`/no-such-page`, `/robots.txt/x`, `/mcp/x`) answered a 404 page without
 * `<meta name="robots" content="noindex, nofollow">` and without the staging badge, because the root loader does not
 * run when no route matches. Production 404s must keep neither (the seed treats the meta as the staging marker, L8a).
 *
 * Harness: the real Worker default export (workers/app.ts) with the real route modules and the REAL document
 * renderer (app/entry.server.tsx), built as in test/not-found.test.ts, so the assertions read the HTML a browser gets.
 *
 * Environment seam: the isolate's APP_ENV is production and getAppEnv() is cached per isolate. workers/app.ts is the
 * pool's `main`, loaded before vi.mock applies, so it keeps the real getAppEnv() (production) and its own withAppEnv
 * returns the handler's Response untouched. Staging is composed as in test/entry-app-env.test.ts:
 * `withAppEnv(request, STAGING, () => worker.fetch(request), verify)`, with the real verifyAccessJwt and a fake certs
 * fetcher (no network). The app code loaded lazily through the server build (root.tsx and anything it imports) sees
 * a mocked getAppEnv() that returns the mode the test sets; the rest of app-env is the real module. The /login near
 * misses prove both halves are wired. If the fix reads the environment some other way than getAppEnv(), this seam
 * must follow it.
 *
 * Framing: the Requests are built in JS; they are bodiless GETs, so no framing rule is involved.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { verifyAccessJwt } from "~/server/access-jwt";
import { withAppEnv, type AppEnv } from "~/server/app-env";
import { type ACCESS, STAGING, certsFetcher, makeKey, mint } from "./access-fixtures";

const mode = vi.hoisted(() => ({
  appEnv: { kind: "production" } as { kind: "production" } | { kind: "staging"; access: { teamDomain: string; aud: string } },
}));

vi.mock("~/server/app-env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/server/app-env")>();
  return { ...actual, getAppEnv: () => mode.appEnv as AppEnv };
});

vi.mock("virtual:react-router/server-build", async () => {
  const entry = await import("~/entry.server");
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const login = await import("~/routes/login");
  const signup = await import("~/routes/signup");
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
const ROBOTS_META = /<meta name="robots" content="noindex, nofollow"\s*\/?>/g;
const BADGE = 'data-slot="staging-badge"';

const key = await makeKey("k-staging-404");
const accessJwt = await mint(key);
const fetchCerts = certsFetcher([key]);
const verify = (r: Request, a: typeof ACCESS) => verifyAccessJwt(r, a, fetchCerts);

function asStaging() {
  mode.appEnv = STAGING;
}
function asProduction() {
  mode.appEnv = { kind: "production" };
}

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

async function get(path: string) {
  const headers: Record<string, string> = { accept: "text/html" };
  let res: Response;
  if (mode.appEnv.kind === "staging") {
    headers["Cf-Access-Jwt-Assertion"] = accessJwt;
    const request = new Request(`${ORIGIN}${path}`, { headers });
    res = await withAppEnv(request, STAGING, () => callWorker(request), verify);
  } else {
    res = await callWorker(new Request(`${ORIGIN}${path}`, { headers }));
  }
  return { status: res.status, robotsTag: res.headers.get("x-robots-tag"), text: await res.text() };
}

const UNMATCHED = ["/no-such-page", "/robots.txt/x", "/mcp/x"] as const;

// The first render pulls the whole UI component tree; keep that out of each test's 5 s budget.
beforeAll(async () => {
  asProduction();
  await get("/login");
}, 30_000);

describe("staging: an unmatched URL's 404 page carries the robots meta and the badge (L1b, A7)", () => {
  it.each(UNMATCHED)("GET %s -> 404 HTML with one robots meta noindex, nofollow and the staging badge", async (path) => {
    asStaging();
    const res = await get(path);
    expect(res.status, res.text.slice(0, 300)).toBe(404);
    expect(res.text).toContain("<html");
    expect(res.robotsTag).toBe("noindex, nofollow");
    expect(res.text.match(ROBOTS_META) ?? [], "robots meta count").toHaveLength(1);
    expect(res.text).toContain(BADGE);
  });

  it("near miss: a matched page (/login) on staging has them too, so the harness really runs staging", async () => {
    asStaging();
    const res = await get("/login");
    expect(res.status, res.text.slice(0, 300)).toBe(200);
    expect(res.robotsTag).toBe("noindex, nofollow");
    expect(res.text.match(ROBOTS_META) ?? []).toHaveLength(1);
    expect(res.text).toContain(BADGE);
  });
});

describe("production: 404 pages keep no robots meta and no badge (L8a marker)", () => {
  it.each(UNMATCHED)("GET %s -> 404 HTML with no robots meta, no badge, no X-Robots-Tag", async (path) => {
    asProduction();
    const res = await get(path);
    expect(res.status, res.text.slice(0, 300)).toBe(404);
    expect(res.text).toContain("<html");
    expect(res.robotsTag).toBeNull();
    expect(res.text).not.toMatch(/<meta name="robots"/);
    expect(res.text).not.toContain(BADGE);
  });

  it("near miss: a matched page (/login) in production has neither", async () => {
    asProduction();
    const res = await get("/login");
    expect(res.status, res.text.slice(0, 300)).toBe(200);
    expect(res.text).not.toMatch(/<meta name="robots"/);
    expect(res.text).not.toContain(BADGE);
  });
});
