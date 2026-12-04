/**
 * Bug found in step 5 (plan docs/plans/studio-staging.md §3.4, D17) while bringing up the e2e/staging harness:
 * on a staging-mode server every request outside the bypass list got 403, a valid Access token included, and the
 * Access stub's certs endpoint was never called.
 *
 * Root cause, probed in workerd (vite plugin 1.70.2 and wrangler dev 4.170.0, a scratch Worker): workerd's fetch
 * rejects `redirect: "error"` before any network I/O:
 *   TypeError: Invalid redirect value, must be one of "follow" or "manual" ("error" won't be implemented since it
 *   does not make sense at the edge; use "manual" and check the response status code).
 * fetchAccessCerts passes `redirect: "error"`, so it always throws, verifyAccessJwt always returns false, and
 * deployed staging would answer 403 on every app page (fail closed, R18). The tests in access-jwt.test.ts replace
 * fetch with a stub that ignores its options, so they could not see it.
 *
 * Here the fetch spy first builds a real workerd Request from the same arguments, so an option workerd refuses
 * fails the test exactly as the runtime would. No network: the spy answers itself.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAccessCerts, verifyAccessJwt } from "~/server/access-jwt";

const URL_ = "https://unit-fetch.cloudflareaccess.com/cdn-cgi/access/certs";

afterEach(() => vi.restoreAllMocks());

/** Validates (url, init) the way workerd's fetch does, then answers with `answer`. */
function spyFetch(answer: () => Response) {
  const seen: Request[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    seen.push(new Request(input as RequestInfo, init));
    return answer();
  });
  return seen;
}

describe("fetchAccessCerts request options in workerd", () => {
  it("workerd itself refuses redirect: \"error\" (the probe this file rests on)", () => {
    expect(() => new Request(URL_, { redirect: "error" })).toThrow(/Invalid redirect value/);
  });

  it("uses fetch options workerd accepts, so a good certs document is returned", async () => {
    spyFetch(() => Response.json({ keys: [] }));
    await expect(fetchAccessCerts(URL_)).resolves.toEqual({ keys: [] });
  });

  it("does not follow a redirect: a 302 from the certs host is refused, and no second request is made", async () => {
    const seen = spyFetch(() => new Response(null, { status: 302, headers: { Location: "https://evil.example.test/certs" } }));
    await expect(fetchAccessCerts(URL_)).rejects.toThrow();
    expect(seen).toHaveLength(1);
    expect(seen[0].redirect).toBe("manual");
  });

  it("verifyAccessJwt with the default fetcher reaches the certs fetch (it is called once)", async () => {
    const calls = spyFetch(() => Response.json({ keys: [] }));
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const jwt = `${b64({ alg: "RS256", kid: "k-unknown", typ: "JWT" })}.${b64({
      aud: ["aud-fetch"],
      iss: "https://unit-fetch.cloudflareaccess.com",
      exp: now + 600,
      nbf: now,
    })}.AAAA`;
    const access = { teamDomain: "unit-fetch.cloudflareaccess.com", aud: "aud-fetch" };
    const req = new Request("https://preview.example.test/", { headers: { "Cf-Access-Jwt-Assertion": jwt } });
    // The kid is in no document, so the answer is false either way; what matters is that the fetch was made.
    expect(await verifyAccessJwt(req, access)).toBe(false);
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(calls[0].url).toBe(URL_);
  });
});
