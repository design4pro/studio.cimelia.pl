/**
 * T3 (plan docs/plans/studio-staging.md §6.1; acceptance A5, A23): withAppEnv as wired in workers/app.ts.
 *
 * 1. Production, through the real Worker entry with the test config (top-level wrangler.jsonc, APP_ENV
 *    "production"; vitest.config.ts pins it, P3): no X-Robots-Tag, no JWT check, /robots.txt reaches the router.
 * 2. Staging composition: the isolate's APP_ENV is production and getAppEnv() is cached per isolate, so the
 *    staging run wraps the real entry once more, exactly as workers/app.ts does it:
 *    `withAppEnv(request, staging, () => worker.fetch(request))`. The inner withAppEnv is production and returns
 *    the handler's Response untouched, so this is the staging entry with the real redirects, CORS, /mcp,
 *    /.well-known, Better Auth and React Router behind it. The JWT is checked by the real verifyAccessJwt with
 *    keys made in the test.
 *
 * The React Router server build is a virtual module, so it is mocked as in test/domain-switch.test.ts, with the
 * real route modules (loaders, actions, middleware) and a stub renderer ("document <status>").
 * Requests are built in JS: no network framing is involved (the decision reads only the parsed path).
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { verifyAccessJwt } from "~/server/access-jwt";
import { getAppEnv, withAppEnv } from "~/server/app-env";
import { type ACCESS, STAGING, certsFetcher, makeKey, mint, withJwt } from "./access-fixtures";

vi.mock("virtual:react-router/server-build", async () => {
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const login = await import("~/routes/login");
  const signup = await import("~/routes/signup");
  const consent = await import("~/routes/oauth-consent");
  const images = await import("~/routes/images");
  const home = await import("~/routes/inventory");
  const locations = await import("~/routes/locations");
  const routes = {
    root: { id: "root", path: "", module: { middleware: root.middleware, loader: root.loader } },
    "routes/login": { id: "routes/login", parentId: "root", path: "login", module: { loader: login.loader, action: login.action } },
    "routes/signup": { id: "routes/signup", parentId: "root", path: "signup", module: { loader: signup.loader, action: signup.action } },
    "routes/oauth-consent": {
      id: "routes/oauth-consent",
      parentId: "root",
      path: "oauth/consent",
      module: { loader: consent.loader, action: consent.action },
    },
    "routes/images": { id: "routes/images", parentId: "root", path: "images/*", module: { loader: images.loader } },
    "routes/app-layout": { id: "routes/app-layout", parentId: "root", module: { middleware: layout.middleware } },
    "routes/inventory": { id: "routes/inventory", parentId: "routes/app-layout", index: true, module: { loader: home.loader } },
    "routes/locations": {
      id: "routes/locations",
      parentId: "routes/app-layout",
      path: "locations",
      module: { loader: locations.loader, action: locations.action },
    },
  };
  const assetRoutes = Object.fromEntries(
    Object.values(routes).map((r) => [
      r.id,
      {
        id: r.id,
        parentId: "parentId" in r ? r.parentId : undefined,
        path: "path" in r ? r.path : undefined,
        index: "index" in r ? r.index : undefined,
        module: "",
        hasAction: "action" in r.module,
        hasLoader: "loader" in r.module,
        hasClientAction: false,
        hasClientLoader: false,
        hasClientMiddleware: false,
        hasErrorBoundary: false,
      },
    ]),
  );
  return {
    entry: {
      module: {
        default: (_req: Request, status: number, headers: Headers) => new Response(`document ${status}`, { status, headers }),
      },
    },
    routes,
    assets: { entry: { module: "", imports: [] }, routes: assetRoutes, url: "", version: "test" },
    publicPath: "/",
    assetsBuildDirectory: "build/client",
    future: {},
    ssr: true,
    isSpaMode: false,
    prerender: [],
    routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
    basename: undefined,
    allowedActionOrigins: undefined,
    unstable_apiOnly: undefined,
    unstable_apiServerOrigin: undefined,
    unstable_getCriticalCss: undefined,
  };
});

const { default: worker } = await import("../workers/app");

const CANONICAL = "http://localhost:5173";
const LEGACY = "https://legacy.example.test";

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function json(url: string, body: unknown, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  return new Request(url, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json", "content-length": String(new TextEncoder().encode(text).byteLength) },
    body: text,
  });
}
function form(url: string, body: string, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { ...headers, "content-type": "application/x-www-form-urlencoded", "content-length": String(body.length) },
    body,
  });
}

describe("T3 production entry (test config): unchanged (A5)", () => {
  it("the test isolate runs as production", () => {
    expect(getAppEnv()).toEqual({ kind: "production" });
  });

  it.each([
    ["GET /", () => new Request(`${CANONICAL}/`), [302]],
    ["GET /login", () => new Request(`${CANONICAL}/login`), [200]],
    ["POST /mcp", () => json(`${CANONICAL}/mcp`, { jsonrpc: "2.0", id: 1, method: "tools/list" }), [401]],
    ["GET /.well-known/oauth-protected-resource/mcp", () => new Request(`${CANONICAL}/.well-known/oauth-protected-resource/mcp`), [200]],
    ["GET /robots.txt (reaches the router: no route, document 404)", () => new Request(`${CANONICAL}/robots.txt`), [404]],
    ["GET a legacy host (308)", () => new Request(`${LEGACY}/login`), [308]],
  ] as const)("%s: no X-Robots-Tag, no JWT needed", async (_label, make, statuses) => {
    const res = await callWorker(make());
    expect(statuses as readonly number[]).toContain(res.status);
    expect(res.headers.get("x-robots-tag")).toBeNull();
  });

  it("/robots.txt in production is the router's answer, not the staging disallow-all", async () => {
    const res = await callWorker(new Request(`${CANONICAL}/robots.txt`));
    expect(await res.text()).toBe("document 404");
  });
});

describe("T3 staging entry (real handlers behind withAppEnv; A5, A23)", async () => {
  const key = await makeKey("k-entry");
  const fetchCerts = certsFetcher([key]);
  const verify = (r: Request, a: typeof ACCESS) => verifyAccessJwt(r, a, fetchCerts);
  const jwt = await mint(key);
  const staging = (request: Request) => withAppEnv(request, STAGING, () => callWorker(request), verify);
  const NOINDEX = "noindex, nofollow";

  async function expectForbidden(res: Response) {
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(res.headers.get("x-robots-tag")).toBe(NOINDEX);
    // The Worker's own 403 text, not a page or a Better Auth error.
    expect(await res.text()).toMatch(/Cloudflare Access/);
  }

  it.each<[string, () => Request]>([
    ["GET /", () => new Request(`${CANONICAL}/`)],
    ["GET /login", () => new Request(`${CANONICAL}/login`)],
    ["GET /signup", () => new Request(`${CANONICAL}/signup`)],
    ["GET /locations", () => new Request(`${CANONICAL}/locations`)],
    ["GET /locations.data", () => new Request(`${CANONICAL}/locations.data`)],
    ["GET /_.data", () => new Request(`${CANONICAL}/_.data`)],
    ["GET /api/auth/get-session", () => new Request(`${CANONICAL}/api/auth/get-session`)],
    [
      "POST /api/auth/sign-in/email",
      () => json(`${CANONICAL}/api/auth/sign-in/email`, { email: "a@example.test", password: "x" }, { origin: CANONICAL }),
    ],
    [
      "POST /api/auth/sign-up/email",
      () => json(`${CANONICAL}/api/auth/sign-up/email`, { email: "a@example.test", password: "x", name: "a" }, { origin: CANONICAL }),
    ],
    ["GET /api/auth/oauth2/authorize", () => new Request(`${CANONICAL}/api/auth/oauth2/authorize?client_id=x&response_type=code`)],
    ["GET /oauth/consent", () => new Request(`${CANONICAL}/oauth/consent?client_id=x`)],
    ["GET /images/<key>", () => new Request(`${CANONICAL}/images/someone/photo.webp`)],
    ["GET /mcpx", () => new Request(`${CANONICAL}/mcpx`)],
    ["GET /.well-knownx", () => new Request(`${CANONICAL}/.well-knownx`)],
    ["GET /robots.txtx", () => new Request(`${CANONICAL}/robots.txtx`)],
    ["GET /mcp\\..\\login", () => new Request(`${CANONICAL}/mcp\\..\\login`)],
    ["GET /.well-known/%2e%2e/login", () => new Request(`${CANONICAL}/.well-known/%2e%2e/login`)],
    ["GET /robots.txt/.%2e/login", () => new Request(`${CANONICAL}/robots.txt/.%2e/login`)],
    // The JWT check comes before the old-host 308 for a non-bypass path.
    ["GET a legacy host /login", () => new Request(`${LEGACY}/login`)],
  ])("without a JWT: %s → the Worker's 403", async (_label, make) => {
    await expectForbidden(await staging(make()));
  });

  it("with an expired JWT: GET /login → 403", async () => {
    const expired = await mint(key, { exp: Math.floor(Date.now() / 1000) - 3600 });
    await expectForbidden(await staging(withJwt(`${CANONICAL}/login`, expired)));
  });

  it("with a JWT for another AUD tag: GET /login → 403", async () => {
    await expectForbidden(await staging(withJwt(`${CANONICAL}/login`, await mint(key, { aud: ["another-app"] }))));
  });

  it.each<[string, () => Request, (res: Response) => Promise<void> | void]>([
    // The mocked build mounts the login module without its component, so React Router answers with the loader's
    // data: proof that the request reached the route.
    [
      "GET /login → 200 from the login loader",
      () => withJwt(`${CANONICAL}/login`, jwt),
      async (res) => {
        expect(res.status).toBe(200);
        expect(await res.json()).toHaveProperty("next");
      },
    ],
    [
      "GET / (signed out) → the app's own 302 to /login",
      () => withJwt(`${CANONICAL}/`, jwt),
      (res) => {
        expect(res.status).toBe(302);
        expect(res.headers.get("location")).toMatch(/\/login/);
      },
    ],
    [
      "GET /login.data → the data response",
      () => withJwt(`${CANONICAL}/login.data`, jwt),
      (res) => {
        expect(res.status).toBe(200);
      },
    ],
    [
      "GET /mcpx → the router's 404, not the 403",
      () => withJwt(`${CANONICAL}/mcpx`, jwt),
      (res) => {
        expect(res.status).toBe(404);
      },
    ],
  ])("with a valid JWT: %s, with X-Robots-Tag", async (_label, make, check) => {
    const res = await staging(make());
    await check(res);
    expect(res.headers.get("x-robots-tag")).toBe(NOINDEX);
  });

  it.each<[string, () => Request, number[]]>([
    [
      "POST /mcp → 401 with WWW-Authenticate (Bearer, no cookie)",
      () => json(`${CANONICAL}/mcp`, { jsonrpc: "2.0", id: 1, method: "tools/list" }),
      [401],
    ],
    [
      "GET /.well-known/oauth-protected-resource/mcp → 200",
      () => new Request(`${CANONICAL}/.well-known/oauth-protected-resource/mcp`),
      [200],
    ],
    [
      "GET /.well-known/oauth-authorization-server/api/auth → 200",
      () => new Request(`${CANONICAL}/.well-known/oauth-authorization-server/api/auth`),
      [200],
    ],
    ["GET /api/auth/jwks → 200", () => new Request(`${CANONICAL}/api/auth/jwks`), [200]],
    [
      "POST /api/auth/oauth2/token (bad grant) → Better Auth's own error",
      () => form(`${CANONICAL}/api/auth/oauth2/token`, "grant_type=authorization_code&code=nope&client_id=nope"),
      [400, 401],
    ],
    [
      "POST /api/auth/oauth2/register (empty body) → Better Auth's own answer",
      () => json(`${CANONICAL}/api/auth/oauth2/register`, {}),
      [400, 401],
    ],
    [
      "POST /api/auth/oauth2/revoke (unknown client) → Better Auth's own answer",
      () => form(`${CANONICAL}/api/auth/oauth2/revoke`, "token=nope&client_id=nope"),
      [200, 400, 401],
    ],
    ["GET /robots.txt → disallow-all", () => new Request(`${CANONICAL}/robots.txt`), [200]],
    [
      "OPTIONS /mcp (CORS preflight) → 204",
      () =>
        new Request(`${CANONICAL}/mcp`, {
          method: "OPTIONS",
          headers: { origin: "https://inspector.example.test", "access-control-request-method": "POST" },
        }),
      [204],
    ],
    ["GET a legacy host /mcp → 308 (bypass path, then the redirect)", () => new Request(`${LEGACY}/mcp`), [308]],
  ])("without a JWT, the bypass passes: %s, with X-Robots-Tag", async (_label, make, statuses) => {
    const res = await staging(make());
    expect(statuses).toContain(res.status);
    expect(res.headers.get("x-robots-tag")).toBe(NOINDEX);
  });

  it("the bypass answers keep their own headers: /mcp's WWW-Authenticate and CORS, the 308's Location", async () => {
    const mcp = await staging(json(`${CANONICAL}/mcp`, { jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(mcp.headers.get("www-authenticate")).toMatch(/Bearer/);
    expect(mcp.headers.get("access-control-allow-origin")).toBe("*");
    const moved = await staging(new Request(`${LEGACY}/mcp`));
    expect(moved.headers.get("location")).toBe(`${CANONICAL}/mcp`);
  });

  it("robots.txt body on staging is disallow-all", async () => {
    expect(await (await staging(new Request(`${CANONICAL}/robots.txt`))).text()).toMatch(/Disallow: \//);
  });
});
