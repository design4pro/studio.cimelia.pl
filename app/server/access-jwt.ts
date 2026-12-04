/**
 * Cloudflare Access JWT check (plan docs/plans/studio-staging.md §3.4, D17; facts from probe P41 in
 * docs/plans/studio-staging-probes-0e.md). Web Crypto only, no dependency.
 *
 * - Header `Cf-Access-Jwt-Assertion` (never the CF_Authorization cookie: it is not guaranteed to be passed).
 * - The algorithm is RS256, a constant here. The token's `alg` must equal it; it never chooses the algorithm.
 * - The key is the JWK in `keys` whose `kid` matches, from `<origin>/cdn-cgi/access/certs`. `public_cert` and
 *   `public_certs` are never used.
 * - Certs are cached per isolate for 10 minutes; an unknown `kid` triggers one refetch, at most once per 30 s per
 *   certs URL. Failures are never cached. Access rotates keys every 6 weeks and keeps the old one valid for 7 days,
 *   so this window is safe.
 * - `aud` may be a string or an array and must contain the AUD tag. `iss` must equal the team origin.
 * - `exp` is required, `nbf` checked when present, both with 60 s leeway. `type` is ignored.
 */

export const ACCESS_JWT_HEADER = "Cf-Access-Jwt-Assertion";

export interface AccessConfig {
  /** `<team>.cloudflareaccess.com`, or `127.0.0.1:<port>` for the local stub only (see teamOrigin). */
  readonly teamDomain: string;
  /** The Access application's AUD tag. */
  readonly aud: string;
}

/** Fetches and parses the certs document. Injected in tests. Throws (or rejects) on any failure. */
export type FetchCerts = (url: string) => Promise<unknown>;

const ALG = "RS256";
const IMPORT_ALG = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const LEEWAY_SECONDS = 60;
const CERTS_TTL_MS = 10 * 60 * 1000;
/** At most one refetch forced by an unknown kid per certs URL in this window (security finding 3). */
const FORCED_REFETCH_INTERVAL_MS = 30 * 1000;
const MAX_TOKEN_LENGTH = 16 * 1024;
const MAX_CERTS_BYTES = 64 * 1024;
const CERTS_TIMEOUT_MS = 5000;
const LOOPBACK_STUB = /^127\.0\.0\.1:\d{1,5}$/;

/**
 * The team origin, used both as the expected `iss` and as the certs host. `https://` always, except the local
 * stub on 127.0.0.1, which cannot serve TLS that workerd trusts (parseAppEnv allows that form only on loopback;
 * T1 and the deploy identity check forbid it in wrangler.jsonc).
 */
export function teamOrigin(teamDomain: string): string {
  return (LOOPBACK_STUB.test(teamDomain) ? "http://" : "https://") + teamDomain;
}

export function certsUrl(teamDomain: string): string {
  return `${teamOrigin(teamDomain)}/cdn-cgi/access/certs`;
}

/** Default fetcher: bounded in time and size, JSON only. Never cached on failure (it throws). */
export const fetchAccessCerts: FetchCerts = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(CERTS_TIMEOUT_MS), redirect: "manual" });
  if (!res.ok || !res.body) throw new Error(`certs fetch: HTTP ${res.status}`);
  const declared = Number(res.headers.get("Content-Length"));
  if (declared > MAX_CERTS_BYTES) {
    await res.body.cancel();
    throw new Error("certs fetch: too large");
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_CERTS_BYTES) {
      await reader.cancel();
      throw new Error("certs fetch: too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
};

type CachedCerts = { fetchedAt: number; keys: Map<string, JsonWebKey> };

/** Per certs URL: the cached document, and when the last refetch forced by an unknown kid started. */
type CertsState = { certs?: CachedCerts; forcedAt?: number };

/**
 * Per isolate, per fetcher, per certs URL. Holds plain data only (never a pending promise or an I/O object, which
 * workerd ties to the request that created it). Keyed by fetcher so tests that inject their own get their own cache.
 */
const certsCache = new WeakMap<FetchCerts, Map<string, CertsState>>();

function stateFor(fetchCerts: FetchCerts, url: string): CertsState {
  let byUrl = certsCache.get(fetchCerts);
  if (!byUrl) {
    byUrl = new Map();
    certsCache.set(fetchCerts, byUrl);
  }
  let state = byUrl.get(url);
  if (!state) {
    state = {};
    byUrl.set(url, state);
  }
  return state;
}

/** The `keys` array as kid → RSA JWK. Entries without a string kid or an RSA key are skipped. */
function parseCerts(doc: unknown): Map<string, JsonWebKey> {
  const keys = new Map<string, JsonWebKey>();
  const list = (doc as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(list)) throw new Error("certs: no keys array");
  for (const entry of list) {
    if (typeof entry !== "object" || entry === null) continue;
    const { kid, kty, n, e, alg } = entry as Record<string, unknown>;
    if (typeof kid !== "string" || kid === "" || kty !== "RSA") continue;
    if (typeof n !== "string" || typeof e !== "string") continue;
    if (alg !== undefined && alg !== ALG) continue;
    keys.set(kid, { kty: "RSA", n, e, alg: ALG, ext: true });
  }
  return keys;
}

async function loadCerts(url: string, fetchCerts: FetchCerts, force: boolean) {
  const state = stateFor(fetchCerts, url);
  const hit = state.certs;
  if (!force && hit && Date.now() - hit.fetchedAt < CERTS_TTL_MS) return { certs: hit, fresh: false };
  const certs = { fetchedAt: Date.now(), keys: parseCerts(await fetchCerts(url)) };
  state.certs = certs;
  return { certs, fresh: true };
}

/**
 * The key for kid: from the cache, else after one refetch (only if the cached copy was not just fetched). Forced
 * refetches are throttled per certs URL: a token with an unknown kid must not buy one outbound fetch per request.
 * The throttle starts when the refetch starts, so a failed refetch counts too.
 */
async function keyFor(kid: string, url: string, fetchCerts: FetchCerts): Promise<JsonWebKey | undefined> {
  const first = await loadCerts(url, fetchCerts, false);
  const found = first.certs.keys.get(kid);
  if (found || first.fresh) return found;
  const state = stateFor(fetchCerts, url);
  const now = Date.now();
  if (state.forcedAt !== undefined) {
    const since = now - state.forcedAt;
    if (since >= 0 && since < FORCED_REFETCH_INTERVAL_MS) return undefined;
  }
  state.forcedAt = now;
  return (await loadCerts(url, fetchCerts, true)).certs.keys.get(kid);
}

const B64URL = /^[A-Za-z0-9_-]+$/;

function base64UrlBytes(part: string): Uint8Array<ArrayBuffer> {
  if (!B64URL.test(part)) throw new Error("not base64url");
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (part.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function jsonObject(part: string): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(base64UrlBytes(part)));
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("not a JSON object");
  return value as Record<string, unknown>;
}

function claimsOk(payload: Record<string, unknown>, access: AccessConfig): boolean {
  const { iss, aud, exp, nbf } = payload;
  if (iss !== teamOrigin(access.teamDomain)) return false;
  const audOk = typeof aud === "string" ? aud === access.aud : Array.isArray(aud) && aud.includes(access.aud);
  if (!audOk) return false;
  const now = Date.now() / 1000;
  if (typeof exp !== "number" || !Number.isFinite(exp) || now >= exp + LEEWAY_SECONDS) return false;
  if (nbf !== undefined && (typeof nbf !== "number" || !Number.isFinite(nbf) || now < nbf - LEEWAY_SECONDS)) {
    return false;
  }
  return true;
}

/** True only for a valid Access JWT for this team and AUD tag. Any failure, fetch errors included, is false. */
export async function verifyAccessJwt(
  request: Request,
  access: AccessConfig,
  fetchCerts: FetchCerts = fetchAccessCerts,
): Promise<boolean> {
  try {
    const token = request.headers.get(ACCESS_JWT_HEADER);
    if (!token || token.length > MAX_TOKEN_LENGTH) return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const [headerPart, payloadPart, signaturePart] = parts;

    const header = jsonObject(headerPart);
    if (header.alg !== ALG) return false;
    if (typeof header.kid !== "string" || header.kid === "") return false;
    if (!claimsOk(jsonObject(payloadPart), access)) return false;

    const jwk = await keyFor(header.kid, certsUrl(access.teamDomain), fetchCerts);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, IMPORT_ALG, false, ["verify"]);
    return await crypto.subtle.verify(
      IMPORT_ALG.name,
      key,
      base64UrlBytes(signaturePart),
      new TextEncoder().encode(`${headerPart}.${payloadPart}`),
    );
  } catch {
    return false;
  }
}
