/**
 * access-jwt.ts internals the plan's T2 does not list (plan docs/plans/studio-staging.md §3.4, P41): the per-isolate
 * certs cache (one fetch per 10 minutes, failures never cached), the certs URL and its scheme, and the size bound of
 * the default fetcher. Token rules (alg, kid, aud, iss, exp, public_cert) are T2's, in test/app-env.test.ts.
 * Keys are made here with Web Crypto; the fake fetchers never reach the network.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { certsUrl, fetchAccessCerts, teamOrigin, verifyAccessJwt } from "~/server/access-jwt";

const AUD = "test-aud-tag";
const TEAM = "unit.cloudflareaccess.com";

function b64url(bytes: Uint8Array | string) {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let bin = "";
  for (const b of raw) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function makeKey(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  return { kid, privateKey: pair.privateKey, jwk: { kid, kty: "RSA", alg: "RS256", use: "sig", n: jwk.n, e: jwk.e } };
}

async function token(key: Awaited<ReturnType<typeof makeKey>>, teamDomain = TEAM) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", kid: key.kid, typ: "JWT" }));
  const body = b64url(
    JSON.stringify({ aud: [AUD], iss: teamOrigin(teamDomain), iat: now, nbf: now, exp: now + 86400, type: "app" }),
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

function request(jwt: string) {
  return new Request("https://preview.example.test/", { headers: { "Cf-Access-Jwt-Assertion": jwt } });
}

afterEach(() => vi.restoreAllMocks());

describe("certs URL", () => {
  it("is https on the team domain, and http only for the 127.0.0.1 stub", () => {
    expect(certsUrl(TEAM)).toBe("https://unit.cloudflareaccess.com/cdn-cgi/access/certs");
    expect(certsUrl("127.0.0.1:8799")).toBe("http://127.0.0.1:8799/cdn-cgi/access/certs");
    // Near misses of the stub form stay https.
    expect(certsUrl("127.0.0.1.evil.example:8799")).toMatch(/^https:/);
    expect(certsUrl("localhost:8799")).toMatch(/^https:/);
  });

  it("the stub's iss is http://127.0.0.1:<port>, so a stub token verifies against the stub", async () => {
    const key = await makeKey("stub");
    const fetchCerts = vi.fn(async (_url: string) => ({ keys: [key.jwk] }));
    const access = { teamDomain: "127.0.0.1:8799", aud: AUD };
    expect(await verifyAccessJwt(request(await token(key, access.teamDomain)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledWith("http://127.0.0.1:8799/cdn-cgi/access/certs");
  });
});

describe("certs cache (10 minutes per isolate, failures never cached)", () => {
  const access = { teamDomain: TEAM, aud: AUD };

  it("two valid tokens within 10 minutes fetch the certs once", async () => {
    const key = await makeKey("k1");
    const fetchCerts = vi.fn(async (_url: string) => ({ keys: [key.jwk] }));
    expect(await verifyAccessJwt(request(await token(key)), access, fetchCerts)).toBe(true);
    expect(await verifyAccessJwt(request(await token(key)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(1);
  });

  it("after 10 minutes the certs are fetched again", async () => {
    const key = await makeKey("k1");
    const fetchCerts = vi.fn(async (_url: string) => ({ keys: [key.jwk] }));
    const jwt = await token(key);
    const start = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(start);
    expect(await verifyAccessJwt(request(jwt), access, fetchCerts)).toBe(true);
    now.mockReturnValue(start + 9 * 60 * 1000);
    expect(await verifyAccessJwt(request(jwt), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(1);
    now.mockReturnValue(start + 10 * 60 * 1000 + 1);
    expect(await verifyAccessJwt(request(jwt), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
  });

  it("a failed fetch is not cached: the next request fetches again and passes", async () => {
    const key = await makeKey("k1");
    const fetchCerts = vi
      .fn(async (_url: string): Promise<unknown> => ({ keys: [key.jwk] }))
      .mockRejectedValueOnce(new Error("network"));
    const jwt = await token(key);
    expect(await verifyAccessJwt(request(jwt), access, fetchCerts)).toBe(false);
    expect(await verifyAccessJwt(request(jwt), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
  });

  it("a rotated key is found by one refetch, and a cold cache never fetches twice for one token", async () => {
    const oldKey = await makeKey("old");
    const newKey = await makeKey("new");
    let served = [oldKey.jwk];
    const fetchCerts = vi.fn(async (_url: string) => ({ keys: served }));
    expect(await verifyAccessJwt(request(await token(oldKey)), access, fetchCerts)).toBe(true);
    served = [oldKey.jwk, newKey.jwk];
    expect(await verifyAccessJwt(request(await token(newKey)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(2);

    const coldFetch = vi.fn(async (_url: string) => ({ keys: [oldKey.jwk] }));
    expect(await verifyAccessJwt(request(await token(newKey)), access, coldFetch)).toBe(false);
    expect(coldFetch).toHaveBeenCalledTimes(1);
  });
});

describe("unknown-kid refetch throttle (at most one forced refetch per 30 s per certs URL; security finding 3)", () => {
  const access = { teamDomain: TEAM, aud: AUD };

  /**
   * Warms the cache with a valid key at `start`, then moves the clock past the point where any earlier forced
   * refetch could count (but inside the 10-minute cache), so each test starts from one fetch and an idle throttle.
   */
  async function warm() {
    const known = await makeKey("known");
    const fetchCerts = vi.fn(async (_url: string) => ({ keys: [known.jwk] }));
    const start = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(start);
    expect(await verifyAccessJwt(request(await token(known)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(1);
    const t0 = start + 60 * 1000;
    now.mockReturnValue(t0);
    return { known, fetchCerts, now, t0 };
  }

  it("two unknown-kid verifications 1 s apart cause exactly 1 fetch", async () => {
    const { fetchCerts, now, t0 } = await warm();
    const stranger = await makeKey("unknown-1");
    expect(await verifyAccessJwt(request(await token(stranger)), access, fetchCerts)).toBe(false);
    now.mockReturnValue(t0 + 1000);
    expect(await verifyAccessJwt(request(await token(stranger)), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(1 + 1);
  });

  it("a different unknown kid 1 s later is throttled too (the limit is per certs URL, not per kid)", async () => {
    const { fetchCerts, now, t0 } = await warm();
    expect(await verifyAccessJwt(request(await token(await makeKey("unknown-a"))), access, fetchCerts)).toBe(false);
    now.mockReturnValue(t0 + 1000);
    expect(await verifyAccessJwt(request(await token(await makeKey("unknown-b"))), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(1 + 1);
  });

  it("near miss at the edge: 29.999 s later is still throttled; 30 s after the forced refetch another one is allowed", async () => {
    const { fetchCerts, now, t0 } = await warm();
    const stranger = await makeKey("unknown-2");
    expect(await verifyAccessJwt(request(await token(stranger)), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
    now.mockReturnValue(t0 + 30 * 1000 - 1);
    expect(await verifyAccessJwt(request(await token(stranger)), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
    now.mockReturnValue(t0 + 30 * 1000);
    expect(await verifyAccessJwt(request(await token(stranger)), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(3);
  });

  it("a key rotated in after a throttled refetch is found once 30 s have passed", async () => {
    const known = await makeKey("known");
    const rotated = await makeKey("rotated");
    let served = [known.jwk];
    const fetchCerts = vi.fn(async (_url: string) => ({ keys: served }));
    const start = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(start);
    expect(await verifyAccessJwt(request(await token(known)), access, fetchCerts)).toBe(true);
    now.mockReturnValue(start + 60 * 1000);
    expect(await verifyAccessJwt(request(await token(rotated)), access, fetchCerts)).toBe(false);
    served = [known.jwk, rotated.jwk];
    now.mockReturnValue(start + 61 * 1000);
    expect(await verifyAccessJwt(request(await token(rotated)), access, fetchCerts)).toBe(false);
    now.mockReturnValue(start + 90 * 1000);
    expect(await verifyAccessJwt(request(await token(rotated)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(3);
  });

  it("a valid kid inside the cache window causes 0 fetches, even right after a forced refetch", async () => {
    const { known, fetchCerts, now, t0 } = await warm();
    expect(await verifyAccessJwt(request(await token(known)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(1);
    expect(await verifyAccessJwt(request(await token(await makeKey("unknown-3"))), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
    now.mockReturnValue(t0 + 1000);
    expect(await verifyAccessJwt(request(await token(known)), access, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
  });

  it("the throttle is per certs URL: a forced refetch on one team does not block another team's", async () => {
    const { fetchCerts, now, t0 } = await warm();
    expect(await verifyAccessJwt(request(await token(await makeKey("unknown-4"))), access, fetchCerts)).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(2);

    const other = { teamDomain: "other.cloudflareaccess.com", aud: AUD };
    const otherKnown = await makeKey("other-known");
    // Same fetcher: it serves otherKnown for the other team's URL.
    fetchCerts.mockImplementation(async (url: string) =>
      url.includes("other.") ? { keys: [otherKnown.jwk] } : { keys: [] },
    );
    now.mockReturnValue(t0 + 500);
    expect(await verifyAccessJwt(request(await token(otherKnown, other.teamDomain)), other, fetchCerts)).toBe(true);
    expect(fetchCerts).toHaveBeenCalledTimes(3);
    now.mockReturnValue(t0 + 1000);
    expect(
      await verifyAccessJwt(request(await token(await makeKey("unknown-5"), other.teamDomain)), other, fetchCerts),
    ).toBe(false);
    expect(fetchCerts).toHaveBeenCalledTimes(4);
    expect(fetchCerts).toHaveBeenLastCalledWith("https://other.cloudflareaccess.com/cdn-cgi/access/certs");
  });
});

describe("default fetcher (fetchAccessCerts)", () => {
  it("parses a certs document from the network response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ keys: [] }));
    expect(await fetchAccessCerts("https://a.cloudflareaccess.com/cdn-cgi/access/certs")).toEqual({ keys: [] });
  });

  it("refuses a non-2xx answer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 502 }));
    await expect(fetchAccessCerts("https://b.cloudflareaccess.com/cdn-cgi/access/certs")).rejects.toThrow();
  });

  it("refuses a body over 64 KiB, declared or streamed without a length", async () => {
    const big = "x".repeat(64 * 1024 + 1);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(big, { headers: { "Content-Length": String(big.length) } }),
    );
    await expect(fetchAccessCerts("https://c.cloudflareaccess.com/cdn-cgi/access/certs")).rejects.toThrow(/too large/);

    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 5; i++) c.enqueue(new TextEncoder().encode("y".repeat(16 * 1024)));
        c.close();
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(stream));
    await expect(fetchAccessCerts("https://d.cloudflareaccess.com/cdn-cgi/access/certs")).rejects.toThrow(/too large/);
  });

  it("verifyAccessJwt with the default fetcher returns false (never throws) when the certs are too large", async () => {
    const key = await makeKey("k1");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("x".repeat(64 * 1024 + 1)));
    const access = { teamDomain: "e.cloudflareaccess.com", aud: AUD };
    expect(await verifyAccessJwt(request(await token(key, access.teamDomain)), access)).toBe(false);
  });
});
