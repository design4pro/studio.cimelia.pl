/**
 * Runtime probes for the domain switch (plan docs/plans/studio-domain-switch.md, §7.1 claims U1–U6
 * and U14; probe definitions T2, T3, T7–T10 in §6.1/§6.2). Each test records the behaviour observed
 * here and pins it with assertions.
 *
 * WHAT WAS CONFIGURED: every auth instance here is
 *   betterAuth(buildAuthOptions({ database: D1 (drizzle), baseURL, trustedOrigins: [...], secret: env.BETTER_AUTH_SECRET }))
 * i.e. the app's real options (jwt + mcp + cimd plugins, resource = `${baseURL}/mcp`), with the
 * trusted origins passed through `AuthConfig.trustedOrigins` as the app does (plan §3.4). (When the
 * probes were first run, before that field existed, they were set on top of the options instead.) Hosts:
 *   X (issuer, "inventory") = https://inventory.example.test
 *   Y (trusted extra, "studio") = https://studio.example.test
 * `.example.test` stands in for `cimelia.pl` so no test names a production host.
 *
 * LOCAL ONLY: requests are built in JS and handed to `auth.handler` / `requireMcpAuth` directly.
 * workerd adds no Content-Length to a JS-built body, so every POST sets it explicitly. Nothing here
 * shows network framing, Cloudflare's Host handling or browser behaviour (rows DA1-DA12 and DB1-DB14 cover those).
 */
import { env } from "cloudflare:workers";
import { requireMcpAuth } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { buildAuthOptions, MCP_PATH } from "~/server/auth-options";
import { createDb } from "~/server/db/client";
import * as schema from "~/server/db/schema";
import { afterTokenCheck } from "~/server/mcp/handler";
import {
  cookieHeader,
  deleteConsentRow,
  issueToken,
  makeAuth as makeAppAuth,
  postForm,
  postJson,
  postSettings,
  refresh as refreshVia,
} from "./oauth-fixtures";

const INVENTORY = "https://inventory.example.test";
const STUDIO = "https://studio.example.test";

function makeAuth(baseURL: string, trustedOrigins: string[] = []) {
  return betterAuth(
    buildAuthOptions({
      database: drizzleAdapter(createDb(env.DB), { provider: "sqlite", schema }),
      baseURL,
      trustedOrigins,
      secret: env.BETTER_AUTH_SECRET,
      signupOpen: true,
      rateLimit: false,
    }),
  );
}
type AnyAuth = ReturnType<typeof makeAuth>;

const log = (...a: unknown[]) => console.log("[domain-probes]", ...a);

function newCreds() {
  // Made up inside the test; never printed.
  return { email: `domainprobe+${crypto.randomUUID()}@example.test`, password: `pw-${crypto.randomUUID()}` };
}

async function signUp(auth: AnyAuth, host: string) {
  const creds = newCreds();
  const res = await auth.handler(postJson(`${host}/api/auth/sign-up/email`, { name: "Probe", ...creds }, { origin: host }));
  return { creds, res };
}

// ---------------------------------------------------------------------------------------------
describe("U1 + U3 (T7): baseURL inventory, studio trusted; auth on studio URLs with Origin studio", () => {
  const auth = makeAuth(INVENTORY, [STUDIO]);

  it("U1: sign-up, sign-in and sign-out on studio all return 200; the session is usable on studio", async () => {
    const { creds, res: up } = await signUp(auth, STUDIO);
    const inn = await auth.handler(postJson(`${STUDIO}/api/auth/sign-in/email`, creds, { origin: STUDIO }));
    const cookie = cookieHeader(inn);
    const session = await auth.handler(new Request(`${STUDIO}/api/auth/get-session`, { headers: { cookie } }));
    const sessionBody = (await session.json()) as { user?: { email?: string } } | null;
    const out = await auth.handler(postJson(`${STUDIO}/api/auth/sign-out`, {}, { origin: STUDIO, cookie }));
    log("U1 statuses", { signUp: up.status, signIn: inn.status, getSession: session.status, signOut: out.status });

    expect(up.status).toBe(200);
    expect(inn.status).toBe(200);
    expect(session.status).toBe(200);
    expect(sessionBody?.user?.email).toBe(creds.email);
    expect(out.status).toBe(200);
    // Sign-out deletes the session row: the old session_token alone no longer yields a session.
    const tokenOnly = cookie
      .split("; ")
      .filter((c) => c.includes("session_token="))
      .join("; ");
    const after = await auth.handler(new Request(`${STUDIO}/api/auth/get-session`, { headers: { cookie: tokenOnly } }));
    expect(await after.json()).toBeNull();
    // Recorded, not a domain-switch effect: a client that keeps the old signed session_data cookie
    // (cookieCache, maxAge 5 min) still gets the session back until that cache expires. Browsers drop it,
    // because sign-out sends Max-Age=0 for it.
    const stale = await auth.handler(new Request(`${STUDIO}/api/auth/get-session`, { headers: { cookie } }));
    const staleBody = await stale.json();
    log("U1 get-session after sign-out with the old session_data cookie kept:", staleBody ? "session returned (cookie cache)" : "null");
    expect(staleBody).not.toBeNull();
  });

  it("U3: every Set-Cookie on studio sign-up, sign-in and sign-out has the __Secure- prefix, Secure, and no Domain", async () => {
    const { creds, res: up } = await signUp(auth, STUDIO);
    const inn = await auth.handler(postJson(`${STUDIO}/api/auth/sign-in/email`, creds, { origin: STUDIO }));
    const out = await auth.handler(postJson(`${STUDIO}/api/auth/sign-out`, {}, { origin: STUDIO, cookie: cookieHeader(inn) }));
    for (const [step, res] of [
      ["sign-up", up],
      ["sign-in", inn],
      ["sign-out", out],
    ] as const) {
      const cookies = res.headers.getSetCookie();
      log(
        `U3 ${step} cookie names/attrs`,
        cookies.map((c) => c.replace(/=[^;]*/, "=<v>")),
      );
      expect(cookies.length).toBeGreaterThan(0);
      for (const c of cookies) {
        expect(c.startsWith("__Secure-")).toBe(true);
        expect(c).toMatch(/;\s*Secure/i);
        expect(c).not.toMatch(/;\s*Domain=/i);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("U2 (T8): an untrusted Origin is refused before the password is checked", () => {
  const auth = makeAuth(INVENTORY, [STUDIO]);
  // AC8 near misses, mapped to the test hosts (apex, www, another subdomain, suffix trick, http, port).
  const NEAR_MISSES = [
    "https://example.test",
    "https://www.example.test",
    "https://shop.example.test",
    "https://studio.example.test.evil.test",
    "https://evilstudio.example.test",
    "http://studio.example.test",
    "https://studio.example.test:8443",
    "null",
  ];

  it.each(NEAR_MISSES)("U2: sign-in with Origin %s and the CORRECT password → 403 (no cookie on the request)", async (origin) => {
    const { creds } = await signUp(auth, STUDIO);
    const res = await auth.handler(postJson(`${STUDIO}/api/auth/sign-in/email`, creds, { origin }));
    const body = await res.text();
    log("U2 correct pw", origin, res.status, body.slice(0, 120), "set-cookie:", res.headers.getSetCookie().length);
    expect(res.status).toBe(403);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("U2: with a WRONG password the same Origin also gets 403, not 401 (origin check runs first)", async () => {
    const { creds } = await signUp(auth, STUDIO);
    const bad = await auth.handler(
      postJson(`${STUDIO}/api/auth/sign-in/email`, { ...creds, password: "wrong-password-1" }, { origin: "https://www.example.test" }),
    );
    const control = await auth.handler(
      postJson(`${STUDIO}/api/auth/sign-in/email`, { ...creds, password: "wrong-password-1" }, { origin: STUDIO }),
    );
    log("U2 wrong pw: untrusted origin", bad.status, "| trusted origin (control)", control.status);
    expect(bad.status).toBe(403);
    expect(control.status).toBe(401);
  });

  it("U2: sign-up with an untrusted Origin → 403; with a Cookie header present it is also 403", async () => {
    const up = await auth.handler(
      postJson(`${STUDIO}/api/auth/sign-up/email`, { name: "Probe", ...newCreds() }, { origin: "https://shop.example.test" }),
    );
    const { creds } = await signUp(auth, STUDIO);
    const withCookie = await auth.handler(
      postJson(`${STUDIO}/api/auth/sign-in/email`, creds, { origin: "https://www.example.test", cookie: "x=1" }),
    );
    log("U2 sign-up untrusted", up.status, "| sign-in untrusted + cookie", withCookie.status);
    expect(up.status).toBe(403);
    expect(withCookie.status).toBe(403);
  });

  it("U2 (boundary, recorded): a sign-in with NO Origin, NO Referer, NO Cookie and no Sec-Fetch-* headers is NOT origin-checked → 200", async () => {
    // Source: better-auth/dist/api/middlewares/origin-check.mjs validateFormCsrf: with no cookie, the
    // origin is checked only when Origin/Referer or a Sec-Fetch-* header is present. A browser always
    // sends Origin on a cross-origin POST, so this is a non-browser client (curl), which CSRF does not cover.
    const { creds } = await signUp(auth, STUDIO);
    const res = await auth.handler(postJson(`${STUDIO}/api/auth/sign-in/email`, creds));
    log("U2 no-origin sign-in", res.status);
    expect(res.status).toBe(200);
  });

  it("U2 (boundary, recorded): Referer alone is checked when Origin is missing", async () => {
    const { creds } = await signUp(auth, STUDIO);
    const bad = await auth.handler(postJson(`${STUDIO}/api/auth/sign-in/email`, creds, { referer: "https://www.example.test/page" }));
    const good = await auth.handler(postJson(`${STUDIO}/api/auth/sign-in/email`, creds, { referer: `${STUDIO}/login` }));
    log("U2 referer: untrusted", bad.status, "| trusted", good.status);
    expect(bad.status).toBe(403);
    expect(good.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("U4 (T9): discovery metadata takes issuer and resource from baseURL, not the request host", () => {
  const auth = makeAuth(INVENTORY, [STUDIO]);

  it("U4: authorization-server metadata fetched on studio names the inventory issuer and endpoints", async () => {
    const res = await auth.handler(new Request(`${STUDIO}/.well-known/oauth-authorization-server/api/auth`));
    const meta = (await res.json()) as Record<string, unknown>;
    log("U4 AS metadata on studio", res.status, {
      issuer: meta.issuer,
      authorization_endpoint: meta.authorization_endpoint,
      token_endpoint: meta.token_endpoint,
      jwks_uri: meta.jwks_uri,
    });
    expect(res.status).toBe(200);
    expect(meta.issuer).toBe(`${INVENTORY}/api/auth`);
    expect(meta.authorization_endpoint).toBe(`${INVENTORY}/api/auth/oauth2/authorize`);
    expect(meta.token_endpoint).toBe(`${INVENTORY}/api/auth/oauth2/token`);
    expect(String(meta.jwks_uri)).toMatch(new RegExp(`^${INVENTORY.replace(/\./g, "\\.")}/`));
  });

  it("U4: protected-resource metadata fetched on studio names the inventory resource and issuer", async () => {
    const res = await auth.handler(new Request(`${STUDIO}/.well-known/oauth-protected-resource${MCP_PATH}`));
    const meta = (await res.json()) as { resource?: string; authorization_servers?: string[] };
    log("U4 PR metadata on studio", res.status, meta.resource, meta.authorization_servers);
    expect(res.status).toBe(200);
    expect(meta.resource).toBe(`${INVENTORY}${MCP_PATH}`);
    expect(meta.authorization_servers).toEqual([`${INVENTORY}/api/auth`]);
  });

  it("U4 (near miss): a Host / X-Forwarded-Host header naming studio does not change the issuer", async () => {
    const res = await auth.handler(
      new Request(`${STUDIO}/.well-known/oauth-authorization-server/api/auth`, {
        headers: { host: "studio.example.test", "x-forwarded-host": "studio.example.test", "x-forwarded-proto": "https" },
      }),
    );
    const meta = (await res.json()) as { issuer?: string };
    expect(meta.issuer).toBe(`${INVENTORY}/api/auth`);
  });
});

// ---------------------------------------------------------------------------------------------
describe("U5 + U6 (T10): a token issued under inventory, presented after the switch to studio", () => {
  // Two configs in one run: same D1 (users, sessions, oauth clients, JWKS) and same secret; only baseURL differs.
  const before = makeAuth(INVENTORY);
  const after = makeAuth(STUDIO, [INVENTORY]);
  const REDIRECT_URI = "http://127.0.0.1:33418/callback";

  /** register → sign in → authorize (PKCE) → consent → token, all on the inventory auth (shared fixture). */
  async function issueTokenOnInventory() {
    const g = await issueToken({ auth: before, base: INVENTORY });
    return { clientId: g.clientId, creds: g.creds, accessToken: g.accessToken, refreshToken: g.refreshToken };
  }

  function jwtClaims(token: string) {
    const part = token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)) as { iss?: string; aud?: string | string[]; sub?: string };
  }

  /** The app's handleMcp shape (app/server/mcp/handler.ts) with the given auth, reaching a stub handler. */
  function mcpGuard(auth: AnyAuth, base: string) {
    return requireMcpAuth(auth, async (_req, claims) => Response.json({ reached: true, sub: claims.sub }), {
      resource: `${base}${MCP_PATH}`,
    });
  }
  const callMcp = (base: string, token: string) =>
    postJson(`${base}${MCP_PATH}`, { jsonrpc: "2.0", id: 1, method: "tools/list" }, { authorization: `Bearer ${token}` });

  it("U5: the inventory token works on inventory; after the switch, studio /mcp answers 401 pointing at studio metadata", async () => {
    const { accessToken } = await issueTokenOnInventory();
    const claims = jwtClaims(accessToken);
    log("U5 token claims", { iss: claims.iss, aud: claims.aud });
    expect(claims.iss).toBe(`${INVENTORY}/api/auth`);

    // Positive control: the token is valid where it was issued.
    const ok = await mcpGuard(before, INVENTORY)(callMcp(INVENTORY, accessToken));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { reached?: boolean }).reached).toBe(true);

    // After the switch: studio config, same D1 and JWKS.
    const res = await mcpGuard(after, STUDIO)(callMcp(STUDIO, accessToken));
    const www = res.headers.get("www-authenticate") ?? "";
    log("U5 studio verdict", res.status, www);
    expect(res.status).toBe(401);
    expect(www).toContain(`resource_metadata="${STUDIO}/.well-known/oauth-protected-resource${MCP_PATH}"`);
    expect(www).not.toContain("inventory.example.test");
  });

  it("U6: the old refresh token, presented to the studio token endpoint, cannot yield a token studio /mcp accepts", async () => {
    const { clientId, refreshToken } = await issueTokenOnInventory();
    expect(refreshToken, "offline_access should give a refresh token").toBeTruthy();

    const attempts: Record<string, { status: number; error?: string; studioMcp?: number }> = {};
    for (const [label, resource] of [
      ["resource=studio", `${STUDIO}${MCP_PATH}`],
      ["no resource", undefined],
    ] as const) {
      const fields: Record<string, string> = { grant_type: "refresh_token", refresh_token: refreshToken!, client_id: clientId };
      if (resource) fields.resource = resource;
      const res = await after.handler(postForm(`${STUDIO}/api/auth/oauth2/token`, fields));
      const body = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
      const entry: (typeof attempts)[string] = { status: res.status, error: body.error ?? undefined };
      if (body.access_token) {
        const c = jwtClaims(body.access_token);
        log(`U6 ${label} new token claims`, { iss: c.iss, aud: c.aud });
        entry.studioMcp = (await mcpGuard(after, STUDIO)(callMcp(STUDIO, body.access_token))).status;
      }
      attempts[label] = entry;
      if (body.error_description) log(`U6 ${label} error_description`, body.error_description);
    }
    log("U6 refresh attempts on studio", attempts);
    // Pinned observation: whichever way the refresh goes, no attempt ends with studio /mcp accepting a token.
    for (const a of Object.values(attempts)) expect(a.studioMcp === undefined || a.studioMcp === 401).toBe(true);
    // Observed: with resource=studio the refresh is refused (400 invalid_target: the grant is bound to the
    // inventory resource). Without resource it SUCCEEDS and returns a token with iss=studio but aud=inventory
    // /mcp, which studio /mcp then rejects with 401.
    expect(attempts).toEqual({
      "resource=studio": { status: 400, error: "invalid_target" },
      "no resource": { status: 200, error: undefined, studioMcp: 401 },
    });
  });
  // -------------------------------------------------------------------------------------------
  // T10b (U18, S9): what the refreshed old token can still do, and whether the Settings revoke ends it.
  const refreshOnStudio = async (clientId: string, refreshToken: string) => {
    const res = await after.handler(
      postForm(`${STUDIO}/api/auth/oauth2/token`, { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId }),
    );
    const body = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
    return { status: res.status, body };
  };
  const userinfoOnStudio = async (token: string) => {
    const res = await after.handler(new Request(`${STUDIO}/api/auth/oauth2/userinfo`, { headers: { authorization: `Bearer ${token}` } }));
    const text = await res.text();
    let keys: string[] = [];
    try {
      keys = Object.keys(JSON.parse(text) as object).sort();
    } catch {
      /* not JSON */
    }
    return { status: res.status, keys };
  };
  const userIdOf = async (email: string) => (await createDb(env.DB).select().from(schema.user).where(eq(schema.user.email, email)))[0]!.id;
  /** Settings → Disconnect through the real Settings action (app/routes/settings.tsx), signed in as the
   *  token's user; the consent id comes from that user's own consent row. */
  async function revokeLikeSettings(creds: { email: string; password: string }, clientId: string) {
    const userId = await userIdOf(creds.email);
    const db = createDb(env.DB);
    const mine = await db
      .select({ id: schema.oauthConsent.id })
      .from(schema.oauthConsent)
      .where(and(eq(schema.oauthConsent.userId, userId), eq(schema.oauthConsent.clientId, clientId)));
    log("T10b consents for the old client", mine.length);
    expect(mine).toHaveLength(1);
    const res = await postSettings(userId, { intent: "revoke", id: mine[0]!.id }, STUDIO);
    log("T10b Settings revoke", res);
    expect(res).toEqual({ status: 200, data: { ok: true } });
    const left = await db
      .select({ id: schema.oauthConsent.id })
      .from(schema.oauthConsent)
      .where(and(eq(schema.oauthConsent.userId, userId), eq(schema.oauthConsent.clientId, clientId)));
    expect(left).toEqual([]);
  }

  it("T10b: after the switch, a refresh with no resource → 200, and studio userinfo answers 200 with name and email", async () => {
    const { clientId, refreshToken } = await issueTokenOnInventory();
    const r = await refreshOnStudio(clientId, refreshToken!);
    expect(r.status).toBe(200);
    const ui = await userinfoOnStudio(r.body.access_token!);
    log("T10b userinfo with the refreshed old token", ui);
    // Observed: the auditor's S9 guess holds. The token's aud includes inventory /mcp (U6). Userinfo does check
    // the audience, but only that each value other than its own userinfo URL is a known oauth_resource row
    // (isAudienceClaimAllowed in @better-auth/oauth-provider). The inventory /mcp row stays in the shared D1,
    // so the check passes and the old grant keeps reading the user's name and email after the switch.
    expect(ui).toEqual({ status: 200, keys: ["email", "email_verified", "name", "sub"] });
  });

  it("T10b/U18 FIXED: the Settings revoke ends the refresh token (400 invalid_grant); a pre-revoke access token keeps userinfo for its ≤ 3600 s life", async () => {
    // Before the fix (pinned here as REFUTED until plan oauth-revoke-tokens): Settings called the library's
    // delete-consent, which deletes only the consent row, and handleRefreshTokenGrant never reads consents,
    // so the current refresh token kept refreshing (200). The Settings action now deletes the user's token
    // rows for the client together with the consent (app/server/inventory/connected-apps.ts).
    const { clientId, creds, refreshToken } = await issueTokenOnInventory();
    const first = await refreshOnStudio(clientId, refreshToken!);
    expect(first.status).toBe(200);
    expect(first.body.refresh_token).toBeTruthy();
    expect(first.body.refresh_token).not.toBe(refreshToken); // rotated
    await revokeLikeSettings(creds, clientId);

    // The current (rotated) refresh token after the revoke.
    const current = await refreshOnStudio(clientId, first.body.refresh_token!);
    log("T10b current refresh token after revoke", current.status, current.body.error);
    expect(current.status).toBe(400);
    expect(current.body.error).toBe("invalid_grant");
    expect(current.body.access_token).toBeUndefined();

    // The ≤ 3600 s window (plan R2, accepted): userinfo checks only the JWT, so the access token minted
    // before the revoke still reads userinfo until it expires. /mcp refuses it (connected-apps C4).
    log("T10b pre-revoke access token expires_in", first.body.expires_in);
    expect(first.body.expires_in).toBe(3600);
    expect((await userinfoOnStudio(first.body.access_token!)).status).toBe(200);
  });

  it("T10b (recorded): the pre-rotation refresh token, reused within the MCP plugin's 30 s reuse interval, no longer replays after the revoke (400 invalid_grant)", async () => {
    // @better-auth/mcp defaults refreshTokenReuseInterval to 30 s. Within it, a rotated token returns the
    // stored rotation response instead of invalid_grant. Before the fix this replay still answered 200 after
    // the revoke; the revoke now deletes the token rows the replay reads.
    const { clientId, creds, refreshToken } = await issueTokenOnInventory();
    const first = await refreshOnStudio(clientId, refreshToken!);
    await revokeLikeSettings(creds, clientId);
    const replay = await refreshOnStudio(clientId, refreshToken!);
    log("T10b old token replay", replay.status, replay.body.error, "same tokens:", replay.body.access_token === first.body.access_token);
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe("invalid_grant");
    expect(replay.body.refresh_token).toBeUndefined();
  });

  it("U20 (observed): WITH the app's token hook, a no-resource refresh of an inventory-era grant → 200 (iss studio, aud [inventory /mcp, studio userinfo]); studio /mcp 401, studio userinfo 200; resource=studio → 400 invalid_target", async () => {
    // Plan studio-domain-switch rev 4, §3.17 / §7.1 U20 / step 4.13. Unlike U6 and T10b above (bare library),
    // both configs here carry the app's token hook: `makeAuth` from oauth-fixtures.ts = buildAuthOptions +
    // grantHooks(inventory(db, userId).connectedApps), as app/server/auth.ts builds it. Studio /mcp is the
    // app's handler shape: requireMcpAuth + afterTokenCheck (the real consent check) with resource studio /mcp.
    const inv = { auth: makeAppAuth(INVENTORY), base: INVENTORY };
    // No trustedOrigins: Deploy B ships an empty AUTH_EXTRA_ORIGINS (§3.6).
    const studio = { auth: makeAppAuth(STUDIO), base: STUDIO };
    const g = await issueToken(inv);
    expect(g.refreshToken, "offline_access should give a refresh token").toBeTruthy();
    expect(jwtClaims(g.accessToken).iss).toBe(`${INVENTORY}/api/auth`);

    // With resource = studio /mcp: refused before the hook matters (the grant is bound to inventory /mcp).
    const withResource = await refreshVia(studio, g.clientId, g.refreshToken!, `${STUDIO}${MCP_PATH}`);
    log("U20 refresh resource=studio", withResource.status, withResource.body.error);
    expect(withResource.status).toBe(400);
    expect(withResource.body.error).toBe("invalid_target");
    expect(withResource.body.access_token).toBeUndefined();

    // With no resource: the hook sees a JWT whose sub/azp have a live consent, so the answer goes out.
    const noResource = await refreshVia(studio, g.clientId, g.refreshToken!);
    log("U20 refresh no resource", noResource.status, noResource.body.error);
    expect(noResource.status).toBe(200);
    const c = jwtClaims(noResource.body.access_token!);
    log("U20 new token claims", { iss: c.iss, aud: c.aud });
    expect(c.iss).toBe(`${STUDIO}/api/auth`);
    // Observed: aud is [inventory /mcp, studio userinfo] (openid scope adds the issuer's userinfo endpoint).
    // It names no studio /mcp, which is why studio /mcp refuses it below.
    expect(c.aud).toEqual([`${INVENTORY}${MCP_PATH}`, `${STUDIO}/api/auth/oauth2/userinfo`]);
    expect(noResource.body.refresh_token).toBeTruthy();

    // Studio /mcp refuses it (audience), before the consent check runs.
    const mcpAuth = { resource: `${STUDIO}${MCP_PATH}` };
    const mcp = await requireMcpAuth(
      studio.auth as AnyAuth,
      afterTokenCheck(mcpAuth, STUDIO),
      mcpAuth,
    )(callMcp(STUDIO, noResource.body.access_token!));
    log("U20 studio /mcp", mcp.status, mcp.headers.get("www-authenticate"));
    expect(mcp.status).toBe(401);

    // Studio userinfo: 200 with name and email, as T10b without the hook. Its audience check
    // (isAudienceClaimAllowed) only requires each aud value other than studio userinfo to be a known
    // oauth_resource row, and the inventory /mcp row stays in the shared D1.
    const ui = await studio.auth.handler(
      new Request(`${STUDIO}/api/auth/oauth2/userinfo`, { headers: { authorization: `Bearer ${noResource.body.access_token}` } }),
    );
    const uiKeys = Object.keys((await ui.json()) as object).sort();
    log("U20 studio userinfo", ui.status, uiKeys);
    expect({ status: ui.status, keys: uiKeys }).toEqual({ status: 200, keys: ["email", "email_verified", "name", "sub"] });

    // Control that the hook is live on this studio config: with the consent row gone, the same (rotated)
    // refresh token is refused by the hook (400 invalid_grant "access revoked"). The bare library would
    // answer 200 here (T10b candidate-fix probe: it never reads consents).
    await deleteConsentRow(g.userId, g.clientId);
    const noConsent = await refreshVia(studio, g.clientId, noResource.body.refresh_token!);
    log("U20 control: refresh with consent gone", noConsent.status, noConsent.body.error, noConsent.body.error_description);
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.error).toBe("invalid_grant");
    expect(noConsent.body.error_description).toBe("access revoked");
    expect(noConsent.body.access_token).toBeUndefined();
  });

  it("T10b candidate fix (probe of the library, not the shipped fix): marking the user's refresh tokens for the client revoked ends the refresh (400 invalid_grant)", async () => {
    // Not what the app does: the shipped fix deletes the rows (plan oauth-revoke-tokens §3.3). This probes
    // the library: the old Disconnect (the consent row deleted in D1; delete-consent now answers 404),
    // then oauth_refresh_token.revoked set for (userId, clientId) directly in D1.
    const { clientId, creds, refreshToken } = await issueTokenOnInventory();
    const first = await refreshOnStudio(clientId, refreshToken!);
    const ownerId = await userIdOf(creds.email);
    await deleteConsentRow(ownerId, clientId);
    const db = createDb(env.DB);
    await db
      .update(schema.oauthRefreshToken)
      .set({ revoked: new Date() })
      .where(
        and(
          eq(schema.oauthRefreshToken.userId, ownerId),
          eq(schema.oauthRefreshToken.clientId, clientId),
          isNull(schema.oauthRefreshToken.revoked),
        ),
      );
    const after = await refreshOnStudio(clientId, first.body.refresh_token!);
    log("T10b candidate fix refresh", after.status, after.body.error);
    expect(after.status).toBe(400);
    expect(after.body.error).toBe("invalid_grant");
    // Near miss: another user's grant for another client is untouched by that update.
    const other = await issueTokenOnInventory();
    expect((await refreshOnStudio(other.clientId, other.refreshToken!)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("U14 (T2/T3 inputs): workerd's URL parser on the paths a redirect would copy", () => {
  /** The §3.2 join rule: canonical origin + pathname + search, as strings. */
  const join = (raw: string) => {
    const u = new URL(raw);
    return { pathname: u.pathname, search: u.search, hostname: u.hostname, location: STUDIO + u.pathname + u.search };
  };

  it("U14: percent-encoding in pathname and search is kept, not decoded", () => {
    const r = join(`${INVENTORY}/items/a%20b%2Fc?x=1&y=%20z&q=%2F%2Fevil`);
    log("U14 encoded", r);
    expect(r.pathname).toBe("/items/a%20b%2Fc");
    expect(r.search).toBe("?x=1&y=%20z&q=%2F%2Fevil");
    expect(r.location).toBe(`${STUDIO}/items/a%20b%2Fc?x=1&y=%20z&q=%2F%2Fevil`);
    // The same holds when the URL comes from a Request.
    expect(new URL(new Request(`${INVENTORY}/items/a%20b?y=%20z`).url).search).toBe("?y=%20z");
  });

  it("U14: characters the parser does encode or keep (space, unicode, + in query)", () => {
    const r = join(`${INVENTORY}/a b/ż?q=a b+c`);
    log("U14 raw chars", r);
    expect(r.pathname).toBe("/a%20b/%C5%BC");
    expect(r.search).toBe("?q=a%20b+c");
  });

  it.each([
    ["//evil.example/x", "//evil.example/x"],
    ["/\\evil.example", "//evil.example"],
    ["/%2F%2Fevil.example", "/%2F%2Fevil.example"],
    ["/@evil.example", "/@evil.example"],
    ["/..//evil.example", "//evil.example"],
    ["/./%2e%2e/x", "/x"],
  ])("T3 input %s: pathname is %s and the string-joined Location stays on the canonical host", (path, expected) => {
    const r = join(`${INVENTORY}${path}`);
    log("T3", JSON.stringify(path), "→", r.pathname, "→", r.location);
    expect(r.pathname).toBe(expected);
    expect(new URL(r.location).hostname).toBe("studio.example.test");
    // Near miss: the rejected new URL(path, base) form would leave the canonical host for "//" paths.
    if (expected.startsWith("//")) expect(new URL(r.pathname, STUDIO).hostname).not.toBe("studio.example.test");
  });

  it("T2/T3 hosts: upper case is lower-cased, a trailing dot is kept, suffix hosts stay distinct", () => {
    const hosts = {
      upper: new URL("https://INVENTORY.Example.TEST/x").hostname,
      trailingDot: new URL("https://inventory.example.test./x").hostname,
      suffix: new URL("https://inventory.example.test.evil.test/x").hostname,
      prefix: new URL("https://xinventory.example.test/x").hostname,
    };
    log("T2/T3 hosts", hosts);
    expect(hosts.upper).toBe("inventory.example.test");
    expect(hosts.trailingDot).toBe("inventory.example.test.");
    expect(hosts.suffix).not.toBe("inventory.example.test");
    expect(hosts.prefix).not.toBe("inventory.example.test");
  });
});
