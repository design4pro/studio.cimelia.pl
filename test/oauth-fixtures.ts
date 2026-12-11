/**
 * Shared OAuth fixtures: the full flow from client registration to a token, against any Better Auth
 * instance built from the app's real options (plan docs/plans/oauth-revoke-tokens.md §6, steps 4.3, 4.5).
 *
 * Flow: register (dynamic, public native client, loopback redirect like Claude Code) → sign up →
 * authorize with PKCE (S256) → consent → token. Every step asserts what it needs, so a broken step
 * fails where it breaks.
 *
 * LOCAL ONLY: requests are built in JS and handed to `auth.handler` directly. workerd adds no
 * Content-Length to a JS-built body, so every POST here sets it explicitly. Nothing here shows network
 * framing or browser behaviour.
 *
 * Credentials are made inside the fixture and never printed.
 */
import { env } from "cloudflare:workers";
import { requireMcpAuth } from "@better-auth/mcp";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { RouterContextProvider } from "react-router";
import { expect } from "vitest";
import { action as settingsAction } from "~/routes/settings";
import { buildAuthOptions, MCP_PATH } from "~/server/auth-options";
import { createDb } from "~/server/db/client";
import * as schema from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { grantHooks } from "~/server/oauth-grant-hooks";
import { sessionContext } from "~/server/session";

export const REDIRECT_URI = "http://127.0.0.1:33418/callback";
export const DEFAULT_SCOPE = "openid profile email offline_access";

/** Anything with Better Auth's fetch handler. */
export interface AuthLike {
  handler(request: Request): Promise<Response>;
  $context: Promise<unknown>;
}
/** An auth instance and the origin it is served on (its baseURL). */
export interface OAuthHost {
  auth: AuthLike;
  base: string;
}

/** The app's own hooks (app/server/auth.ts): token answers and consents checked against connected apps. */
export function appGrantHooks() {
  return grantHooks((userId) => inventory(createDb(env.DB), userId).connectedApps);
}

/**
 * The app's real options (jwt + mcp + cimd, resource `${baseURL}/mcp`, the grant hooks) on the test D1.
 * `hooks: false` builds the library without the app's hooks: "the old code" (plan oauth-revoke-tokens
 * C22) and the library probes (P1–P11). Other `hooks` replace the app's (P9, P10). `extraDisabledPaths`
 * exists only for probes.
 */
export function makeAuth(
  baseURL: string,
  opts: {
    trustedOrigins?: string[];
    hooks?: BetterAuthOptions["hooks"] | false;
    extraDisabledPaths?: string[];
  } = {},
) {
  const base = buildAuthOptions({
    database: drizzleAdapter(createDb(env.DB), { provider: "sqlite", schema }),
    baseURL,
    trustedOrigins: opts.trustedOrigins ?? [],
    secret: env.BETTER_AUTH_SECRET,
    hooks: opts.hooks === false ? undefined : (opts.hooks ?? appGrantHooks()),
    // The flow starts with a new account, and the fixtures make many from one IP.
    signupOpen: true,
    rateLimit: false,
  });
  return betterAuth({
    ...base,
    disabledPaths: [...base.disabledPaths, ...(opts.extraDisabledPaths ?? [])],
  });
}

// --- requests -------------------------------------------------------------------------------

/** JSON POST with an explicit Content-Length (workerd adds none to a JS-built body). */
export function postJson(url: string, body: unknown, headers: Record<string, string> = {}) {
  const json = JSON.stringify(body);
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": String(new TextEncoder().encode(json).byteLength),
      ...headers,
    },
    body: json,
  });
}

/** Form POST with an explicit Content-Length. */
export function postForm(url: string, fields: Record<string, string>, headers: Record<string, string> = {}) {
  const body = new URLSearchParams(fields).toString();
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "content-length": String(new TextEncoder().encode(body).byteLength),
      ...headers,
    },
    body,
  });
}

/** name=value pairs from Set-Cookie, for sending back as a Cookie header (cleared cookies dropped). */
export function cookieHeader(res: Response) {
  return res.headers
    .getSetCookie()
    .filter((c) => !/;\s*Max-Age=0/i.test(c))
    .map((c) => c.split(";")[0])
    .join("; ");
}

export function b64url(bytes: ArrayBuffer | Uint8Array) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...u8))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export interface JwtClaims {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  azp?: string;
  iat?: number;
  exp?: number;
  sid?: string;
  [k: string]: unknown;
}

/** The payload of a JWT, unverified. Throws if the token is not a three-part JWT. */
export function jwtClaims(token: string): JwtClaims {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("not a JWT");
  const part = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(part)) as JwtClaims;
}

export function isJwt(token: string) {
  try {
    jwtClaims(token);
    return true;
  } catch {
    return false;
  }
}

// --- flow steps -----------------------------------------------------------------------------

export interface TestUser {
  userId: string;
  creds: { email: string; password: string };
  cookie: string;
}

/** Sign up a fresh user on `h` (Origin = h.base). Returns its id and session cookie. */
export async function signUpUser(h: OAuthHost, prefix = "oauthprobe"): Promise<TestUser> {
  const creds = { email: `${prefix}+${crypto.randomUUID()}@example.test`, password: `pw-${crypto.randomUUID()}` };
  const res = await h.auth.handler(postJson(`${h.base}/api/auth/sign-up/email`, { name: "Probe", ...creds }, { origin: h.base }));
  const body = (await res.clone().json()) as { user?: { id?: string } };
  expect(res.status, "sign-up").toBe(200);
  expect(body.user?.id).toBeTruthy();
  return { userId: body.user!.id!, creds, cookie: cookieHeader(res) };
}

/** Dynamic registration of a public native client (loopback redirect, like Claude Code). */
export async function registerClient(h: OAuthHost, name = "Probe client"): Promise<string> {
  const reg = await h.auth.handler(
    postJson(`${h.base}/api/auth/oauth2/register`, {
      client_name: name,
      application_type: "native",
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  );
  const client = (await reg.json()) as { client_id?: string };
  expect(reg.status, `register: ${JSON.stringify(client)}`).toBeLessThan(300);
  return client.client_id!;
}

export interface AuthorizeOptions {
  scope?: string;
  /** The resource to request. `null` sends none. Default: `${base}/mcp`. */
  resource?: string | null;
}

/** GET /oauth2/authorize with PKCE. Returns the raw response and the verifier. */
export async function authorize(h: OAuthHost, clientId: string, cookie: string, o: AuthorizeOptions = {}) {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: o.scope ?? DEFAULT_SCOPE,
    state: "s1",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const resource = o.resource === undefined ? `${h.base}${MCP_PATH}` : o.resource;
  if (resource !== null) q.set("resource", resource);
  const res = await h.auth.handler(new Request(`${h.base}/api/auth/oauth2/authorize?${q}`, { headers: { cookie }, redirect: "manual" }));
  return { res, verifier, location: res.headers.get("location") ?? "" };
}

/** POST /oauth2/consent { accept: true } for the query the authorize step redirected to. */
export async function acceptConsent(h: OAuthHost, cookie: string, consentLocation: string) {
  const oauthQuery = new URL(consentLocation, h.base).search.slice(1);
  return h.auth.handler(
    postJson(`${h.base}/api/auth/oauth2/consent`, { accept: true, oauth_query: oauthQuery }, { origin: h.base, cookie }),
  );
}

/** Authorize (expects the consent page), accept, and return the code and verifier. */
export async function authorizeWithConsent(h: OAuthHost, clientId: string, cookie: string, o: AuthorizeOptions = {}) {
  const a = await authorize(h, clientId, cookie, o);
  expect(a.res.status, `authorize: ${await a.res.clone().text()}`).toBe(302);
  expect(a.location).toContain("/oauth/consent");
  const consent = await acceptConsent(h, cookie, a.location);
  const consentBody = (await consent.json()) as { url?: string };
  expect(consent.status, `consent: ${JSON.stringify(consentBody)}`).toBe(200);
  const code = new URL(consentBody.url!).searchParams.get("code");
  expect(code).toBeTruthy();
  return { code: code!, verifier: a.verifier };
}

export interface TokenBody {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

/** POST /oauth2/token, authorization_code grant. `resource` null sends none. */
export async function exchangeCode(h: OAuthHost, p: { clientId: string; code: string; verifier: string; resource?: string | null }) {
  const fields: Record<string, string> = {
    grant_type: "authorization_code",
    code: p.code,
    redirect_uri: REDIRECT_URI,
    client_id: p.clientId,
    code_verifier: p.verifier,
  };
  const resource = p.resource === undefined ? `${h.base}${MCP_PATH}` : p.resource;
  if (resource !== null) fields.resource = resource;
  const res = await h.auth.handler(postForm(`${h.base}/api/auth/oauth2/token`, fields));
  return { status: res.status, body: (await res.json()) as TokenBody, headers: res.headers };
}

/** POST /oauth2/token, refresh_token grant (no resource unless given). */
export async function refresh(h: OAuthHost, clientId: string, refreshToken: string, resource?: string) {
  const fields: Record<string, string> = { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId };
  if (resource) fields.resource = resource;
  const res = await h.auth.handler(postForm(`${h.base}/api/auth/oauth2/token`, fields));
  const text = await res.text();
  let body: TokenBody = {};
  try {
    body = JSON.parse(text) as TokenBody;
  } catch {
    /* not JSON: left empty, status says what happened */
  }
  return { status: res.status, body };
}

export interface IssuedGrant extends TestUser {
  clientId: string;
  accessToken: string;
  refreshToken: string | undefined;
  tokenBody: TokenBody;
}

/**
 * The whole flow: register → sign up → authorize (PKCE) → consent → token.
 * Pass `clientId` to reuse a client, `user` to reuse a user (a second grant for the same pair
 * reuses the consent only if the authorize step skips the page, so this always expects the page).
 */
export async function issueToken(
  h: OAuthHost,
  o: AuthorizeOptions & { clientId?: string; user?: TestUser; tokenResource?: string | null } = {},
): Promise<IssuedGrant> {
  const clientId = o.clientId ?? (await registerClient(h));
  const user = o.user ?? (await signUpUser(h));
  const { code, verifier } = await authorizeWithConsent(h, clientId, user.cookie, o);
  const tok = await exchangeCode(h, {
    clientId,
    code,
    verifier,
    resource: o.tokenResource === undefined ? o.resource : o.tokenResource,
  });
  expect(tok.status, `token: ${JSON.stringify(tok.body).slice(0, 200)}`).toBe(200);
  expect(tok.body.access_token).toBeTruthy();
  return { ...user, clientId, accessToken: tok.body.access_token!, refreshToken: tok.body.refresh_token, tokenBody: tok.body };
}

// --- /mcp -----------------------------------------------------------------------------------

/** The app's handleMcp shape (app/server/mcp/handler.ts) with the given auth, reaching a stub handler. */
export function mcpGuard(auth: AuthLike, base: string) {
  return requireMcpAuth(
    auth as Parameters<typeof requireMcpAuth>[0],
    async (_req, claims) => Response.json({ reached: true, sub: claims.sub }),
    { resource: `${base}${MCP_PATH}` },
  );
}

/** A tools/list POST to `${base}/mcp` with `Authorization: <scheme> <token>`. */
export function callMcp(base: string, token: string, scheme = "Bearer", extraHeaders: Record<string, string> = {}) {
  return postJson(
    `${base}${MCP_PATH}`,
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    { authorization: `${scheme} ${token}`, ...extraHeaders },
  );
}

// --- D1 state (direct, for setting up states the app cannot reach) -------------------------

export type GrantTable = "oauth_access_token" | "oauth_refresh_token" | "oauth_consent";

export async function countRows(table: GrantTable, userId: string, clientId: string) {
  const row = await env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE user_id = ? AND client_id = ?`)
    .bind(userId, clientId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function consentRows(userId: string, clientId: string) {
  const { results } = await env.DB.prepare(
    "SELECT id, user_id, client_id, scopes, created_at, updated_at FROM oauth_consent WHERE user_id = ? AND client_id = ? ORDER BY created_at",
  )
    .bind(userId, clientId)
    .all<{ id: string; user_id: string; client_id: string; scopes: string; created_at: number; updated_at: number }>();
  return results;
}

/** "The old Disconnect": delete only the consent row (plan §3.9: the library endpoint is turned off). */
export async function deleteConsentRow(userId: string, clientId: string) {
  await env.DB.prepare("DELETE FROM oauth_consent WHERE user_id = ? AND client_id = ?").bind(userId, clientId).run();
}

/** Delete the (user, client) token rows, access tokens first. Used by probes only. */
export async function deleteTokenRows(userId: string, clientId: string) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_access_token WHERE user_id = ? AND client_id = ?").bind(userId, clientId),
    env.DB.prepare("DELETE FROM oauth_refresh_token WHERE user_id = ? AND client_id = ?").bind(userId, clientId),
  ]);
}

// --- Settings action ------------------------------------------------------------------------

/** A React Router context with a signed-in session for `userId`, as the app's middleware sets it. */
export function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId, name: "U", email: "u@example.test" }, session: {} } as never);
  return context;
}

/** POST /settings through the real action; returns status and data like React Router would see them. */
export async function postSettings(userId: string, fields: Record<string, string>, base = "http://localhost:5173") {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const out: unknown = await settingsAction({
    request: new Request(`${base}/settings`, { method: "POST", body }),
    params: {},
    context: sessionFor(userId),
  } as never);
  if (out && typeof out === "object" && "init" in out && "data" in out) {
    const d = out as { data: unknown; init: { status?: number } | null };
    return { status: d.init?.status ?? 200, data: d.data };
  }
  return { status: 200, data: out };
}

// --- DPoP proofs (RFC 9449), hand-made with WebCrypto ES256 --------------------------------

/** A DPoP proof JWT for `htm htu`, bound to `accessToken` (ath) when given. */
export async function dpopProof(htm: string, htu: string, accessToken?: string) {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  const header = { typ: "dpop+jwt", alg: "ES256", jwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } };
  const payload: Record<string, unknown> = { htm, htu, iat: Math.floor(Date.now() / 1000), jti: crypto.randomUUID() };
  if (accessToken) payload.ath = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(accessToken)));
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const input = `${enc(header)}.${enc(payload)}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(input));
  return `${input}.${b64url(sig)}`;
}
