/**
 * Runtime probes for the OAuth revoke fix (plan docs/plans/oauth-revoke-tokens.md rev 2, §6.1 P1–P11,
 * claims R1–R18 in §7.1). Each test records what Better Auth 1.7.29 does here today and pins it.
 * No app code is involved beyond the shipped auth options: these run before the fix is written.
 *
 * WHAT WAS CONFIGURED: every auth instance is the app's real options
 *   betterAuth(buildAuthOptions({ database: D1 (drizzle), baseURL: BASE, secret: env.BETTER_AUTH_SECRET }))
 * (jwt + mcp + cimd plugins, resource `${BASE}/mcp`), built by test/oauth-fixtures.ts `makeAuth`.
 * P9–P11 build a SEPARATE instance in this file with `hooks` or an extra `disabledPaths` entry layered on
 * top; app/server/auth-options.ts is not changed. All instances share one D1 (users, clients, JWKS) and
 * the secret, so a token issued by one verifies on another with the same baseURL.
 * `.example.test` stands in for the real host.
 *
 * LOCAL ONLY: requests are built in JS and handed to `auth.handler` / `requireMcpAuth` directly. Every
 * POST sets Content-Length explicitly (workerd adds none to a JS-built body). Nothing here shows network
 * framing or browser behaviour.
 */
import { env } from "cloudflare:workers";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { describe, expect, it } from "vitest";
import { MCP_PATH } from "~/server/auth-options";
import {
  acceptConsent,
  authorize,
  authorizeWithConsent,
  callMcp,
  consentRows,
  countRows,
  deleteConsentRow,
  deleteTokenRows,
  dpopProof,
  exchangeCode,
  isJwt,
  issueToken,
  jwtClaims,
  makeAuth,
  mcpGuard,
  type OAuthHost,
  postForm,
  postJson,
  refresh,
  registerClient,
  signUpUser,
} from "./oauth-fixtures";

const BASE = "https://revoke.example.test";
const RESOURCE = `${BASE}${MCP_PATH}`;
const log = (...a: unknown[]) => console.log("[revoke-probes]", ...a);

// The library alone (no app hooks): these probes pin Better Auth's own behaviour for future upgrades.
const auth = makeAuth(BASE, { hooks: false });
const H: OAuthHost = { auth, base: BASE };
const guard = mcpGuard(auth, BASE);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------
describe("P1 (R1): /mcp verifies the JWT only", () => {
  it("P1/R1: after the consent row is deleted in D1 (the old Disconnect), the pre-revoke access token still passes requireMcpAuth (200)", async () => {
    const g = await issueToken(H);
    expect((await guard(callMcp(BASE, g.accessToken))).status).toBe(200); // control
    await deleteConsentRow(g.userId, g.clientId);
    expect(await countRows("oauth_consent", g.userId, g.clientId)).toBe(0);
    const res = await guard(callMcp(BASE, g.accessToken));
    const body = (await res.json()) as { reached?: boolean; sub?: string };
    log("P1 /mcp after consent delete", res.status, body);
    expect(res.status).toBe(200);
    expect(body).toEqual({ reached: true, sub: g.userId });
    // Also with every token row deleted: /mcp never reads D1 for the token.
    await deleteTokenRows(g.userId, g.clientId);
    expect((await guard(callMcp(BASE, g.accessToken))).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("P2 (R3, R16): JWT vs opaque access tokens and their rows", () => {
  it("P2/R3+R16: a grant WITH resource (authorize and token) → JWT with sub, azp, iat; 0 oauth_access_token rows; 1 refresh row", async () => {
    const g = await issueToken(H);
    expect(isJwt(g.accessToken)).toBe(true);
    const c = jwtClaims(g.accessToken);
    log("P2 with resource: claims keys", Object.keys(c).sort(), "aud", c.aud);
    expect(c.sub).toBe(g.userId);
    expect(c.azp).toBe(g.clientId);
    expect(typeof c.iat).toBe("number");
    // Recorded: aud is an array, the MCP resource plus the userinfo endpoint; the token also has sid and client_id.
    expect(c.aud).toEqual([RESOURCE, `${BASE}/api/auth/oauth2/userinfo`]);
    expect(typeof c.sid).toBe("string");
    expect(c.client_id).toBe(g.clientId);
    expect(await countRows("oauth_access_token", g.userId, g.clientId)).toBe(0);
    expect(await countRows("oauth_refresh_token", g.userId, g.clientId)).toBe(1);
  });

  it("P2/R3+R16: a grant WITHOUT resource (neither authorize nor token) → recorded: opaque token, 1 oauth_access_token row", async () => {
    const g = await issueToken(H, { resource: null });
    const jwt = isJwt(g.accessToken);
    const rows = await countRows("oauth_access_token", g.userId, g.clientId);
    log("P2 no resource: jwt?", jwt, "access rows", rows, "token length", g.accessToken.length);
    expect({ jwt, rows }).toEqual({ jwt: false, rows: 1 });
    // The opaque token is refused by /mcp (no audience; not a JWT).
    expect((await guard(callMcp(BASE, g.accessToken))).status).toBe(401);
  });

  it("P2/R16 (recorded): resource on authorize only, none on the token request → JWT whose aud includes the resource", async () => {
    const g = await issueToken(H, { tokenResource: null });
    const jwt = isJwt(g.accessToken);
    log("P2 resource on authorize only: jwt?", jwt, jwt ? jwtClaims(g.accessToken).aud : "-");
    expect(jwt).toBe(true);
    expect(jwtClaims(g.accessToken).aud).toEqual([RESOURCE, `${BASE}/api/auth/oauth2/userinfo`]);
    expect(await countRows("oauth_access_token", g.userId, g.clientId)).toBe(0);
  });

  it("P2 (recorded): the refresh of a no-resource grant also gives an opaque token with a row", async () => {
    const g = await issueToken(H, { resource: null });
    const r = await refresh(H, g.clientId, g.refreshToken!);
    log("P2 refresh of no-resource grant", r.status, r.body.access_token ? (isJwt(r.body.access_token) ? "jwt" : "opaque") : r.body.error);
    expect(r.status).toBe(200);
    expect(isJwt(r.body.access_token!)).toBe(false);
    expect(await countRows("oauth_access_token", g.userId, g.clientId)).toBe(2);
  });
});

// ---------------------------------------------------------------------------------------------
describe("P3 (R4): deleted refresh rows", () => {
  it("P3/R4: after deleting the (user, client) token rows, the current refresh token AND the pre-rotation one used within 30 s both get 400 invalid_grant", async () => {
    const g = await issueToken(H);
    const first = await refresh(H, g.clientId, g.refreshToken!);
    expect(first.status).toBe(200);
    await deleteTokenRows(g.userId, g.clientId);
    const current = await refresh(H, g.clientId, first.body.refresh_token!);
    const old = await refresh(H, g.clientId, g.refreshToken!);
    log("P3 current", current.status, current.body, "| old (within 30 s)", old.status, old.body);
    expect(current.status).toBe(400);
    expect(current.body.error).toBe("invalid_grant");
    expect(current.body.error_description).toBe("session not found");
    expect(old.status).toBe(400);
    expect(old.body.error).toBe("invalid_grant");
    expect(old.body.error_description).toBe("session not found");
  });
});

// ---------------------------------------------------------------------------------------------
describe("P4 (R5): rows marked revoked instead of deleted", () => {
  const markRevoked = (userId: string, clientId: string) =>
    env.DB.prepare("UPDATE oauth_refresh_token SET revoked = ? WHERE user_id = ? AND client_id = ? AND revoked IS NULL")
      .bind(Date.now(), userId, clientId)
      .run();

  it("P4/R5 run 1: old (pre-rotation) token used FIRST within 30 s → replays the stored rotation (200); then the current revoked token → 400", async () => {
    const g = await issueToken(H);
    const first = await refresh(H, g.clientId, g.refreshToken!);
    expect(first.status).toBe(200);
    await markRevoked(g.userId, g.clientId);
    const old = await refresh(H, g.clientId, g.refreshToken!);
    log("P4 run1 old first", old.status, "same refresh token as rotation:", old.body.refresh_token === first.body.refresh_token);
    expect(old.status).toBe(200);
    expect(old.body.refresh_token).toBe(first.body.refresh_token);
    expect(old.body.access_token).toBe(first.body.access_token);
    const current = await refresh(H, g.clientId, first.body.refresh_token!);
    const rowsAfter = await countRows("oauth_refresh_token", g.userId, g.clientId);
    log("P4 run1 then current", current.status, current.body, "refresh rows left", rowsAfter);
    expect(current.status).toBe(400);
    expect(current.body.error).toBe("invalid_grant");
    expect(rowsAfter).toBe(0); // invalidateRefreshFamily deleted the family
  });

  it("P4/R5 run 2: current revoked token used FIRST → 400 and invalidateRefreshFamily deletes the family; then the old token → 400 (no replay)", async () => {
    const g = await issueToken(H);
    const first = await refresh(H, g.clientId, g.refreshToken!);
    await markRevoked(g.userId, g.clientId);
    const current = await refresh(H, g.clientId, first.body.refresh_token!);
    const rowsAfter = await countRows("oauth_refresh_token", g.userId, g.clientId);
    const old = await refresh(H, g.clientId, g.refreshToken!);
    log("P4 run2 current first", current.status, current.body, "rows left", rowsAfter, "| old", old.status, old.body);
    expect(current.status).toBe(400);
    expect(current.body).toMatchObject({ error: "invalid_grant", error_description: "invalid refresh token" });
    expect(rowsAfter).toBe(0);
    expect(old.status).toBe(400);
    expect(old.body).toMatchObject({ error: "invalid_grant", error_description: "session not found" });
  });
});

// ---------------------------------------------------------------------------------------------
describe("P5 (R6, R7): claims and the consent row", () => {
  it("P5/R6+R7: azp = registered client_id, sub = user id; the consent row has that user_id and client_id (exactly one)", async () => {
    const g = await issueToken(H);
    const c = jwtClaims(g.accessToken);
    const rows = await consentRows(g.userId, g.clientId);
    log("P5 claims", { sub: c.sub === g.userId, azp: c.azp === g.clientId }, "consent rows", rows.length);
    expect(c.azp).toBe(g.clientId);
    expect(c.sub).toBe(g.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: g.userId, client_id: g.clientId });
    // The refreshed token carries the same pair.
    const r = await refresh(H, g.clientId, g.refreshToken!);
    expect(jwtClaims(r.body.access_token!)).toMatchObject({ sub: g.userId, azp: g.clientId });
  });
});

// ---------------------------------------------------------------------------------------------
describe("P6 (R7): consent again after the rows are deleted", () => {
  it("P6/R7: consent, delete all three tables' rows, consent again → a NEW consent row; the new token refreshes (200)", async () => {
    const g = await issueToken(H);
    const before = await consentRows(g.userId, g.clientId);
    await deleteTokenRows(g.userId, g.clientId);
    await deleteConsentRow(g.userId, g.clientId);
    const again = await issueToken(H, { clientId: g.clientId, user: g }); // expects the consent page again
    const after = await consentRows(g.userId, g.clientId);
    log("P6 consent ids differ:", before[0]!.id !== after[0]?.id, "rows", after.length);
    expect(after).toHaveLength(1);
    expect(after[0]!.id).not.toBe(before[0]!.id);
    expect((await refresh(H, g.clientId, again.refreshToken!)).status).toBe(200);
    // The old refresh token stays dead (its row is gone).
    expect((await refresh(H, g.clientId, g.refreshToken!)).status).toBe(400);
  });
});

// ---------------------------------------------------------------------------------------------
describe("P7 (R10, R17): the 401 challenge on /mcp", () => {
  const stripDescription = (h: string) => h.replace(/,?\s*error_description="(?:[^"\\]|\\.)*"/, "");

  /** What the plan's helper does: createResourceServerChallenge + toChallengeResponse's shape. */
  function ourUnauthorized(request: Request, description: string, withMessage = false) {
    const challenge = createResourceServerChallenge(
      new APIError("UNAUTHORIZED", {
        ...(withMessage ? { message: description } : {}),
        error: "invalid_token",
        error_description: description,
      }),
      RESOURCE,
      { request },
    );
    if (!challenge) return null;
    const headers = new Headers(challenge.headers);
    headers.set("Content-Type", "application/json");
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: challenge.message }, id: null }), {
      status: challenge.statusCode,
      headers,
    });
  }

  async function snapshot(res: Response) {
    return {
      status: res.status,
      www: res.headers.get("www-authenticate") ?? "",
      contentType: res.headers.get("content-type") ?? "",
      expose: res.headers.get("access-control-expose-headers") ?? "",
      body: (await res.json()) as { jsonrpc?: string; error?: { code?: number; message?: string }; id?: unknown },
    };
  }

  it("P7/R10+R17 Bearer: library 401 for a bad token recorded; ours (APIError from better-auth/api) is accepted and matches once error_description is removed", async () => {
    const req = callMcp(BASE, "not-a-token");
    const lib = await snapshot(await guard(req));
    log("P7 library Bearer 401", lib);
    expect(lib.status).toBe(401);
    expect(lib.contentType).toBe("application/json");
    expect(lib.body).toMatchObject({ jsonrpc: "2.0", error: { code: -32000 }, id: null });

    const oursRes = ourUnauthorized(callMcp(BASE, "not-a-token"), "access revoked");
    expect(oursRes, "createResourceServerChallenge returned a challenge").not.toBeNull();
    const ours = await snapshot(oursRes!);
    log("P7 ours Bearer", ours);
    expect(ours.status).toBe(lib.status);
    expect(ours.contentType).toBe("application/json");
    expect(stripDescription(ours.www)).toBe(stripDescription(lib.www));
    expect(ours.www).toContain('error_description="access revoked"');
    expect(ours.www.startsWith("Bearer ")).toBe(true);
    expect(ours.expose).toBe(lib.expose);
    // REFUTED detail: with the plan's exact call (no `message`), the JSON-RPC message is EMPTY: the challenge
    // copies error.message (resource-challenge l. 1221 challengeBody(error.message, …)), and an APIError built
    // from { error, error_description } has message "". The library's own body carries a message.
    expect(ours.body).toEqual({ jsonrpc: "2.0", error: { code: -32000, message: "" }, id: null });
    expect(lib.body.error?.message).toBe("no token payload");
    // Adding `message` to the APIError body fixes it and leaves the header unchanged.
    const fixed = await snapshot(ourUnauthorized(callMcp(BASE, "not-a-token"), "access revoked", true)!);
    log("P7 ours Bearer with message", fixed);
    expect(fixed.body).toEqual({ jsonrpc: "2.0", error: { code: -32000, message: "access revoked" }, id: null });
    expect(fixed.www).toBe(ours.www);
  });

  it("P7/R10+R17 DPoP: library 401 recorded (no proof, and a valid proof for a bad token); ours picks the DPoP scheme from the request", async () => {
    const noProof = await snapshot(await guard(callMcp(BASE, "not-a-token", "DPoP")));
    const proof = await dpopProof("POST", RESOURCE, "not-a-token");
    const withProof = await snapshot(await guard(callMcp(BASE, "not-a-token", "DPoP", { dpop: proof })));
    log("P7 library DPoP no proof", noProof);
    log("P7 library DPoP valid proof, bad token", withProof);
    expect(noProof.status).toBe(401);
    expect(withProof.status).toBe(401);
    expect(noProof.www.startsWith("DPoP ")).toBe(true);
    expect(withProof.www.startsWith("DPoP ")).toBe(true);

    const ours = await snapshot(ourUnauthorized(callMcp(BASE, "not-a-token", "DPoP", { dpop: proof }), "access revoked")!);
    log("P7 ours DPoP", ours);
    expect(ours.status).toBe(401);
    expect(ours.www.startsWith("DPoP ")).toBe(true);
    expect(ours.www).toContain('error_description="access revoked"');
    // The comparison AC2 makes, against the library's answer for a valid proof + bad token.
    expect(stripDescription(ours.www)).toBe(stripDescription(withProof.www));
  });
});

// ---------------------------------------------------------------------------------------------
describe("P8 (R11): re-consent keeps created_at", () => {
  it("P8/R11: re-consent with more scopes while a consent exists → the same row; created_at unchanged and a whole second; updated_at later", async () => {
    const clientId = await registerClient(H);
    const user = await signUpUser(H);
    await authorizeWithConsent(H, clientId, user.cookie, { scope: "openid offline_access" });
    const before = await consentRows(user.userId, clientId);
    expect(before).toHaveLength(1);
    await sleep(1100); // timestamps are whole seconds; make the update visible
    // More scopes → the consent page again (the existing consent does not cover them).
    const a = await authorize(H, clientId, user.cookie, { scope: "openid profile email offline_access" });
    log("P8 re-authorize with more scopes", a.res.status, a.location.includes("/oauth/consent") ? "consent page" : a.location.slice(0, 60));
    expect(a.location).toContain("/oauth/consent");
    expect((await acceptConsent(H, user.cookie, a.location)).status).toBe(200);
    const after = await consentRows(user.userId, clientId);
    log("P8 rows", {
      before: before.map((r) => [r.created_at, r.updated_at, r.scopes]),
      after: after.map((r) => [r.created_at, r.updated_at, r.scopes]),
    });
    expect(after).toHaveLength(1);
    expect(after[0]!.id).toBe(before[0]!.id);
    expect(after[0]!.created_at).toBe(before[0]!.created_at);
    expect(after[0]!.created_at % 1000).toBe(0);
    expect(after[0]!.updated_at).toBeGreaterThan(before[0]!.updated_at);
    expect(after[0]!.scopes).not.toBe(before[0]!.scopes);
  });

  it("P8 (recorded): the same scopes again while a consent exists → no consent page, a code straight away; the row is untouched", async () => {
    const clientId = await registerClient(H);
    const user = await signUpUser(H);
    await authorizeWithConsent(H, clientId, user.cookie);
    const before = await consentRows(user.userId, clientId);
    const a = await authorize(H, clientId, user.cookie);
    log("P8 same scopes again", a.res.status, a.location.startsWith("http://127.0.0.1") ? "redirect with code" : a.location.slice(0, 60));
    expect(a.res.status).toBe(302);
    expect(new URL(a.location).searchParams.get("code")).toBeTruthy();
    expect(await consentRows(user.userId, clientId)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------------------------
describe("P9 (R12, R18): an after-hook on /oauth2/token", () => {
  type Mode = "observe" | "replace" | "throw";
  const seen: Array<{
    path?: string;
    grantType?: unknown;
    returnedType: string;
    isResponse: boolean;
    keys: string[];
    sub?: string;
    azp?: string;
  }> = [];
  let mode: Mode = "observe";
  const hookAuth = makeAuth(BASE, {
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/oauth2/token") return;
        const returned = ctx.context.returned as unknown;
        const isResponse = returned instanceof Response;
        const obj = !isResponse && returned && typeof returned === "object" ? (returned as Record<string, unknown>) : {};
        const at = typeof obj.access_token === "string" ? obj.access_token : undefined;
        const claims = at && isJwt(at) ? jwtClaims(at) : {};
        seen.push({
          path: ctx.path,
          grantType: (ctx.body as Record<string, unknown> | undefined)?.grant_type,
          returnedType: returned === null ? "null" : typeof returned,
          isResponse,
          keys: Object.keys(obj).sort(),
          sub: claims.sub,
          azp: claims.azp,
        });
        if (mode === "replace") throw new APIError("BAD_REQUEST", { error: "invalid_grant", error_description: "access revoked" });
        if (mode === "throw") throw new Error("probe: D1 failed");
      }),
    },
  });
  const HH: OAuthHost = { auth: hookAuth, base: BASE };

  it("P9/R12: the hook runs for code exchange and refresh; ctx.context.returned is the token object; grant_type and (sub, azp) are readable", async () => {
    mode = "observe";
    seen.length = 0;
    const g = await issueToken(HH);
    const r = await refresh(HH, g.clientId, g.refreshToken!);
    expect(r.status).toBe(200);
    log("P9 seen", seen);
    expect(seen).toHaveLength(2);
    expect(seen.map((s) => s.grantType)).toEqual(["authorization_code", "refresh_token"]);
    for (const s of seen) {
      expect(s.isResponse).toBe(false);
      expect(s.returnedType).toBe("object");
      expect(s.keys).toEqual(expect.arrayContaining(["access_token", "expires_in", "refresh_token", "token_type"]));
      expect(s.sub).toBe(g.userId);
      expect(s.azp).toBe(g.clientId);
    }
  });

  it("P9 (recorded): the hook also runs for the 30 s replay of a rotated refresh token", async () => {
    mode = "observe";
    const g = await issueToken(HH);
    await refresh(HH, g.clientId, g.refreshToken!);
    seen.length = 0;
    const replay = await refresh(HH, g.clientId, g.refreshToken!);
    log("P9 replay", replay.status, seen);
    expect(replay.status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ grantType: "refresh_token", isResponse: false, sub: g.userId, azp: g.clientId });
  });

  it("P9/R12: throwing APIError(BAD_REQUEST, invalid_grant) in the hook replaces the answer: 400 with that body and no tokens (code exchange and refresh)", async () => {
    mode = "observe";
    const g = await issueToken(HH);
    mode = "replace";
    const r = await refresh(HH, g.clientId, g.refreshToken!);
    log("P9 replace on refresh", r.status, r.body);
    expect(r.status).toBe(400);
    expect(r.body.access_token).toBeUndefined();
    expect(r.body.refresh_token).toBeUndefined();
    expect(r.body).toMatchObject({ error: "invalid_grant", error_description: "access revoked" });

    mode = "observe";
    const user = await signUpUser(HH);
    const { code, verifier } = await authorizeWithConsent(HH, g.clientId, user.cookie);
    mode = "replace";
    const x = await exchangeCode(HH, { clientId: g.clientId, code, verifier });
    log("P9 replace on code exchange", x.status, x.body, "cache-control", x.headers.get("cache-control"));
    expect(x.status).toBe(400);
    expect(x.body.access_token).toBeUndefined();
    expect(x.body).toMatchObject({ error: "invalid_grant", error_description: "access revoked" });
    // Recorded: the hook does not undo the library's writes; the rows it made are still there.
    log("P9 rows after replaced exchange", await countRows("oauth_refresh_token", user.userId, g.clientId));
    expect(await countRows("oauth_refresh_token", user.userId, g.clientId)).toBe(1);
    mode = "observe";
  });

  it("P9/R18: a plain Error thrown in the hook → recorded status, and no tokens in the answer", async () => {
    mode = "observe";
    const g = await issueToken(HH);
    mode = "throw";
    let status: number | string;
    let text = "";
    try {
      const res = await hookAuth.handler(
        postForm(`${BASE}/api/auth/oauth2/token`, { grant_type: "refresh_token", refresh_token: g.refreshToken!, client_id: g.clientId }),
      );
      status = res.status;
      text = await res.text();
    } catch (e) {
      status = `threw: ${(e as Error).message}`;
    }
    mode = "observe";
    log("P9 plain Error", status, text.slice(0, 200));
    expect(status).toBe(500);
    expect(text).not.toContain("access_token");
    expect(text).not.toContain('refresh_token":');
  });
});

// ---------------------------------------------------------------------------------------------
describe("P10 (R13): an after-hook on /oauth2/consent", () => {
  type Mode = "observe" | "throw" | "throw-api";
  let mode: Mode = "observe";
  const seen: Array<{ sessionUserId?: string; ctxSessionUserId?: string; consentRowsAtHook: number; returnedKeys: string[] }> = [];
  const hookAuth = makeAuth(BASE, {
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/oauth2/consent") return;
        const session = await getSessionFromCtx(ctx);
        const ctxSession = (ctx.context as { session?: { user?: { id?: string } } }).session;
        const oauthQuery = new URLSearchParams(String((ctx.body as { oauth_query?: string }).oauth_query ?? ""));
        const clientId = oauthQuery.get("client_id") ?? "";
        const userId = session?.user.id ?? "";
        const returned = ctx.context.returned as unknown;
        seen.push({
          sessionUserId: session?.user.id,
          ctxSessionUserId: ctxSession?.user?.id,
          consentRowsAtHook: await countRows("oauth_consent", userId, clientId),
          returnedKeys: returned && typeof returned === "object" && !(returned instanceof Response) ? Object.keys(returned).sort() : [],
        });
        if (mode === "throw") throw new Error("probe: D1 failed");
        if (mode === "throw-api") throw new APIError("INTERNAL_SERVER_ERROR", { message: "probe" });
      }),
    },
  });
  const HH: OAuthHost = { auth: hookAuth, base: BASE };

  it("P10/R13: the hook runs after the consent row is written and reads the session user id", async () => {
    mode = "observe";
    seen.length = 0;
    const g = await issueToken(HH);
    log("P10 seen", seen);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ sessionUserId: g.userId, ctxSessionUserId: g.userId, consentRowsAtHook: 1 });
    expect(seen[0]!.returnedKeys).toEqual(expect.arrayContaining(["url"]));
  });

  it("P10/R13: a throw in the hook stops the answer with the code (plain Error and APIError recorded); the consent row was still written", async () => {
    const results: Record<string, { status: number | string; hasCode: boolean; consentRows: number }> = {};
    for (const m of ["throw", "throw-api"] as const) {
      mode = "observe";
      const clientId = await registerClient(HH);
      const user = await signUpUser(HH);
      const a = await authorize(HH, clientId, user.cookie);
      mode = m;
      let status: number | string;
      let text = "";
      try {
        const res = await acceptConsent(HH, user.cookie, a.location);
        status = res.status;
        text = await res.text();
      } catch (e) {
        status = `threw: ${(e as Error).message}`;
      }
      mode = "observe";
      results[m] = { status, hasCode: /[?&]code=/.test(text), consentRows: await countRows("oauth_consent", user.userId, clientId) };
    }
    log("P10 throw results", results);
    expect(results).toEqual({
      throw: { status: 500, hasCode: false, consentRows: 1 },
      "throw-api": { status: 500, hasCode: false, consentRows: 1 },
    });
  });
});

// ---------------------------------------------------------------------------------------------
describe("P11 (R14): /oauth2/delete-consent in disabledPaths", () => {
  const offAuth = makeAuth(BASE, { hooks: false, extraDisabledPaths: ["/oauth2/delete-consent"] });
  const OFF: OAuthHost = { auth: offAuth, base: BASE };

  it("P11/R14: POST /oauth2/delete-consent → recorded status (404); the consent row stays; /oauth2/get-consents still 200", async () => {
    const g = await issueToken(OFF);
    const headers = { accept: "application/json", origin: BASE, cookie: g.cookie };
    const list = await offAuth.handler(new Request(`${BASE}/api/auth/oauth2/get-consents`, { headers }));
    const consents = (await list.json()) as Array<{ id: string; clientId?: string }>;
    expect(list.status).toBe(200);
    const mine = consents.find((c) => c.clientId === g.clientId)!;
    expect(mine).toBeTruthy();
    const del = await offAuth.handler(postJson(`${BASE}/api/auth/oauth2/delete-consent`, { id: mine.id }, headers));
    const delText = await del.text();
    log("P11 delete-consent disabled", del.status, delText.slice(0, 120));
    expect(del.status).toBe(404);
    expect(await countRows("oauth_consent", g.userId, g.clientId)).toBe(1);
    // Flipped by the fix (plan oauth-revoke-tokens §3.9): the app's own options now turn the path off too.
    // Before the fix this control answered 200 and deleted the row.
    const on = await auth.handler(postJson(`${BASE}/api/auth/oauth2/delete-consent`, { id: mine.id }, headers));
    log("P11 control on the app's options", on.status);
    expect(on.status).toBe(404);
    expect(await countRows("oauth_consent", g.userId, g.clientId)).toBe(1);
  });
});
