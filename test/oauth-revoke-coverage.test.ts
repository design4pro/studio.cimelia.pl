/**
 * Coverage added by the tester's independent check of the OAuth revoke fix (plan
 * docs/plans/oauth-revoke-tokens.md rev 3, §5 and §6.2). Each test names the plan id or AC clause it
 * covers; the map is in e2e/oauth-revoke.coverage.md. The main cases live in test/connected-apps.test.ts.
 *
 * Same setup as connected-apps.test.ts: tokens from the real flow on the app's own `getAuth()` (with the
 * grant hooks), "the old code" is `makeAuth(CANONICAL, { hooks: false })`, the Disconnect goes through
 * the real Settings action. Users and passwords come from `signUpUser` (made in the fixture, never printed).
 *
 * LOCAL ONLY: requests are built in JS and handed to the handlers or the Worker entry directly; every
 * POST sets Content-Length (postJson / postForm). Nothing here shows network framing.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { getAuth } from "~/server/auth";
import { MCP_PATH } from "~/server/auth-options";
import { handleMcp, unauthorized } from "~/server/mcp/handler";
import {
  callMcp,
  consentRows,
  countRows,
  deleteConsentRow,
  dpopProof,
  issueToken,
  isJwt,
  jwtClaims,
  makeAuth,
  type OAuthHost,
  postForm,
  postJson,
  postSettings,
  refresh,
  registerClient,
  signUpUser,
  type TokenBody,
} from "./oauth-fixtures";

vi.mock("virtual:react-router/server-build", () => ({}));
const { default: worker } = await import("../workers/app");

const CANONICAL = "http://localhost:5173";
const RESOURCE = `${CANONICAL}${MCP_PATH}`;
const H: OAuthHost = { auth: getAuth(), base: CANONICAL };
const OLD: OAuthHost = { auth: makeAuth(CANONICAL, { hooks: false }), base: CANONICAL };
const MCP_ACCEPT = { accept: "application/json, text/event-stream" };
const log = (...a: unknown[]) => console.log("[oauth-revoke-coverage]", ...a);

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const mcp = (token: string) => callWorker(callMcp(CANONICAL, token, "Bearer", MCP_ACCEPT));

async function disconnect(userId: string, clientId: string) {
  const rows = await consentRows(userId, clientId);
  expect(rows, "consent rows").toHaveLength(1);
  expect(await postSettings(userId, { intent: "revoke", id: rows[0]!.id })).toEqual({ status: 200, data: { ok: true } });
}

async function rowCounts(userId: string, clientId: string) {
  return {
    consent: await countRows("oauth_consent", userId, clientId),
    refresh: await countRows("oauth_refresh_token", userId, clientId),
    access: await countRows("oauth_access_token", userId, clientId),
  };
}

/** A refresh with the raw answer kept (status, headers, body), unlike the fixture's `refresh`. */
async function refreshRaw(h: OAuthHost, clientId: string, refreshToken: string) {
  const res = await h.auth.handler(
    postForm(`${h.base}/api/auth/oauth2/token`, { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId }),
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: (text ? JSON.parse(text) : {}) as TokenBody };
}

// ---------------------------------------------------------------------------------------------
describe("AC1: every refresh token the client held fails after a Disconnect", () => {
  it("AC1 (older rotated): after two rotations, the first, second and current refresh tokens all get 400 invalid_grant", async () => {
    const g = await issueToken(H);
    const r1 = await refresh(H, g.clientId, g.refreshToken!);
    expect(r1.status).toBe(200);
    const r2 = await refresh(H, g.clientId, r1.body.refresh_token!);
    expect(r2.status).toBe(200);
    await disconnect(g.userId, g.clientId);
    for (const [label, token] of [
      ["oldest", g.refreshToken!],
      ["middle", r1.body.refresh_token!],
      ["current", r2.body.refresh_token!],
    ] as const) {
      const r = await refresh(H, g.clientId, token);
      expect(r.status, label).toBe(400);
      expect(r.body.error, label).toBe("invalid_grant");
      expect(r.body.access_token, label).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("AC2 DPoP: Access-Control-Expose-Headers and Content-Type match the library's 401", () => {
  it("AC2/C3 DPoP: before the Worker's CORS, our 401 has the library's status, Content-Type and Access-Control-Expose-Headers", async () => {
    const proof = await dpopProof("POST", RESOURCE, "not-a-token");
    // Both straight from the handler (no withCors), so the Expose header is the challenge's own.
    const lib = await handleMcp(callMcp(CANONICAL, "not-a-token", "DPoP", { ...MCP_ACCEPT, dpop: proof }));
    const ours = unauthorized(callMcp(CANONICAL, "not-a-token", "DPoP", { dpop: proof }), { resource: RESOURCE }, "access revoked");
    log("AC2 DPoP expose", { lib: lib.headers.get("access-control-expose-headers"), ours: ours.headers.get("access-control-expose-headers") });
    expect(lib.status).toBe(401);
    expect(ours.status).toBe(lib.status);
    expect(ours.headers.get("content-type")).toBe("application/json");
    expect(ours.headers.get("content-type")).toBe(lib.headers.get("content-type"));
    expect(ours.headers.get("access-control-expose-headers")).toBe(lib.headers.get("access-control-expose-headers"));
  });
});

// ---------------------------------------------------------------------------------------------
describe("AC8: a userId field in the POST is ignored (positive near miss)", () => {
  it("AC8/C9b: A posts A's own consent id with userId naming B → A's grant ends, B's grant for the same client is untouched", async () => {
    const a = await issueToken(H);
    const b = await issueToken(H, { clientId: a.clientId });
    const beforeB = await rowCounts(b.userId, a.clientId);
    const aConsent = (await consentRows(a.userId, a.clientId))[0]!.id;
    const res = await postSettings(a.userId, { intent: "revoke", id: aConsent, userId: b.userId });
    expect(res).toEqual({ status: 200, data: { ok: true } });
    expect(await rowCounts(a.userId, a.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
    expect(await rowCounts(b.userId, a.clientId)).toEqual(beforeB);
    expect((await mcp(b.accessToken)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("AC16: a refresh token that survived a Disconnect", () => {
  it("AC16 (refresh): leftover refresh with no consent → 400 invalid_grant, Cache-Control no-store, no token fields; no token rows after", async () => {
    const g = await issueToken(H);
    await deleteConsentRow(g.userId, g.clientId); // the old Disconnect: tokens left behind
    const r = await refreshRaw(H, g.clientId, g.refreshToken!);
    log("AC16 refresh", r.status, r.body, r.headers.get("cache-control"));
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: "invalid_grant", error_description: "access revoked" });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await rowCounts(g.userId, g.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
  });
});

// ---------------------------------------------------------------------------------------------
describe("Sweep scoping (plan §3.3 sweep(), §7.2): near misses for the client and the user", () => {
  it("§3.3 sweep near miss (client): connecting client Y runs the consent sweep and a token request, and the live grant for X keeps working", async () => {
    const x = await issueToken(H);
    await issueToken(H, { user: x }); // consent + token for Y: sweep() and confirmGrant() over all of x's rows
    const before = await rowCounts(x.userId, x.clientId);
    expect(before.refresh).toBe(1);
    expect((await refresh(H, x.clientId, x.refreshToken!)).status).toBe(200);
    expect((await mcp(x.accessToken)).status).toBe(200);
  });

  it("§3.3 sweep near miss (userId): B's consent and token request for the same client never delete A's leftover rows", async () => {
    // A: a leftover from the old Disconnect (consent gone, tokens left).
    const a = await issueToken(OLD);
    await deleteConsentRow(a.userId, a.clientId);
    expect(await countRows("oauth_refresh_token", a.userId, a.clientId)).toBe(1);
    // B connects the same client with the fixed code: the consent sweep and confirmGrant run for B only.
    await issueToken(H, { clientId: a.clientId });
    expect(await countRows("oauth_refresh_token", a.userId, a.clientId)).toBe(1);
    // A's own next request is what ends A's leftover.
    expect((await refresh(H, a.clientId, a.refreshToken!)).status).toBe(400);
    expect(await countRows("oauth_refresh_token", a.userId, a.clientId)).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
describe("C19 (AC20, R23): client credentials", () => {
  /**
   * The app's options set no `clientPrivileges`, so the library refuses to give any client
   * `client_credentials_scopes` ("configure-client-credentials-scopes" needs it), and the grant answers
   * 400 unauthorized_client. A signed-in dynamic registration may still ask for the grant. The test then
   * sets the scopes in D1 (a state the app cannot reach today) to see what the fix does with such a token.
   */
  async function clientCredentialsClient() {
    const owner = await signUpUser(H);
    const reg = await H.auth.handler(
      postJson(
        `${CANONICAL}/api/auth/oauth2/register`,
        {
          client_name: "C19 machine client",
          grant_types: ["client_credentials"],
          response_types: [],
          token_endpoint_auth_method: "client_secret_post",
        },
        { origin: CANONICAL, cookie: owner.cookie },
      ),
    );
    const body = (await reg.json()) as { client_id?: string; client_secret?: string; error_description?: string };
    expect(reg.status, `register: ${body.error_description ?? ""}`).toBe(201);
    expect(body.client_secret).toBeTruthy();
    return { clientId: body.client_id!, secret: body.client_secret! };
  }

  async function clientCredentialsToken(clientId: string, secret: string, resource: string | null) {
    const fields: Record<string, string> = { grant_type: "client_credentials", client_id: clientId, client_secret: secret };
    if (resource) fields.resource = resource;
    const res = await H.auth.handler(postForm(`${CANONICAL}/api/auth/oauth2/token`, fields));
    return { status: res.status, body: (await res.json()) as TokenBody };
  }

  it("C19 (recorded): with the app's real options a client_credentials client gets no scopes, so its token request is refused (400 unauthorized_client)", async () => {
    const c = await clientCredentialsClient();
    const t = await clientCredentialsToken(c.clientId, c.secret, RESOURCE);
    log("C19 app config", t.status, t.body.error, t.body.error_description);
    expect(t.status).toBe(400);
    expect(t.body.error).toBe("unauthorized_client");
    expect(t.body.access_token).toBeUndefined();
  });

  it("C19/AC20: a client_credentials grant with resource → 200, a JWT with sub = azp = client id (R23); that token gets 401 on /mcp", async () => {
    const c = await clientCredentialsClient();
    await env.DB.prepare("UPDATE oauth_client SET client_credentials_scopes = ? WHERE client_id = ?")
      .bind(JSON.stringify(["c19:read"]), c.clientId)
      .run();
    const t = await clientCredentialsToken(c.clientId, c.secret, RESOURCE);
    log("C19 seeded", t.status, t.body.error ?? "ok");
    expect(t.status).toBe(200);
    expect(isJwt(t.body.access_token!)).toBe(true);
    const claims = jwtClaims(t.body.access_token!);
    expect(claims.sub).toBe(c.clientId);
    expect(claims.azp).toBe(c.clientId);
    const res = await mcp(t.body.access_token!);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error_description="access revoked"');
  });

  it("C19 near miss (AC21): the same grant with no resource → opaque token → 400 invalid_target, no tokens", async () => {
    const c = await clientCredentialsClient();
    await env.DB.prepare("UPDATE oauth_client SET client_credentials_scopes = ? WHERE client_id = ?")
      .bind(JSON.stringify(["c19:read"]), c.clientId)
      .run();
    const t = await clientCredentialsToken(c.clientId, c.secret, null);
    expect(t.status).toBe(400);
    expect(t.body).toMatchObject({ error: "invalid_target" });
    expect(t.body.access_token).toBeUndefined();
  });
});

// Registration with no session is still refused for client_credentials (library rule, kept as a pin).
describe("C19 boundary: unauthenticated registration", () => {
  it("C19 boundary: dynamic registration WITHOUT a session asking for client_credentials → 4xx", async () => {
    const reg = await H.auth.handler(
      postJson(`${CANONICAL}/api/auth/oauth2/register`, {
        client_name: "C19 anon",
        grant_types: ["client_credentials"],
        token_endpoint_auth_method: "client_secret_post",
      }),
    );
    expect(reg.status).toBeGreaterThanOrEqual(400);
    expect(reg.status).toBeLessThan(500);
    // and a normal public client still registers (control)
    expect(await registerClient(H)).toBeTruthy();
  });
});
