/**
 * Cloudflare Access JWT fixtures for T2 and T3 (plan docs/plans/studio-staging.md §6.1, A23; JWT facts P41).
 * Keys are made here with Web Crypto; the certs fetcher is a fake that never reaches the network.
 * A certs document carries `keys` (used) plus `public_cert` and `public_certs` (never used, P41), like Access's own.
 */
import { vi } from "vitest";
import { teamOrigin, type AccessConfig } from "~/server/access-jwt";

export const AUD = "t2-aud-tag-0000";
export const TEAM = "unit-test.cloudflareaccess.com";
export const ACCESS: AccessConfig = { teamDomain: TEAM, aud: AUD };
export const STAGING = { kind: "staging", access: ACCESS } as const;

export function b64url(bytes: Uint8Array | string) {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let bin = "";
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export type TestKey = Awaited<ReturnType<typeof makeKey>>;

export async function makeKey(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  return { kid, privateKey: pair.privateKey, jwk: { kid, kty: "RSA", alg: "RS256", use: "sig", n: jwk.n, e: jwk.e } };
}

export type Claims = { aud?: unknown; iss?: unknown; exp?: unknown; nbf?: unknown; iat?: unknown; [k: string]: unknown };

/**
 * A token signed with `key`. `claims` overrides the defaults (aud array with AUD, iss = team origin, valid for a
 * day); a claim set to `undefined` is left out. `header` overrides the JOSE header (alg RS256, the key's kid).
 */
export async function mint(key: TestKey, claims: Claims = {}, header: Record<string, unknown> = {}, teamDomain = TEAM) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", kid: key.kid, typ: "JWT", ...header }));
  const all = { aud: [AUD], iss: teamOrigin(teamDomain), iat: now, nbf: now, exp: now + 86400, type: "app", ...claims };
  const body = b64url(JSON.stringify(Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined))));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

/** A fake certs fetcher serving `keys`, plus public_cert(s) entries that must never be used. */
export function certsFetcher(keys: TestKey[], onlyInPublicCert: TestKey[] = []) {
  const pem = (k: TestKey) => ({ kid: k.kid, cert: "-----BEGIN CERTIFICATE-----\nnot-used\n-----END CERTIFICATE-----\n", jwk: k.jwk });
  return vi.fn(
    async (_url: string): Promise<unknown> => ({
      keys: keys.map((k) => k.jwk),
      public_cert: onlyInPublicCert[0] ? pem(onlyInPublicCert[0]) : undefined,
      public_certs: onlyInPublicCert.map(pem),
    }),
  );
}

/** A request carrying the Access header (when `jwt` is given). */
export function withJwt(url: string, jwt?: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (jwt !== undefined) headers.set("Cf-Access-Jwt-Assertion", jwt);
  return new Request(url, { ...init, headers });
}
