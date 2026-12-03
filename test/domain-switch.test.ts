/**
 * Domain switch through the real Worker entry (plan docs/plans/studio-domain-switch.md §3.3–§3.4,
 * tests T4–T6 in §6.2, AC6, AC7, AC9).
 *
 * vitest.config.ts sets the test hosts: canonical BETTER_AUTH_URL = http://localhost:5173,
 * AUTH_EXTRA_ORIGINS = https://extra.example.test, REDIRECT_HOSTS = legacy.example.test.
 *
 * The React Router server build is a virtual module, so it is mocked (as in test/body-limit.test.ts)
 * with the real root, login, logout, app layout and settings route modules and a stub renderer.
 * Requests are built in JS: they show no network framing (rows DA7/DB7/DB10 cover that).
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { callAuth } from "~/server/auth-call";
import { getHostConfig } from "~/server/hosts";
import { sessionContext } from "~/server/session";
import { loader as settingsLoader } from "~/routes/settings";

vi.mock("virtual:react-router/server-build", async () => {
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const login = await import("~/routes/login");
  const logout = await import("~/routes/logout");
  const settings = await import("~/routes/settings");
  const routes = {
    root: { id: "root", path: "", module: { middleware: root.middleware, loader: root.loader } },
    "routes/login": { id: "routes/login", parentId: "root", path: "login", module: { loader: login.loader, action: login.action } },
    "routes/logout": { id: "routes/logout", parentId: "root", path: "logout", module: { loader: logout.loader, action: logout.action } },
    "routes/app-layout": { id: "routes/app-layout", parentId: "root", module: { middleware: layout.middleware } },
    "routes/settings": { id: "routes/settings", parentId: "routes/app-layout", path: "settings", module: { loader: settings.loader, action: settings.action } },
  };
  const assetRoutes = Object.fromEntries(
    Object.values(routes).map((r) => [
      r.id,
      { id: r.id, parentId: "parentId" in r ? r.parentId : undefined, path: r.path, module: "", hasAction: "action" in r.module, hasLoader: "loader" in r.module, hasClientAction: false, hasClientLoader: false, hasClientMiddleware: false, hasErrorBoundary: false },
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
const EXTRA = "https://extra.example.test";

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

/** A body stream that counts the bytes anyone pulls from it. */
function meteredBody(text: string) {
  const bytes = new TextEncoder().encode(text);
  const meter = { pulled: 0 };
  let sent = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent) return controller.close();
        sent = true;
        meter.pulled += bytes.byteLength;
        controller.enqueue(bytes);
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, meter, length: bytes.byteLength };
}

function expectRedirect(res: Response, location: string) {
  expect(res.status).toBe(308);
  expect(res.headers.get("location")).toBe(location);
  expect(res.headers.get("cache-control")).toBe("max-age=86400");
}

function expectCors(res: Response) {
  expect(res.headers.get("access-control-allow-origin")).toBe("*");
  expect(res.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
}

describe("test hosts from vitest.config.ts", () => {
  it("getHostConfig reads the test bindings", () => {
    expect(getHostConfig()).toEqual({
      canonicalOrigin: CANONICAL,
      extraTrustedOrigins: [EXTRA],
      redirectHosts: ["legacy.example.test"],
    });
  });
});

describe("T4 the redirect runs first in workers/app.ts (AC6)", () => {
  it("POST /logout with a body and no Content-Length → 308, not 411; the body is never read", async () => {
    const body = meteredBody("intent=logout");
    const request = new Request(`${LEGACY}/logout`, {
      method: "POST",
      body: body.stream,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(request.headers.get("content-length")).toBeNull();
    const res = await callWorker(request);
    expectRedirect(res, `${CANONICAL}/logout`);
    expect(body.meter.pulled).toBe(0);
  });

  it("POST with a Content-Length over the 64 KB limit → 308, not 413", async () => {
    const big = "a".repeat(70 * 1024);
    const body = meteredBody(big);
    const res = await callWorker(
      new Request(`${LEGACY}/logout`, {
        method: "POST",
        body: body.stream,
        headers: { "content-type": "application/x-www-form-urlencoded", "content-length": String(body.length) },
      }),
    );
    expectRedirect(res, `${CANONICAL}/logout`);
    expect(body.meter.pulled).toBe(0);
  });

  it("OPTIONS /mcp → 308 with CORS headers, not the 204 preflight", async () => {
    const res = await callWorker(new Request(`${LEGACY}/mcp`, { method: "OPTIONS" }));
    expectRedirect(res, `${CANONICAL}/mcp`);
    expectCors(res);
  });

  it("POST /mcp with a JSON body → 308 with CORS headers, not 401; the body is never read", async () => {
    const body = meteredBody(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    const res = await callWorker(
      new Request(`${LEGACY}/mcp`, {
        method: "POST",
        body: body.stream,
        headers: { "content-type": "application/json", "content-length": String(body.length) },
      }),
    );
    expectRedirect(res, `${CANONICAL}/mcp`);
    expectCors(res);
    expect(body.meter.pulled).toBe(0);
  });

  it("bodiless POST and DELETE /mcp → 308, not 411 or 401", async () => {
    for (const method of ["POST", "DELETE"]) {
      const res = await callWorker(new Request(`${LEGACY}/mcp`, { method }));
      expectRedirect(res, `${CANONICAL}/mcp`);
    }
  });

  it("GET /.well-known/* → 308 with CORS headers; /api/auth/* → 308 without them", async () => {
    const wellKnown = await callWorker(new Request(`${LEGACY}/.well-known/oauth-authorization-server/api/auth`));
    expectRedirect(wellKnown, `${CANONICAL}/.well-known/oauth-authorization-server/api/auth`);
    expectCors(wellKnown);
    const auth = await callWorker(new Request(`${LEGACY}/api/auth/get-session`));
    expectRedirect(auth, `${CANONICAL}/api/auth/get-session`);
    expect(auth.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("an app page keeps its path and query", async () => {
    const res = await callWorker(new Request(`${LEGACY}/items/abc?x=1&y=%20z`));
    expectRedirect(res, `${CANONICAL}/items/abc?x=1&y=%20z`);
  });
});

describe("T5 hosts not in REDIRECT_HOSTS behave as before", () => {
  it("GET http://localhost:5173/login → 200, not redirected", async () => {
    const res = await callWorker(new Request(`${CANONICAL}/login`));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("the extra trusted origin is served, not redirected (GET /login → 200)", async () => {
    const res = await callWorker(new Request(`${EXTRA}/login`));
    expect(res.status).toBe(200);
  });

  it("near-miss hosts are not redirected", async () => {
    for (const host of ["https://legacy.example.test.evil.test", "https://xlegacy.example.test"]) {
      const res = await callWorker(new Request(`${host}/login`));
      expect(res.status, host).toBe(200);
    }
  });

  it("on the canonical host, the body check still runs: POST /logout with a body and no Content-Length → 411", async () => {
    const body = meteredBody("intent=logout");
    const res = await callWorker(
      new Request(`${CANONICAL}/logout`, {
        method: "POST",
        body: body.stream,
        headers: { origin: CANONICAL, "content-type": "application/x-www-form-urlencoded" },
      }),
    );
    expect(res.status).toBe(411);
  });

  it("on the canonical host, a bodiless POST /logout → 302 (never 411)", async () => {
    const res = await callWorker(new Request(`${CANONICAL}/logout`, { method: "POST", headers: { origin: CANONICAL } }));
    expect(res.status).toBe(302);
  });
});

describe("T6 Settings shows the canonical MCP URL whichever host serves it (AC9)", () => {
  it.each([`${EXTRA}/settings`, `${CANONICAL}/settings`, "https://other.example.test/settings"])("request %s → mcpUrl on the canonical origin", async (url) => {
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: `settings-${crypto.randomUUID()}`, name: "S", email: "s@example.test" }, session: {} } as never);
    const data = await settingsLoader({ request: new Request(url), params: {}, context } as never);
    expect(data.mcpUrl).toBe(`${CANONICAL}/mcp`);
  });
});

describe("AC7 callAuth on the extra trusted origin while baseURL is the canonical host", () => {
  it("sign-up, sign-in and sign-out work; no cookie has a Domain attribute", async () => {
    const email = `domain-switch+${crypto.randomUUID()}@example.test`;
    const password = `pw-${crypto.randomUUID()}`;
    const up = await callAuth(new Request(`${EXTRA}/signup`), "/sign-up/email", { body: { name: "Extra", email, password } });
    expect(up.ok).toBe(true);
    const inn = await callAuth(new Request(`${EXTRA}/login`), "/sign-in/email", { body: { email, password } });
    expect(inn.ok).toBe(true);
    if (!inn.ok || !up.ok) return;
    const cookie = inn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const out = await callAuth(new Request(`${EXTRA}/logout`, { headers: { cookie } }), "/sign-out", { body: {} });
    expect(out.ok).toBe(true);
    for (const res of [up, inn, out]) {
      if (!res.ok) continue;
      for (const c of res.headers.getSetCookie()) expect(c).not.toMatch(/;\s*Domain=/i);
    }
    expect(inn.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("the same calls from an untrusted host are refused (403)", async () => {
    const res = await callAuth(new Request("https://evil.example.test/login"), "/sign-in/email", {
      body: { email: "nobody@example.test", password: "not-a-real-password" },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(403);
  });
});

/** Signs a new user up on the canonical host and returns their session cookie header. */
async function signedInCookie() {
  const email = `domain-switch+${crypto.randomUUID()}@example.test`;
  const res = await callAuth(new Request(`${CANONICAL}/signup`), "/sign-up/email", {
    body: { name: "Signed in", email, password: `pw-${crypto.randomUUID()}` },
  });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error("sign-up failed");
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

describe("security audit: login never redirects off the origin", () => {
  it("signed in, GET /login?next=/%5Cevil.example → Location: /", async () => {
    const cookie = await signedInCookie();
    const res = await callWorker(new Request(`${CANONICAL}/login?next=/%5Cevil.example`, { headers: { cookie } }));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
  });
});
