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
import { designCreateSchema } from "~/lib/schemas";
import { callAuth } from "~/server/auth-call";
import { createDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { getHostConfig } from "~/server/hosts";
import { sessionContext } from "~/server/session";
import { loader as settingsLoader } from "~/routes/settings";
import { getAuth } from "~/server/auth";
import { consentRows, countRows, issueToken } from "./oauth-fixtures";

vi.mock("virtual:react-router/server-build", async () => {
  const root = await import("~/root");
  const layout = await import("~/routes/app-layout");
  const login = await import("~/routes/login");
  const logout = await import("~/routes/logout");
  const settings = await import("~/routes/settings");
  const designSave = await import("~/routes/design-save");
  const routes = {
    root: { id: "root", path: "", module: { middleware: root.middleware, loader: root.loader } },
    "routes/login": { id: "routes/login", parentId: "root", path: "login", module: { loader: login.loader, action: login.action } },
    "routes/logout": { id: "routes/logout", parentId: "root", path: "logout", module: { loader: logout.loader, action: logout.action } },
    "routes/app-layout": { id: "routes/app-layout", parentId: "root", module: { middleware: layout.middleware } },
    "routes/settings": {
      id: "routes/settings",
      parentId: "routes/app-layout",
      path: "settings",
      module: { loader: settings.loader, action: settings.action },
    },
    "routes/design-save": {
      id: "routes/design-save",
      parentId: "routes/app-layout",
      path: "designs/:id/save",
      module: { loader: designSave.loader, action: designSave.action },
    },
  };
  const assetRoutes = Object.fromEntries(
    Object.values(routes).map((r) => [
      r.id,
      {
        id: r.id,
        parentId: "parentId" in r ? r.parentId : undefined,
        path: r.path,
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
  it.each([`${EXTRA}/settings`, `${CANONICAL}/settings`, "https://other.example.test/settings"])(
    "request %s → mcpUrl on the canonical origin",
    async (url) => {
      const context = new RouterContextProvider();
      context.set(sessionContext, {
        user: { id: `settings-${crypto.randomUUID()}`, name: "S", email: "s@example.test" },
        session: {},
      } as never);
      const data = await settingsLoader({ request: new Request(url), params: {}, context } as never);
      expect(data.mcpUrl).toBe(`${CANONICAL}/mcp`);
    },
  );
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

/** Signs a new user up on the canonical host and returns their id and session cookie header. */
async function signedIn() {
  const email = `domain-switch+${crypto.randomUUID()}@example.test`;
  const res = await callAuth<{ user: { id: string } }>(new Request(`${CANONICAL}/signup`), "/sign-up/email", {
    body: { name: "Signed in", email, password: `pw-${crypto.randomUUID()}` },
  });
  expect(res.ok).toBe(true);
  if (!res.ok) throw new Error("sign-up failed");
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { userId: res.data.user.id, cookie };
}

describe("security audit: login never redirects off the origin", () => {
  it("signed in, GET /login?next=/%5Cevil.example → Location: /", async () => {
    const { cookie } = await signedIn();
    const res = await callWorker(new Request(`${CANONICAL}/login?next=/%5Cevil.example`, { headers: { cookie } }));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
  });
});

/** A POST with a sized body: a Request built in JS has no Content-Length, and the entry refuses that (411). */
function sizedPost(url: string, headers: Record<string, string>, body: string, contentType: string, method = "POST") {
  const length = String(new TextEncoder().encode(body).byteLength);
  return new Request(url, { method, headers: { ...headers, "content-type": contentType, "content-length": length }, body });
}
const FORM = "application/x-www-form-urlencoded";
const JSON_TYPE = "application/json";

describe("security audit: writes from another origin are refused (403) outside /mcp and /api/auth", () => {
  const SAME_SITE = "https://www.cimelia.pl";

  it("POST /logout with Origin: https://www.cimelia.pl → 403", async () => {
    const res = await callWorker(new Request(`${CANONICAL}/logout`, { method: "POST", headers: { origin: SAME_SITE } }));
    expect(res.status).toBe(403);
  });

  it("T4 (plan studio-staging §3.5, R3): POST /logout with Origin: https://preview-studio.cimelia.pl → 403", async () => {
    // Staging is same-site with production, so a form posted from staging carries production's Lax cookie.
    const STAGING_ORIGIN = "https://preview-studio.cimelia.pl";
    const res = await callWorker(new Request(`${CANONICAL}/logout`, { method: "POST", headers: { origin: STAGING_ORIGIN } }));
    expect(res.status).toBe(403);
    const prefs = await callWorker(sizedPost(`${CANONICAL}/preferences`, { origin: STAGING_ORIGIN }, "theme=dark", FORM));
    expect(prefs.status).toBe(403);
  });

  it("PUT, PATCH and DELETE from another origin → 403 too; POST /preferences → 403", async () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      const res = await callWorker(new Request(`${CANONICAL}/logout`, { method, headers: { origin: SAME_SITE } }));
      expect(res.status, method).toBe(403);
    }
    const prefs = await callWorker(sizedPost(`${CANONICAL}/preferences`, { origin: SAME_SITE }, "theme=dark", FORM));
    expect(prefs.status).toBe(403);
  });

  it("POST /logout from its own origin → 302; with no Origin header → 302", async () => {
    const own = await callWorker(new Request(`${CANONICAL}/logout`, { method: "POST", headers: { origin: CANONICAL } }));
    expect(own.status).toBe(302);
    const none = await callWorker(new Request(`${CANONICAL}/logout`, { method: "POST" }));
    expect(none.status).toBe(302);
  });

  it("a GET from another origin is not refused", async () => {
    const res = await callWorker(new Request(`${CANONICAL}/login`, { headers: { origin: SAME_SITE } }));
    expect(res.status).toBe(200);
  });

  it("/mcp and /api/auth are left to their own checks (not this 403)", async () => {
    const mcp = await callWorker(
      sizedPost(
        `${CANONICAL}/mcp`,
        { origin: "https://inspector.example.test" },
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        JSON_TYPE,
      ),
    );
    expect(mcp.status).toBe(401);
    const auth = await callWorker(
      sizedPost(
        `${CANONICAL}/api/auth/sign-in/email`,
        { origin: EXTRA },
        JSON.stringify({ email: "nobody@example.test", password: "not-a-real-password" }),
        JSON_TYPE,
      ),
    );
    expect(auth.status).not.toBe(403);
  });

  it("a same-origin form action (POST /settings) still reaches the action", async () => {
    const { cookie } = await signedIn();
    // Since the OAuth revoke fix (plan oauth-revoke-tokens AC8) the action answers an unknown intent with 400,
    // so this posts a revoke for a consent that does not exist: the action's own 404, never the 403.
    const res = await callWorker(
      sizedPost(`${CANONICAL}/settings`, { origin: CANONICAL, cookie }, "intent=revoke&id=no-such-consent", FORM),
    );
    expect(res.status).toBe(404);
    // React Router also answers 404 when no route matches, so the status alone does not prove the action ran.
    // The body does: the action's own answer, as JSON (probed 2026-12-03: a document POST /settings answers
    // `application/json` {"error":"not_found"}; an unmatched POST answers the document, here "document 404").
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({ error: "not_found" });
    // Near miss: an unmatched path gives the same status with a different body.
    const nowhere = await callWorker(
      sizedPost(`${CANONICAL}/settingz`, { origin: CANONICAL, cookie }, "intent=revoke&id=no-such-consent", FORM),
    );
    expect(nowhere.status).toBe(404);
    expect(await nowhere.text()).not.toContain("not_found");
  });

  it("security audit (oauth-revoke): a cross-origin POST /settings revoke → 403 and the grant is untouched; the same POST same-origin revokes it", async () => {
    // /settings is a destructive action since the OAuth revoke fix: a real consent, so a wrong 403 would show.
    const g = await issueToken({ auth: getAuth(), base: CANONICAL });
    const [consent] = await consentRows(g.userId, g.clientId);
    const body = `intent=revoke&id=${encodeURIComponent(consent!.id)}`;
    for (const origin of [SAME_SITE, "https://evil.example.test", "http://localhost:5174"]) {
      const res = await callWorker(sizedPost(`${CANONICAL}/settings`, { origin, cookie: g.cookie }, body, FORM));
      expect(res.status, origin).toBe(403);
    }
    expect(await countRows("oauth_consent", g.userId, g.clientId)).toBe(1);
    expect(await countRows("oauth_refresh_token", g.userId, g.clientId)).toBe(1);
    // Control: the same request from the app's own origin reaches the action and ends the grant.
    const own = await callWorker(sizedPost(`${CANONICAL}/settings`, { origin: CANONICAL, cookie: g.cookie }, body, FORM));
    expect(own.status).toBe(200);
    expect(await own.json()).toEqual({ ok: true });
    expect(await countRows("oauth_consent", g.userId, g.clientId)).toBe(0);
    expect(await countRows("oauth_refresh_token", g.userId, g.clientId)).toBe(0);
  });

  it("a same-origin POST /designs/:id/save still saves (200 with a new revision)", async () => {
    const { userId, cookie } = await signedIn();
    const inv = inventory(createDb(env.DB), userId);
    const d = await inv.designs.create(
      designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3, claspMm: "10" }),
    );
    const body = {
      revision: d.revision,
      cols: 4,
      rows: 3,
      grid: "00..........",
      mask: null,
      palette: [{ kind: "custom", symbol: "A", hex: "#ff0000", label: "red" }],
    };
    const res = await callWorker(
      sizedPost(`${CANONICAL}/designs/${d.id}/save`, { origin: CANONICAL, cookie }, JSON.stringify(body), JSON_TYPE),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { revision: string };
    expect(json.revision).not.toBe(d.revision);
    expect((await inv.designs.get(d.id))?.grid).toBe("00..........");
  });

  it("the same save from another origin → 403 and nothing changes", async () => {
    const { userId, cookie } = await signedIn();
    const inv = inventory(createDb(env.DB), userId);
    const d = await inv.designs.create(
      designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3, claspMm: "10" }),
    );
    const body = { revision: d.revision, cols: 4, rows: 3, grid: "00..........", mask: null, palette: [] };
    const res = await callWorker(
      sizedPost(`${CANONICAL}/designs/${d.id}/save`, { origin: SAME_SITE, cookie }, JSON.stringify(body), JSON_TYPE),
    );
    expect(res.status).toBe(403);
    expect(await inv.designs.get(d.id)).toMatchObject({ grid: "............", revision: d.revision });
  });
});

// ---------------------------------------------------------------------------------------------
// T11 (plan §6.2, §3.14; AC19, AC20). The request bodies are metered streams built in JS, with Content-Length set
// explicitly (workerd adds none to a JS-built body). Framing over the network is a row for after deploy (DA14).
describe("T11 same-origin check in workers/app.ts: refused writes, body never read, and the redirect first", () => {
  /** A form POST (or `method`) to `url` with a metered body; returns the response and the bytes pulled. */
  async function meteredWrite(url: string, origin: string, method = "POST") {
    const body = meteredBody("name=Shelf+A");
    const res = await callWorker(
      new Request(url, { method, body: body.stream, headers: { origin, "content-type": FORM, "content-length": String(body.length) } }),
    );
    return { res, pulled: body.meter.pulled };
  }

  it.each([
    "null",
    "https://www.cimelia.pl",
    "https://cimelia.pl",
    EXTRA, // trusted for sign-in, but still another origin
    "https://localhost:5173", // other scheme
    "http://localhost:5174", // other port
    "HTTP://LOCALHOST:5173", // recorded: browsers send a lower-case origin; the check compares strings exactly
  ])("T11: POST /locations with Origin %s → 403, and the body is never read", async (origin) => {
    const { res, pulled } = await meteredWrite(`${CANONICAL}/locations`, origin);
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Forbidden");
    expect(pulled).toBe(0);
  });

  it.each(["PUT", "PATCH", "DELETE"])("T11: %s /locations with a foreign Origin → 403, and the body is never read", async (method) => {
    const { res, pulled } = await meteredWrite(`${CANONICAL}/locations`, "https://www.cimelia.pl", method);
    expect(res.status).toBe(403);
    expect(pulled).toBe(0);
  });

  it("T11 near miss: the same POST with the request's own Origin is not refused by the check", async () => {
    const { res } = await meteredWrite(`${CANONICAL}/locations`, CANONICAL);
    expect(res.status).not.toBe(403);
  });

  it("T11 order: a POST to the redirected host (legacy.example.test) with a foreign Origin → 308, not 403; the body is never read", async () => {
    const { res, pulled } = await meteredWrite(`${LEGACY}/locations?x=1`, "https://www.cimelia.pl");
    expectRedirect(res, `${CANONICAL}/locations?x=1`);
    expect(pulled).toBe(0);
  });
});
