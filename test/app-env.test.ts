/**
 * T2 (plan docs/plans/studio-staging.md §6.1; acceptance A5, A6, A23): parseAppEnv and withAppEnv from
 * app/server/app-env.ts, with the real verifyAccessJwt and an injected certs fetcher (keys made in the test).
 * The certs cache and the default fetcher are covered in test/access-jwt.test.ts, not repeated here.
 *
 * `next` is a spy: "next() not called" proves the router was never reached. Requests are built in JS; the path
 * decision reads only `new URL(request.url).pathname`, so no network framing is involved (P32 is recorded below).
 */
import { describe, expect, it, vi } from "vitest";
import { verifyAccessJwt, type FetchCerts } from "~/server/access-jwt";
import { ACCESS_BYPASS_PATHS, AppEnvError, parseAppEnv, withAppEnv, type AppEnv } from "~/server/app-env";
import { type ACCESS, AUD, STAGING, TEAM, certsFetcher, makeKey, mint, withJwt, type TestKey } from "./access-fixtures";

const H = "https://preview.example.test";
const PRODUCTION: AppEnv = { kind: "production" };

function nextSpy(make: () => Response = () => new Response("from next", { status: 200 })) {
  return vi.fn(async () => make());
}

/** withAppEnv on staging with the real verifier and a given certs fetcher. */
function stagingCall(request: Request, fetchCerts: FetchCerts, next = nextSpy()) {
  const verify = vi.fn((r: Request, a: typeof ACCESS) => verifyAccessJwt(r, a, fetchCerts));
  return { next, verify, res: withAppEnv(request, STAGING, next, verify) };
}

async function expectForbidden(res: Response, next: ReturnType<typeof nextSpy>) {
  expect(res.status).toBe(403);
  expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
  expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(next).not.toHaveBeenCalled();
}

function streamOf(chunks: string[]) {
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
      c.close();
    },
  });
}

describe("T2 parseAppEnv (A6: anything but an exact, complete value throws)", () => {
  it("production and staging", () => {
    expect(parseAppEnv({ APP_ENV: "production" })).toEqual({ kind: "production" });
    expect(parseAppEnv({ APP_ENV: "staging", ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD })).toEqual({
      kind: "staging",
      access: { teamDomain: TEAM, aud: AUD },
    });
  });

  it("the local stub form 127.0.0.1:<port> parses (e2e/staging only; T1 forbids it in wrangler.jsonc)", () => {
    expect(parseAppEnv({ APP_ENV: "staging", ACCESS_TEAM_DOMAIN: "127.0.0.1:5186", ACCESS_AUD: AUD })).toMatchObject({
      access: { teamDomain: "127.0.0.1:5186" },
    });
  });

  it.each([undefined, "", "Staging", " staging", "staging ", "prod", "Production", "development"])("APP_ENV %j throws", (value) => {
    expect(() => parseAppEnv({ APP_ENV: value, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD })).toThrow(AppEnvError);
  });

  it.each([
    undefined,
    "",
    "evil.example.com",
    "https://unit-test.cloudflareaccess.com",
    "unit-test.cloudflareaccess.com.evil.test",
    "a.b.cloudflareaccess.com",
    "Unit-test.cloudflareaccess.com",
    // Near misses of the stub form.
    "127.0.0.1",
    "127.0.0.1:",
    "127.0.0.1.evil.test:5186",
    "localhost:5186",
    "127.0.0.2:5186",
  ])("staging with ACCESS_TEAM_DOMAIN %j throws", (teamDomain) => {
    expect(() => parseAppEnv({ APP_ENV: "staging", ACCESS_TEAM_DOMAIN: teamDomain, ACCESS_AUD: AUD })).toThrow(AppEnvError);
  });

  it.each([undefined, "", " ", "two words", `${AUD} `])("staging with ACCESS_AUD %j throws", (aud) => {
    expect(() => parseAppEnv({ APP_ENV: "staging", ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: aud })).toThrow(AppEnvError);
  });

  it("production ignores Access vars (they are not required there)", () => {
    expect(parseAppEnv({ APP_ENV: "production", ACCESS_TEAM_DOMAIN: "junk", ACCESS_AUD: "" })).toEqual({ kind: "production" });
  });
});

describe("T2 withAppEnv in production returns next()'s Response untouched (A5)", () => {
  it.each<[string, () => Response]>([
    ["a 200", () => new Response("ok")],
    ["a 308", () => new Response(null, { status: 308, headers: { Location: "https://studio.cimelia.pl/x" } })],
    ["a streamed body", () => new Response(streamOf(["a", "b"]))],
  ])("%s is the same object, with no X-Robots-Tag, and verify is never called", async (_label, make) => {
    const original = make();
    const next = vi.fn(async () => original);
    const verify = vi.fn(async () => false);
    const res = await withAppEnv(new Request(`${H}/login`), PRODUCTION, next, verify);
    expect(res).toBe(original);
    expect(res.headers.get("x-robots-tag")).toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });

  it("/robots.txt reaches next() as today (no disallow-all in production)", async () => {
    const next = nextSpy(() => new Response("router 404", { status: 404 }));
    const res = await withAppEnv(new Request(`${H}/robots.txt`), PRODUCTION, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(404);
  });
});

describe("T2 withAppEnv in staging: headers and bodies (A5, P8)", () => {
  const pass = vi.fn(async () => true);

  it("adds X-Robots-Tag to the Response from next()", async () => {
    const res = await withAppEnv(new Request(`${H}/login`), STAGING, nextSpy(), pass);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await res.text()).toBe("from next");
  });

  it("a streamed body arrives whole", async () => {
    const res = await withAppEnv(
      new Request(`${H}/x`),
      STAGING,
      nextSpy(() => new Response(streamOf(["one ", "two ", "three"]))),
      pass,
    );
    expect(await res.text()).toBe("one two three");
  });

  it("a 308 keeps its status and Location", async () => {
    const res = await withAppEnv(
      new Request(`${H}/mcp`),
      STAGING,
      nextSpy(() => new Response(null, { status: 308, headers: { Location: "https://preview-studio.cimelia.pl/mcp" } })),
    );
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://preview-studio.cimelia.pl/mcp");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("two Set-Cookie headers survive", async () => {
    const make = () => {
      const h = new Headers();
      h.append("Set-Cookie", "a=1; Path=/; HttpOnly");
      h.append("Set-Cookie", "b=2; Path=/; Secure");
      return new Response("ok", { headers: h });
    };
    const res = await withAppEnv(new Request(`${H}/login`), STAGING, nextSpy(make), pass);
    expect(res.headers.getSetCookie()).toEqual(["a=1; Path=/; HttpOnly", "b=2; Path=/; Secure"]);
  });

  it("an X-Robots-Tag set by next() is replaced, not doubled", async () => {
    const res = await withAppEnv(
      new Request(`${H}/login`),
      STAGING,
      nextSpy(() => new Response("ok", { headers: { "X-Robots-Tag": "all" } })),
      pass,
    );
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("GET /robots.txt answers disallow-all without next()", async () => {
    const next = nextSpy();
    const res = await withAppEnv(new Request(`${H}/robots.txt`), STAGING, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await res.text()).toMatch(/^User-agent: \*\nDisallow: \/\n?$/);
  });

  it("HEAD /robots.txt answers 200 with no body and without next()", async () => {
    const next = nextSpy();
    const res = await withAppEnv(new Request(`${H}/robots.txt`, { method: "HEAD" }), STAGING, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
  });

  it("POST /robots.txt and GET /robots.txt/x go on to next() (bypass path, no JWT)", async () => {
    for (const req of [new Request(`${H}/robots.txt`, { method: "POST" }), new Request(`${H}/robots.txt/x`)]) {
      const next = nextSpy();
      const verify = vi.fn(async () => false);
      const res = await withAppEnv(req, STAGING, next, verify);
      expect(next, `${req.method} ${req.url}`).toHaveBeenCalledTimes(1);
      expect(verify).not.toHaveBeenCalled();
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  it("a refused request's body is never read", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(c) {
          pulled++;
          c.enqueue(new TextEncoder().encode("email=a@b.test"));
          c.close();
        },
      },
      { highWaterMark: 0 },
    );
    const next = nextSpy();
    const res = await withAppEnv(new Request(`${H}/api/auth/sign-in/email`, { method: "POST", body }), STAGING, next, async () => false);
    await expectForbidden(res, next);
    expect(pulled).toBe(0);
  });
});

describe("T2 Access JWT on staging (A23)", () => {
  async function setup() {
    const key = await makeKey("k-main");
    return { key, fetchCerts: certsFetcher([key]) };
  }

  it("a valid token with aud as an array → next()", async () => {
    const { key, fetchCerts } = await setup();
    const { res, next } = stagingCall(withJwt(`${H}/login`, await mint(key, { aud: [AUD] })), fetchCerts);
    expect((await res).status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("a valid token with aud as a string → next()", async () => {
    const { key, fetchCerts } = await setup();
    const { res, next } = stagingCall(withJwt(`${H}/login`, await mint(key, { aud: AUD })), fetchCerts);
    expect((await res).status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("aud array holding another tag next to ours → next() (it must contain the tag)", async () => {
    const { key, fetchCerts } = await setup();
    const { res } = stagingCall(withJwt(`${H}/login`, await mint(key, { aud: ["other-app", AUD] })), fetchCerts);
    expect((await res).status).toBe(200);
  });

  const now = () => Math.floor(Date.now() / 1000);
  it.each<[string, (key: TestKey, other: TestKey) => Promise<string | undefined>]>([
    ["missing header", async () => undefined],
    ["an empty header", async () => ""],
    ["not three parts", async (k) => (await mint(k)).split(".").slice(0, 2).join(".")],
    ["a bad signature (signed by another key under our kid)", async (_k, other) => mint({ ...other, kid: "k-main" })],
    [
      "a tampered payload",
      async (k) => {
        const [h, , s] = (await mint(k)).split(".");
        const forged = btoa(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, exp: now() + 3600 })).replace(/=+$/, "");
        return `${h}.${forged}.${s}`;
      },
    ],
    ["wrong aud as a string", async (k) => mint(k, { aud: "other-app" })],
    ["wrong aud as an array", async (k) => mint(k, { aud: ["other-app"] })],
    ["aud missing", async (k) => mint(k, { aud: undefined })],
    ["a near-miss aud (our tag as a prefix)", async (k) => mint(k, { aud: [`${AUD}x`] })],
    ["wrong iss", async (k) => mint(k, { iss: "https://evil.cloudflareaccess.com" })],
    ["iss as the team domain without https://", async (k) => mint(k, { iss: TEAM })],
    ["iss with http://", async (k) => mint(k, { iss: `http://${TEAM}` })],
    ["iss with a trailing slash", async (k) => mint(k, { iss: `https://${TEAM}/` })],
    ["expired (2 minutes ago, past the 60 s leeway)", async (k) => mint(k, { exp: now() - 120 })],
    ["exp missing", async (k) => mint(k, { exp: undefined })],
    ["nbf in the future (past the leeway)", async (k) => mint(k, { nbf: now() + 600 })],
    ["alg none", async (k) => mint(k, {}, { alg: "none" })],
    ["alg HS256", async (k) => mint(k, {}, { alg: "HS256" })],
    ["alg RS512", async (k) => mint(k, {}, { alg: "RS512" })],
    ["alg missing", async (k) => mint(k, {}, { alg: undefined })],
    ["kid missing", async (k) => mint(k, {}, { kid: undefined })],
  ])("%s → 403, X-Robots-Tag, next() not called", async (_label, make) => {
    const { key, fetchCerts } = await setup();
    const other = await makeKey("k-other");
    const jwt = await make(key, other);
    const { res, next } = stagingCall(withJwt(`${H}/login`, jwt), fetchCerts);
    await expectForbidden(await res, next);
  });

  it("alg none with an empty signature → 403", async () => {
    const { key, fetchCerts } = await setup();
    const [, body] = (await mint(key)).split(".");
    const head = btoa(JSON.stringify({ alg: "none", kid: "k-main" })).replace(/=+$/, "");
    const { res, next } = stagingCall(withJwt(`${H}/login`, `${head}.${body}.`), fetchCerts);
    await expectForbidden(await res, next);
  });

  it("a key only in public_cert / public_certs (not in keys) → 403", async () => {
    const listed = await makeKey("k-listed");
    const hidden = await makeKey("k-hidden");
    const fetchCerts = certsFetcher([listed], [hidden]);
    const { res, next } = stagingCall(withJwt(`${H}/login`, await mint(hidden)), fetchCerts);
    await expectForbidden(await res, next);
  });

  it("a certs fetch failure → 403", async () => {
    const key = await makeKey("k-main");
    const fetchCerts = vi.fn(async () => {
      throw new Error("network down");
    });
    const { res, next } = stagingCall(withJwt(`${H}/login`, await mint(key)), fetchCerts);
    await expectForbidden(await res, next);
  });

  it("an unknown kid: one refetch on a warm cache, then 403", async () => {
    const { key, fetchCerts } = await setup();
    // Warm the cache with a valid token.
    expect((await stagingCall(withJwt(`${H}/login`, await mint(key)), fetchCerts).res).status).toBe(200);
    expect(fetchCerts).toHaveBeenCalledTimes(1);
    const stranger = await makeKey("k-unknown");
    const { res, next } = stagingCall(withJwt(`${H}/login`, await mint(stranger)), fetchCerts);
    await expectForbidden(await res, next);
    expect(fetchCerts).toHaveBeenCalledTimes(2);
  });

  it("an unknown kid on a cold cache: one fetch, not two, then 403", async () => {
    const { fetchCerts } = await setup();
    const stranger = await makeKey("k-unknown");
    const { res, next } = stagingCall(withJwt(`${H}/login`, await mint(stranger)), fetchCerts);
    await expectForbidden(await res, next);
    expect(fetchCerts).toHaveBeenCalledTimes(1);
  });

  it("the certs are fetched from the team domain over https", async () => {
    const { key, fetchCerts } = await setup();
    await stagingCall(withJwt(`${H}/login`, await mint(key)), fetchCerts).res;
    expect(fetchCerts).toHaveBeenCalledWith(`https://${TEAM}/cdn-cgi/access/certs`);
  });
});

describe("T2 which paths need the JWT on staging (A23, D17)", () => {
  /** No header, and a verifier that would refuse: a pass means the bypass, a 403 means the check ran. */
  async function noJwt(path: string, init?: RequestInit) {
    const next = nextSpy();
    const verify = vi.fn(async () => false);
    const res = await withAppEnv(new Request(`${H}${path}`, init), STAGING, next, verify);
    return { res, next, verify };
  }

  it("ACCESS_BYPASS_PATHS is the §3.7 list (T9 pins it in full)", () => {
    expect([...ACCESS_BYPASS_PATHS]).toContain("/mcp");
    expect(ACCESS_BYPASS_PATHS).toHaveLength(7);
  });

  it.each([
    ["GET", "/mcp"],
    ["POST", "/mcp"],
    ["GET", "/mcp/x"],
    ["GET", "/.well-known/oauth-protected-resource/mcp"],
    ["GET", "/.well-known/oauth-authorization-server/api/auth"],
    ["GET", "/.well-known/a/b"],
    ["POST", "/api/auth/oauth2/token"],
    ["POST", "/api/auth/oauth2/register"],
    ["POST", "/api/auth/oauth2/revoke"],
    ["GET", "/api/auth/jwks"],
    ["POST", "/robots.txt"],
    ["GET", "/robots.txt/x"],
    // Query strings do not change the path decision.
    ["GET", "/mcp?next=/login"],
  ])("%s %s passes with no header and never calls verify", async (method, path) => {
    const { res, next, verify } = await noJwt(path, { method });
    expect(res.status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
    expect(verify).not.toHaveBeenCalled();
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it.each([
    // Page loads and React Router data URLs.
    ["GET", "/"],
    ["GET", "/login"],
    ["GET", "/signup"],
    ["GET", "/locations"],
    ["GET", "/locations.data"],
    ["GET", "/_.data"],
    ["GET", "/login.data"],
    ["POST", "/locations"],
    // Browser legs of auth, kept behind Access (§3.7).
    ["GET", "/api/auth/get-session"],
    ["POST", "/api/auth/sign-in/email"],
    ["POST", "/api/auth/sign-up/email"],
    ["GET", "/api/auth/oauth2/authorize?client_id=x"],
    ["GET", "/api/auth/oauth2/userinfo"],
    ["GET", "/api/auth/mcp/get-session"],
    ["GET", "/oauth/consent"],
    // An image route.
    ["GET", "/images/u1/photo.webp"],
    // Near misses of the bypass list.
    ["GET", "/mcpx"],
    ["GET", "/mcp-tools"],
    ["GET", "/MCP"],
    ["GET", "/.well-knownx"],
    ["GET", "/.well-known-x/a"],
    ["GET", "/robots.txtx"],
    ["GET", "/robots.txt.bak"],
    ["GET", "/api/auth/oauth2/tokenx"],
    ["GET", "/api/auth/jwksx"],
    ["GET", "/api/auth/jwks.json"],
    ["GET", "//mcp"],
    // A bypass path in the query string only.
    ["GET", "/login?next=/mcp"],
  ])("%s %s without a JWT → 403 and next() not called", async (method, path) => {
    const { res, next, verify } = await noJwt(path, { method });
    await expectForbidden(res, next);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  // P32: workerd's URL parser resolves backslashes and percent-encoded dot segments before the decision.
  it.each([
    ["/mcp\\..\\signup", "/signup"],
    ["/mcp\\..\\login", "/login"],
    ["/.well-known/%2e%2e/signup", "/signup"],
    ["/.well-known/%2e%2e/login", "/login"],
    ["/robots.txt/.%2e/login", "/login"],
    ["/mcp/../login", "/login"],
    ["/mcp/%2E%2E/login", "/login"],
  ])("P32: %s parses to %s in workerd and needs the JWT", async (raw, parsed) => {
    expect(new URL(`${H}${raw}`).pathname).toBe(parsed);
    const { res, next } = await noJwt(raw);
    await expectForbidden(res, next);
  });

  it("near miss for P32: an encoded slash is no separator, so /mcp%2f..%2flogin is one segment `mcp%2f..%2flogin` and needs the JWT", async () => {
    expect(new URL(`${H}/mcp%2f..%2flogin`).pathname).toBe("/mcp%2f..%2flogin");
    const { res, next } = await noJwt("/mcp%2f..%2flogin");
    await expectForbidden(res, next);
  });

  it("a valid JWT opens a non-bypass path (the same requests as above, with the header)", async () => {
    const key = await makeKey("k-main");
    const fetchCerts = certsFetcher([key]);
    const jwt = await mint(key);
    for (const path of ["/", "/locations.data", "/_.data", "/api/auth/get-session", "/oauth/consent", "/mcpx", "/mcp\\..\\login"]) {
      const { res, next } = stagingCall(withJwt(`${H}${path}`, jwt), fetchCerts);
      expect((await res).status, path).toBe(200);
      expect(next, path).toHaveBeenCalledTimes(1);
    }
  });
});
