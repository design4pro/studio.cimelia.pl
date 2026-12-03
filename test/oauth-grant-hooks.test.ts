/**
 * Unit cases for the OAuth revoke fix (plan docs/plans/oauth-revoke-tokens.md §6.2): C23
 * (`checkTokenAnswer`, the token endpoint's decision) and the C17 `readGrantClaims` cases, plus the
 * /mcp 401 for a token whose verified claims lack `sub` (C17, AC9).
 *
 * The library never verifies a token without `sub`, so that case calls `afterTokenCheck` (what handleMcp
 * runs once `requireMcpAuth` has verified the token) with the claims directly. readGrantClaims and the
 * 401 helper are the app's real code.
 */
import { describe, expect, it } from "vitest";
import { MCP_PATH } from "~/server/auth-options";
import { afterTokenCheck, readGrantClaims } from "~/server/mcp/handler";
import { checkTokenAnswer, type GrantChecks } from "~/server/oauth-grant-hooks";
import { b64url, callMcp } from "./oauth-fixtures";

const CANONICAL = "http://localhost:5173";

/** An unsigned JWT-shaped token with the given payload (the hook does not verify the signature). */
function fakeJwt(payload: Record<string, unknown>) {
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  return `${enc({ alg: "EdDSA", typ: "at+jwt" })}.${enc(payload)}.c2ln`;
}

/** A fake connectedApps that records calls and answers `granted`. */
function fakeChecks(granted: boolean) {
  const calls: Array<{ userId: string; clientId: string }> = [];
  const checks: GrantChecks = (userId) => ({
    confirmGrant: async (clientId) => {
      calls.push({ userId, clientId });
      return granted;
    },
    sweep: async () => {},
  });
  return { calls, checks };
}

async function outcome(p: Promise<unknown>) {
  try {
    await p;
    return { passed: true as const };
  } catch (e) {
    const err = e as { statusCode?: number; body?: { error?: string; error_description?: string } };
    return { passed: false as const, status: err.statusCode, error: err.body?.error, description: err.body?.error_description };
  }
}

describe("C23 checkTokenAnswer (plan §3.8)", () => {
  it("C23: an unknown grant type with a JWT → confirmGrant is called with (sub, azp) from the token; true passes", async () => {
    const { calls, checks } = fakeChecks(true);
    const res = await outcome(checkTokenAnswer("urn:example:unknown", fakeJwt({ sub: "user-1", azp: "client-1" }), checks));
    expect(res).toEqual({ passed: true });
    expect(calls).toEqual([{ userId: "user-1", clientId: "client-1" }]);
  });

  it("C23: authorization_code and refresh_token with no consent → 400 invalid_grant 'access revoked'", async () => {
    for (const grantType of ["authorization_code", "refresh_token"]) {
      const { calls, checks } = fakeChecks(false);
      const res = await outcome(checkTokenAnswer(grantType, fakeJwt({ sub: "user-1", azp: "client-1" }), checks));
      expect(res).toEqual({ passed: false, status: 400, error: "invalid_grant", description: "access revoked" });
      expect(calls).toHaveLength(1);
    }
  });

  it("C23: client_credentials with sub ≠ azp → refused, confirmGrant not called", async () => {
    const { calls, checks } = fakeChecks(true);
    const res = await outcome(checkTokenAnswer("client_credentials", fakeJwt({ sub: "user-1", azp: "client-1" }), checks));
    expect(res).toMatchObject({ passed: false, status: 400, error: "invalid_grant" });
    expect(calls).toEqual([]);
  });

  it("C23: client_credentials with sub = azp → passes, confirmGrant not called", async () => {
    const { calls, checks } = fakeChecks(false);
    const res = await outcome(checkTokenAnswer("client_credentials", fakeJwt({ sub: "client-1", azp: "client-1" }), checks));
    expect(res).toEqual({ passed: true });
    expect(calls).toEqual([]);
  });

  it("C23: an opaque access token → refused with 400 invalid_target, confirmGrant not called", async () => {
    const { calls, checks } = fakeChecks(true);
    for (const token of ["opaqueTokenWithoutDots", "a.b.c", "a.b"]) {
      const res = await outcome(checkTokenAnswer("authorization_code", token, checks));
      expect(res).toEqual({ passed: false, status: 400, error: "invalid_target", description: "resource parameter required" });
    }
    expect(calls).toEqual([]);
  });

  it("C23: no access_token (an error answer) → left alone, confirmGrant not called", async () => {
    const { calls, checks } = fakeChecks(false);
    expect(await outcome(checkTokenAnswer("refresh_token", undefined, checks))).toEqual({ passed: true });
    expect(calls).toEqual([]);
  });

  it("C23 (near miss): a JWT with sub or azp missing or empty → refused, confirmGrant not called", async () => {
    const { calls, checks } = fakeChecks(true);
    for (const payload of [{ azp: "c" }, { sub: "u" }, { sub: "", azp: "c" }, { sub: "u", azp: "" }, { sub: 1, azp: "c" }]) {
      const res = await outcome(checkTokenAnswer("refresh_token", fakeJwt(payload), checks));
      expect(res, JSON.stringify(payload)).toMatchObject({ passed: false, status: 400, error: "invalid_grant" });
    }
    expect(calls).toEqual([]);
  });
});

describe("C17 readGrantClaims (plan §3.5)", () => {
  const good = { sub: "user-1", azp: "client-1", iat: 1_700_000_000 };

  it("C17: valid sub, azp and iat → returned as they are", () => {
    expect(readGrantClaims({ ...good, aud: ["x"] })).toEqual(good);
  });

  it.each([
    ["iat missing", { sub: "u", azp: "c" }],
    ["iat a string", { ...good, iat: "1700000000" }],
    ["iat NaN", { ...good, iat: Number.NaN }],
    ["iat Infinity", { ...good, iat: Number.POSITIVE_INFINITY }],
    ["sub missing", { azp: "c", iat: 1 }],
    ["sub empty", { ...good, sub: "" }],
    ["azp missing", { sub: "u", iat: 1 }],
    ["azp empty", { ...good, azp: "" }],
  ])("C17: %s → null", (_label, claims) => {
    expect(readGrantClaims(claims as Record<string, unknown>)).toBeNull();
  });
});

describe("C17/AC9 handleMcp with verified claims that lack sub", () => {
  it("C17: → 401 in the AC2 shape (JSON-RPC body, WWW-Authenticate with the description), no more plain text", async () => {
    const check = afterTokenCheck({ resource: `${CANONICAL}${MCP_PATH}` }, CANONICAL);
    const res = await check(callMcp(CANONICAL, "verified-elsewhere"), { azp: "client-1", iat: Math.floor(Date.now() / 1000) });
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toBe("application/json");
    const www = res.headers.get("www-authenticate") ?? "";
    expect(www.startsWith("Bearer ")).toBe(true);
    expect(www).toContain('error="invalid_token"');
    expect(www).toContain('error_description="token is missing required claims"');
    expect(www).toContain(`resource_metadata="${CANONICAL}/.well-known/oauth-protected-resource${MCP_PATH}"`);
    expect(await res.json()).toEqual({ jsonrpc: "2.0", error: { code: -32000, message: "token is missing required claims" }, id: null });
  });
});
