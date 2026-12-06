/**
 * Revoking a connected app really cuts it off (plan docs/plans/oauth-revoke-tokens.md §6.2, C1–C28
 * except C23 and the readGrantClaims cases, which are in test/oauth-grant-hooks.test.ts).
 *
 * Tokens come from a real flow (register → sign up → authorize with PKCE → consent → token) on the app's
 * own auth instance, `getAuth()`, so the grant hooks are the ones app/server/auth.ts wires in. Its base is
 * the canonical test origin from vitest.config.ts (http://localhost:5173), the origin `handleMcp` names as
 * the resource. "The old code" (no hooks) is `makeAuth(CANONICAL, { hooks: false })` on the same D1.
 * The Disconnect goes through the real Settings `action` with a signed-in context. "The old Disconnect"
 * deletes the consent row in D1 directly (plan §3.9: the library endpoint is now turned off).
 *
 * The D1 failure (C21) and the throwing tool (C24) are real D1 errors: the test renames a table for the
 * one request and renames it back in `finally`. (vi.mock does not reach modules that the app imports with
 * relative paths, so a service-level mock would not be seen by the handler.)
 *
 * LOCAL ONLY: requests are built in JS and handed to the handlers or the Worker entry directly; every POST
 * sets Content-Length. Nothing here shows network framing or browser behaviour (smoke rows S1–S6 do).
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { loader as settingsLoader } from "~/routes/settings";
import { getAuth } from "~/server/auth";
import { MCP_PATH } from "~/server/auth-options";
import { createDb } from "~/server/db/client";
import { oauthRefreshToken } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { connectedAppService } from "~/server/inventory/connected-apps";
import { unauthorized } from "~/server/mcp/handler";
import { grantHooks } from "~/server/oauth-grant-hooks";
import { and, eq } from "drizzle-orm";
import checkSql from "../scripts/oauth-revoke-cleanup/check.sql?raw";
import sweepSql from "../scripts/oauth-revoke-cleanup/sweep.sql?raw";
import {
  acceptConsent,
  authorize,
  authorizeWithConsent,
  callMcp,
  consentRows,
  countRows,
  deleteConsentRow,
  dpopProof,
  exchangeCode,
  isJwt,
  issueToken,
  jwtClaims,
  makeAuth,
  type OAuthHost,
  postJson,
  postSettings,
  refresh,
  registerClient,
  sessionFor,
  signUpUser,
  type TestUser,
} from "./oauth-fixtures";

// The Worker entry imports the React Router build lazily; only /mcp is called here, so a stub is enough.
vi.mock("virtual:react-router/server-build", () => ({}));

const { default: worker } = await import("../workers/app");

const CANONICAL = "http://localhost:5173";
const RESOURCE = `${CANONICAL}${MCP_PATH}`;
const H: OAuthHost = { auth: getAuth(), base: CANONICAL };
const OLD: OAuthHost = { auth: makeAuth(CANONICAL, { hooks: false }), base: CANONICAL };
const db = createDb(env.DB);
const log = (...a: unknown[]) => console.log("[connected-apps]", ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs `fn` while `table` is renamed away, so every query on it fails with a real D1 error. */
async function withTableMissing<T>(table: string, fn: () => Promise<T>): Promise<T> {
  await env.DB.exec(`ALTER TABLE ${table} RENAME TO ${table}_hidden_by_test`);
  try {
    return await fn();
  } finally {
    await env.DB.exec(`ALTER TABLE ${table}_hidden_by_test RENAME TO ${table}`);
  }
}

// --- helpers --------------------------------------------------------------------------------

async function callWorker(request: Request) {
  const ctx = createExecutionContext();
  const res = await worker.fetch!(request as never, env as never, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

const MCP_ACCEPT = { accept: "application/json, text/event-stream" };

/** tools/list on /mcp through the Worker entry (CORS included). */
const mcp = (token: string) => callWorker(callMcp(CANONICAL, token, "Bearer", MCP_ACCEPT));

async function consentId(userId: string, clientId: string) {
  const rows = await consentRows(userId, clientId);
  expect(rows, "consent rows").toHaveLength(1);
  return rows[0]!.id;
}

/** Disconnect in Settings, as the signed-in user. */
async function disconnect(userId: string, clientId: string) {
  const res = await postSettings(userId, { intent: "revoke", id: await consentId(userId, clientId) });
  expect(res).toEqual({ status: 200, data: { ok: true } });
}

async function rowCounts(userId: string, clientId: string) {
  return {
    consent: await countRows("oauth_consent", userId, clientId),
    refresh: await countRows("oauth_refresh_token", userId, clientId),
    access: await countRows("oauth_access_token", userId, clientId),
  };
}

/** Moves every token row of the pair `ms` into the past (a grant left from before a later consent). */
async function ageTokenRows(userId: string, clientId: string, ms: number) {
  for (const table of ["oauth_refresh_token", "oauth_access_token"]) {
    await env.DB.prepare(`UPDATE ${table} SET created_at = created_at - ? WHERE user_id = ? AND client_id = ?`)
      .bind(ms, userId, clientId)
      .run();
  }
}

/** The statements of a cleanup SQL file, comments dropped, in order. */
function statements(file: string) {
  return file
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function runCheck() {
  const [skip, refreshLeft, accessLeft, pairs, opaque] = await Promise.all(
    statements(checkSql).map((sql) =>
      env.DB.prepare(sql)
        .all<Record<string, unknown>>()
        .then((r) => r.results),
    ),
  );
  return {
    skipConsent: Number(skip![0]!.n),
    leftoverRefresh: Number(refreshLeft![0]!.n),
    leftoverAccess: Number(accessLeft![0]!.n),
    pairs: pairs as Array<{ user_id: string; client_id: string }>,
    opaque: opaque as Array<{ client_id: string; n: number }>,
  };
}

async function runSweepSql() {
  for (const sql of statements(sweepSql)) await env.DB.prepare(sql).run();
}

const userinfo = (token: string) =>
  H.auth.handler(new Request(`${CANONICAL}/api/auth/oauth2/userinfo`, { headers: { authorization: `Bearer ${token}` } }));

const stripDescription = (h: string) => h.replace(/,?\s*error_description="(?:[^"\\]|\\.)*"/, "");

async function snapshot(res: Response) {
  return {
    status: res.status,
    www: res.headers.get("www-authenticate") ?? "",
    contentType: res.headers.get("content-type") ?? "",
    expose: res.headers.get("access-control-expose-headers") ?? "",
    body: (await res.json()) as unknown,
  };
}

// ---------------------------------------------------------------------------------------------
describe("Disconnect ends refresh tokens (AC1)", () => {
  it("C1: Disconnect → the current refresh token gets 400 invalid_grant", async () => {
    const g = await issueToken(H);
    await disconnect(g.userId, g.clientId);
    const r = await refresh(H, g.clientId, g.refreshToken!);
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("invalid_grant");
    expect(r.body.access_token).toBeUndefined();
  });

  it("C2: Disconnect within 30 s of a rotation → the pre-rotation token, used first, gets 400 (no replay); then the current one too", async () => {
    const g = await issueToken(H);
    const first = await refresh(H, g.clientId, g.refreshToken!);
    expect(first.status).toBe(200);
    await disconnect(g.userId, g.clientId);
    const old = await refresh(H, g.clientId, g.refreshToken!);
    expect(old.status).toBe(400);
    expect(old.body.error).toBe("invalid_grant");
    expect(old.body.access_token).toBeUndefined();
    const current = await refresh(H, g.clientId, first.body.refresh_token!);
    expect(current.status).toBe(400);
    expect(current.body.error).toBe("invalid_grant");
  });
});

// ---------------------------------------------------------------------------------------------
describe("Disconnect ends access tokens on /mcp (AC2, AC3, AC4)", () => {
  it("C3+C26 Bearer: the pre-revoke token gets 401 on /mcp, matching the library's 401 except error_description; the helper gets the same mcpAuth as requireMcpAuth", async () => {
    const g = await issueToken(H);
    expect((await mcp(g.accessToken)).status, "control before the Disconnect").toBe(200);
    await disconnect(g.userId, g.clientId);
    const ours = await snapshot(await mcp(g.accessToken));
    const lib = await snapshot(await mcp("not-a-token"));
    log("C3 ours", ours, "library", lib);
    expect(ours.status).toBe(401);
    expect(ours.status).toBe(lib.status);
    expect(ours.contentType).toBe("application/json");
    expect(ours.contentType).toBe(lib.contentType);
    expect(ours.expose).toBe(lib.expose);
    expect(ours.expose).toContain("WWW-Authenticate");
    expect(ours.www).toContain('error_description="access revoked"');
    // C26: same scheme, error and resource_metadata as the library's challenge for the same resource.
    expect(stripDescription(ours.www)).toBe(stripDescription(lib.www));
    expect(ours.www).toContain(`resource_metadata="${CANONICAL}/.well-known/oauth-protected-resource${MCP_PATH}"`);
    expect(ours.body).toEqual({ jsonrpc: "2.0", error: { code: -32000, message: "access revoked" }, id: null });
  });

  it("C3 DPoP: with a valid proof, our 401 picks the DPoP scheme and matches the library's 401 except error_description", async () => {
    const proof = await dpopProof("POST", RESOURCE, "not-a-token");
    const lib = await snapshot(await callWorker(callMcp(CANONICAL, "not-a-token", "DPoP", { ...MCP_ACCEPT, dpop: proof })));
    // The helper as handleMcp calls it after a consent check fails, on a DPoP request with a valid proof
    // (as probe P7 does): the library only reaches our check for a token that verifies.
    const ours = await snapshot(
      unauthorized(callMcp(CANONICAL, "not-a-token", "DPoP", { dpop: proof }), { resource: RESOURCE }, "access revoked"),
    );
    log("C3 DPoP ours", ours, "library", lib);
    expect(lib.status).toBe(401);
    expect(ours.status).toBe(lib.status);
    expect(ours.contentType).toBe(lib.contentType);
    expect(ours.www.startsWith("DPoP ")).toBe(true);
    expect(ours.www).toContain('error_description="access revoked"');
    expect(stripDescription(ours.www)).toBe(stripDescription(lib.www));
    expect(ours.body).toEqual({ jsonrpc: "2.0", error: { code: -32000, message: "access revoked" }, id: null });
  });

  it("C4: Disconnect → the pre-revoke JWT still gets 200 on /oauth2/userinfo (accepted window ≤ 3600 s, plan §3.5)", async () => {
    const g = await issueToken(H);
    await disconnect(g.userId, g.clientId);
    const res = await userinfo(g.accessToken);
    expect(res.status).toBe(200);
    expect(g.tokenBody.expires_in).toBe(3600);
  });

  it("C5: Disconnect → no consent, refresh or access token row for (user, client)", async () => {
    const g = await issueToken(H);
    await refresh(H, g.clientId, g.refreshToken!);
    expect((await rowCounts(g.userId, g.clientId)).refresh).toBeGreaterThan(0);
    await disconnect(g.userId, g.clientId);
    expect(await rowCounts(g.userId, g.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
  });
});

// ---------------------------------------------------------------------------------------------
describe("Other grants are untouched (AC5, AC6, AC7)", () => {
  it("C6: users A and B grant client X; A disconnects → B's rows remain, B refresh 200, B /mcp 200", async () => {
    const a = await issueToken(H);
    const b = await issueToken(H, { clientId: a.clientId });
    const before = await rowCounts(b.userId, a.clientId);
    await disconnect(a.userId, a.clientId);
    expect(await rowCounts(a.userId, a.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
    expect(await rowCounts(b.userId, a.clientId)).toEqual(before);
    expect((await refresh(H, a.clientId, b.refreshToken!)).status).toBe(200);
    expect((await mcp(b.accessToken)).status).toBe(200);
  });

  it("C7: user A grants clients X and Y; A disconnects X → Y's rows remain, Y refresh 200, Y /mcp 200", async () => {
    const x = await issueToken(H);
    const y = await issueToken(H, { user: x });
    const before = await rowCounts(x.userId, y.clientId);
    await disconnect(x.userId, x.clientId);
    expect(await rowCounts(x.userId, y.clientId)).toEqual(before);
    expect((await refresh(H, y.clientId, y.refreshToken!)).status).toBe(200);
    expect((await mcp(y.accessToken)).status).toBe(200);
  });

  it("C8: Disconnect, then connect the same client again → new token /mcp 200, refresh 200, Settings lists the app", async () => {
    const g = await issueToken(H);
    await disconnect(g.userId, g.clientId);
    const again = await issueToken(H, { clientId: g.clientId, user: g });
    expect((await mcp(again.accessToken)).status).toBe(200);
    expect((await refresh(H, g.clientId, again.refreshToken!)).status).toBe(200);
    const data = await settingsLoader({
      request: new Request(`${CANONICAL}/settings`, { headers: { cookie: g.cookie } }),
      params: {},
      context: sessionFor(g.userId),
    } as never);
    expect(data.apps.map((app) => app.id)).toEqual([await consentId(g.userId, g.clientId)]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("Settings action input (AC8)", () => {
  it("C9: A posts B's consent id → 404 not_found; neither user's rows change (also with a userId field naming B)", async () => {
    const a = await issueToken(H);
    const b = await issueToken(H, { clientId: a.clientId });
    const bConsent = await consentId(b.userId, a.clientId);
    const beforeA = await rowCounts(a.userId, a.clientId);
    const beforeB = await rowCounts(b.userId, a.clientId);
    expect(await postSettings(a.userId, { intent: "revoke", id: bConsent })).toEqual({ status: 404, data: { error: "not_found" } });
    expect(await postSettings(a.userId, { intent: "revoke", id: bConsent, userId: b.userId })).toEqual({
      status: 404,
      data: { error: "not_found" },
    });
    expect(await rowCounts(a.userId, a.clientId)).toEqual(beforeA);
    expect(await rowCounts(b.userId, a.clientId)).toEqual(beforeB);
    expect((await refresh(H, a.clientId, b.refreshToken!)).status).toBe(200);
  });

  it("C10: id missing or empty or over 200 characters → 400 invalid; an extra clientId naming another client is ignored", async () => {
    const x = await issueToken(H);
    const y = await issueToken(H, { user: x });
    for (const fields of [{ intent: "revoke" }, { intent: "revoke", id: "" }, { intent: "revoke", id: "x".repeat(201) }]) {
      expect(await postSettings(x.userId, fields), JSON.stringify(fields).slice(0, 60)).toEqual({
        status: 400,
        data: { error: "invalid" },
      });
    }
    const beforeY = await rowCounts(x.userId, y.clientId);
    const res = await postSettings(x.userId, { intent: "revoke", id: await consentId(x.userId, x.clientId), clientId: y.clientId });
    expect(res).toEqual({ status: 200, data: { ok: true } });
    expect(await rowCounts(x.userId, x.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
    expect(await rowCounts(x.userId, y.clientId)).toEqual(beforeY);
  });

  it("C15: intent missing, empty or 'delete' → 400 invalid; no row changes", async () => {
    const g = await issueToken(H);
    const id = await consentId(g.userId, g.clientId);
    const before = await rowCounts(g.userId, g.clientId);
    for (const fields of [{ id }, { intent: "", id }, { intent: "delete", id }]) {
      expect(await postSettings(g.userId, fields), JSON.stringify(fields)).toEqual({ status: 400, data: { error: "invalid" } });
    }
    expect(await rowCounts(g.userId, g.clientId)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/mcp consent check (AC9)", () => {
  it("C11: a valid token after only the consent row was deleted (tokens left in D1, the old Disconnect) → 401 access revoked", async () => {
    const g = await issueToken(H);
    await deleteConsentRow(g.userId, g.clientId);
    const res = await mcp(g.accessToken);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain('error_description="access revoked"');
  });

  it("C14: isGranted is false for another user's consent on the same client; the 5 s slack is exact (near misses)", async () => {
    const a = await issueToken(H);
    const stranger = await signUpUser(H);
    const now = Math.floor(Date.now() / 1000);
    expect(await connectedAppService(db, a.userId).isGranted(a.clientId, now)).toBe(true);
    expect(await connectedAppService(db, stranger.userId).isGranted(a.clientId, now)).toBe(false);
    const createdS = (await consentRows(a.userId, a.clientId))[0]!.created_at / 1000;
    expect(await connectedAppService(db, a.userId).isGranted(a.clientId, createdS - 5)).toBe(true);
    expect(await connectedAppService(db, a.userId).isGranted(a.clientId, createdS - 6)).toBe(false);
  });

  it("C17: Disconnect, connect the same client again, then the pre-Disconnect JWT on /mcp → 401; the new token → 200", async () => {
    const g = await issueToken(H);
    await sleep(6100); // the new consent must be more than 5 s newer than the old token's iat
    await disconnect(g.userId, g.clientId);
    const again = await issueToken(H, { clientId: g.clientId, user: g });
    const old = await mcp(g.accessToken);
    expect(old.status).toBe(401);
    expect(old.headers.get("www-authenticate")).toContain('error_description="access revoked"');
    expect((await mcp(again.accessToken)).status).toBe(200);
  }, 30_000);
});

// ---------------------------------------------------------------------------------------------
describe("Concurrency and atomicity (AC4, AC11)", () => {
  it("C12: two Disconnects at once → no rejection other than InventoryError not_found; no rows remain", async () => {
    const g = await issueToken(H);
    const id = await consentId(g.userId, g.clientId);
    const results = await Promise.allSettled([connectedAppService(db, g.userId).revoke(id), connectedAppService(db, g.userId).revoke(id)]);
    log(
      "C12 results",
      results.map((r) => (r.status === "fulfilled" ? "ok" : `${(r.reason as InventoryError).code}`)),
    );
    for (const r of results) {
      if (r.status === "rejected") {
        expect(r.reason).toBeInstanceOf(InventoryError);
        expect((r.reason as InventoryError).code).toBe("not_found");
      }
    }
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect(await rowCounts(g.userId, g.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
    // Through the action too: the second one is a 404, never a 500.
    const h = await issueToken(H);
    const hid = await consentId(h.userId, h.clientId);
    const both = await Promise.all([
      postSettings(h.userId, { intent: "revoke", id: hid }),
      postSettings(h.userId, { intent: "revoke", id: hid }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(expect.arrayContaining([200]));
    for (const r of both) expect([200, 404]).toContain(r.status);
    expect(await rowCounts(h.userId, h.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
  });

  it("C13 (R22): when the consent delete fails inside the batch, the token deletes before it are rolled back", async () => {
    const g = await issueToken(H);
    await refresh(H, g.clientId, g.refreshToken!);
    const before = await rowCounts(g.userId, g.clientId);
    expect(before.refresh).toBeGreaterThan(0);
    expect(g.userId).toMatch(/^[A-Za-z0-9_-]+$/); // pasted into the trigger below
    const trigger = `c13_${crypto.randomUUID().replace(/-/g, "")}`;
    await env.DB.prepare(
      `CREATE TRIGGER ${trigger} BEFORE DELETE ON oauth_consent WHEN OLD.user_id = '${g.userId}' BEGIN SELECT RAISE(ABORT, 'c13 forced failure'); END`,
    ).run();
    try {
      const id = await consentId(g.userId, g.clientId);
      await expect(connectedAppService(db, g.userId).revoke(id)).rejects.toThrow(/c13 forced failure/);
      expect(await rowCounts(g.userId, g.clientId)).toEqual(before);
    } finally {
      await env.DB.prepare(`DROP TRIGGER ${trigger}`).run();
    }
    await disconnect(g.userId, g.clientId);
    expect(await rowCounts(g.userId, g.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
  });
});

// ---------------------------------------------------------------------------------------------
describe("Token endpoint check and consent sweep (AC16, AC17)", () => {
  it("C16: a code issued before the Disconnect and exchanged after it → 400 invalid_grant, no-store, no tokens; no token rows after", async () => {
    const clientId = await registerClient(H);
    const user = await signUpUser(H);
    const { code, verifier } = await authorizeWithConsent(H, clientId, user.cookie);
    await disconnect(user.userId, clientId);
    const x = await exchangeCode(H, { clientId, code, verifier });
    log("C16", x.status, x.body, x.headers.get("cache-control"));
    expect(x.status).toBe(400);
    expect(x.body).toMatchObject({ error: "invalid_grant", error_description: "access revoked" });
    expect(x.body.access_token).toBeUndefined();
    expect(x.body.refresh_token).toBeUndefined();
    expect(x.headers.get("cache-control")).toBe("no-store");
    expect(await rowCounts(user.userId, clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
  });

  /** Disconnect, then put back a copy of the pair's refresh row created `ageMs` ago (a refresh in flight, R9). */
  async function leftoverAfterDisconnect(g: TestUser & { clientId: string }, ageMs: number) {
    const rows = await db
      .select()
      .from(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, g.userId), eq(oauthRefreshToken.clientId, g.clientId)));
    expect(rows).toHaveLength(1);
    await disconnect(g.userId, g.clientId);
    await db.insert(oauthRefreshToken).values({ ...rows[0]!, createdAt: new Date(Date.now() - ageMs) });
    expect(await countRows("oauth_refresh_token", g.userId, g.clientId)).toBe(1);
  }

  it("C18: a leftover refresh row 6 s older than the new consent → 400 after the user connects the same client again; the new grant refreshes (200)", async () => {
    const g = await issueToken(H);
    await leftoverAfterDisconnect(g, 6000);
    const again = await issueToken(H, { clientId: g.clientId, user: g });
    const left = await refresh(H, g.clientId, g.refreshToken!);
    expect(left.status).toBe(400);
    expect(left.body.error).toBe("invalid_grant");
    expect((await refresh(H, g.clientId, again.refreshToken!)).status).toBe(200);
  });

  it("C18b (near miss): a leftover only 2 s older than the new consent is inside the 5 s slack → it survives and refreshes (200)", async () => {
    const g = await issueToken(H);
    await leftoverAfterDisconnect(g, 2000);
    await issueToken(H, { clientId: g.clientId, user: g });
    const left = await refresh(H, g.clientId, g.refreshToken!);
    log("C18b leftover refresh", left.status, left.body.error);
    expect(left.status).toBe(200);
  });

  it("C18 (no reconnect): a leftover refresh row with no consent → 400 and the pair's rows are deleted", async () => {
    const g = await issueToken(H);
    await leftoverAfterDisconnect(g, 0);
    const left = await refresh(H, g.clientId, g.refreshToken!);
    expect(left.status).toBe(400);
    expect(left.body).toMatchObject({ error: "invalid_grant", error_description: "access revoked" });
    expect(await rowCounts(g.userId, g.clientId)).toEqual({ consent: 0, refresh: 0, access: 0 });
  });

  it("C25: the consent hook with a D1 that throws → 500 and no code; the next token request still sweeps the leftover", async () => {
    let failSweep = false;
    const flaky: OAuthHost = {
      base: CANONICAL,
      auth: makeAuth(CANONICAL, {
        hooks: grantHooks((userId) => {
          const apps = inventory(createDb(env.DB), userId).connectedApps;
          return {
            confirmGrant: apps.confirmGrant,
            sweep: async () => {
              if (failSweep) throw new Error("D1 unavailable (test)");
              return apps.sweep();
            },
          };
        }),
      }),
    };
    // A leftover from the old code: consent deleted, tokens left, 10 s older than the next consent.
    const g = await issueToken(OLD);
    await deleteConsentRow(g.userId, g.clientId);
    await ageTokenRows(g.userId, g.clientId, 10_000);

    const a = await authorize(flaky, g.clientId, g.cookie);
    expect(a.location).toContain("/oauth/consent");
    failSweep = true;
    const consent = await acceptConsent(flaky, g.cookie, a.location);
    const text = await consent.text();
    failSweep = false;
    expect(consent.status).toBe(500);
    expect(text).not.toMatch(/[?&]code=/);
    expect(await countRows("oauth_consent", g.userId, g.clientId)).toBe(1); // the library's write stays
    expect(await countRows("oauth_refresh_token", g.userId, g.clientId)).toBe(1); // the leftover survived the failed sweep

    // The next token request: the consent exists, so authorize gives a code straight away.
    const b = await authorize(flaky, g.clientId, g.cookie);
    const code = new URL(b.location).searchParams.get("code");
    expect(code).toBeTruthy();
    const x = await exchangeCode(flaky, { clientId: g.clientId, code: code!, verifier: b.verifier });
    expect(x.status).toBe(200);
    expect((await refresh(flaky, g.clientId, g.refreshToken!)).status).toBe(400);
    expect((await refresh(flaky, g.clientId, x.body.refresh_token!)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("Grants with no resource (AC21)", () => {
  it("C27: no resource on authorize or token → 400 invalid_target and no tokens", async () => {
    const clientId = await registerClient(H);
    const user = await signUpUser(H);
    const { code, verifier } = await authorizeWithConsent(H, clientId, user.cookie, { resource: null });
    const x = await exchangeCode(H, { clientId, code, verifier, resource: null });
    expect(x.status).toBe(400);
    expect(x.body).toMatchObject({ error: "invalid_target", error_description: "resource parameter required" });
    expect(x.body.access_token).toBeUndefined();
    expect(x.body.refresh_token).toBeUndefined();
  });

  it("C27: the refresh of a no-resource grant issued by the old code → 400 invalid_target and no tokens", async () => {
    const g = await issueToken(OLD, { resource: null });
    expect(isJwt(g.accessToken)).toBe(false);
    const r = await refresh(H, g.clientId, g.refreshToken!);
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ error: "invalid_target" });
    expect(r.body.access_token).toBeUndefined();
  });

  it("C28 (near miss): resource on the authorize request only → 200 with a JWT", async () => {
    const g = await issueToken(H, { tokenResource: null });
    expect(isJwt(g.accessToken)).toBe(true);
    expect(jwtClaims(g.accessToken).aud).toContain(RESOURCE);
    expect((await refresh(H, g.clientId, g.refreshToken!)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("Library endpoints turned off (AC19)", () => {
  it("C20: POST /oauth2/delete-consent and /oauth2/update-consent with a valid session → 404; the consent row and its scopes are unchanged; get-consents still 200", async () => {
    const g = await issueToken(H);
    const before = await consentRows(g.userId, g.clientId);
    const headers = { accept: "application/json", origin: CANONICAL, cookie: g.cookie };
    const del = await H.auth.handler(postJson(`${CANONICAL}/api/auth/oauth2/delete-consent`, { id: before[0]!.id }, headers));
    const upd = await H.auth.handler(
      postJson(`${CANONICAL}/api/auth/oauth2/update-consent`, { id: before[0]!.id, update: { scopes: ["openid"] } }, headers),
    );
    expect(del.status).toBe(404);
    expect(upd.status).toBe(404);
    expect(await consentRows(g.userId, g.clientId)).toEqual(before);
    const list = await H.auth.handler(new Request(`${CANONICAL}/api/auth/oauth2/get-consents`, { headers }));
    expect(list.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("Failures on /mcp (AC18)", () => {
  it("C21: a D1 error in the consent check → 503 temporarily_unavailable with the CORS headers (Worker entry), never 200", async () => {
    const g = await issueToken(H);
    const { res, body } = await withTableMissing("oauth_consent", async () => {
      const res = await mcp(g.accessToken);
      return { res, body: await res.json() };
    });
    expect(res.status).toBe(503);
    expect(body).toEqual({ error: "temporarily_unavailable" });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
  });

  it("C24: a tool that throws → the answer is not 503 (recorded status)", async () => {
    const g = await issueToken(H);
    // The body is read while the table is still missing: the tool may run while the answer streams.
    const { res, text } = await withTableMissing("category", async () => {
      const res = await callWorker(
        postJson(
          RESOURCE,
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_categories", arguments: {} } },
          { authorization: `Bearer ${g.accessToken}`, ...MCP_ACCEPT },
        ),
      );
      return { res, text: await res.text() };
    });
    log("C24 tool throws", res.status, text.slice(0, 300));
    expect(res.status).not.toBe(503);
    expect(res.status).toBe(200);
    // The SDK turns the thrown error into a tool result with isError: true.
    expect(text).toContain('"isError":true');
    expect(text).toContain("Failed query");
  });
});

// ---------------------------------------------------------------------------------------------
// C19 (client credentials, AC20) is covered in test/oauth-revoke-coverage.test.ts: the describes
// "C19 (AC20, R23): client credentials" (three tests) and "C19 boundary: unauthenticated registration" (one test).

// ---------------------------------------------------------------------------------------------
describe("Production cleanup SQL (AC14, plan §3.10)", () => {
  it("C22: plain leftover from the old code → sweep.sql deletes it; the leftover refresh gets 400; the new grant refreshes (200)", async () => {
    const g = await issueToken(OLD);
    await deleteConsentRow(g.userId, g.clientId);
    await ageTokenRows(g.userId, g.clientId, 10_000);
    const again = await issueToken(OLD, { clientId: g.clientId, user: g });
    const check = await runCheck();
    expect(check.skipConsent).toBe(0);
    expect(check.leftoverRefresh).toBeGreaterThan(0);
    await runSweepSql();
    expect((await refresh(OLD, g.clientId, g.refreshToken!)).status).toBe(400);
    expect((await refresh(OLD, g.clientId, again.refreshToken!)).status).toBe(200);
  });

  it("C22b: reconnected pair (the leftover refreshed after the reconnect with the old code) → check.sql lists it; ending the pair and sweep.sql leave 0, 0 and an empty list", async () => {
    const g = await issueToken(OLD);
    await deleteConsentRow(g.userId, g.clientId);
    await ageTokenRows(g.userId, g.clientId, 10_000);
    await issueToken(OLD, { clientId: g.clientId, user: g });
    const rotated = await refresh(OLD, g.clientId, g.refreshToken!);
    expect(rotated.status).toBe(200); // the old code lets the leftover family live on
    const before = await runCheck();
    log("C22b check before", { ...before, pairs: before.pairs.length });
    expect(before.pairs).toContainEqual({ user_id: g.userId, client_id: g.clientId });

    // End the pair the way revoke() does: its tokens and its consents.
    await connectedAppService(db, g.userId).revoke(await consentId(g.userId, g.clientId));
    expect((await refresh(OLD, g.clientId, rotated.body.refresh_token!)).status).toBe(400);
    await runSweepSql();
    const after = await runCheck();
    log("C22b check after", after);
    expect({ skip: after.skipConsent, refresh: after.leftoverRefresh, access: after.leftoverAccess, pairs: after.pairs }).toEqual({
      skip: 0,
      refresh: 0,
      access: 0,
      pairs: [],
    });
  });
});
