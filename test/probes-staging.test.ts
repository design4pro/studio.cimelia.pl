/**
 * T6, the probes that run inside workerd (plan docs/plans/studio-staging.md §6.1, §6.2, §7.1). Each `describe`
 * names its probe ID. The shell probes live in e2e/staging/probes/ (p3-vitest-env.sh, p46-headers.sh,
 * p47-place.sh) and run outside studio/ (§6.2); the coverage file e2e/studio-staging.coverage.md lists which
 * probes are still to be written as tests.
 *
 * P32 (workerd's URL parser resolves `\` and `%2e%2e` before the bypass decision) is pinned in test/app-env.test.ts.
 */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("P3: the test config is the top level of wrangler.jsonc (vitest.config.ts environment \"\")", () => {
  // e2e/staging/probes/p3-vitest-env.sh runs this test with CLOUDFLARE_ENV=staging exported: with the pin it passes;
  // in a control copy without the pin it must fail (that is what P3 found before the pin).
  it("APP_ENV is production and no Access var is bound, whatever CLOUDFLARE_ENV says", () => {
    const vars = env as unknown as Record<string, unknown>;
    expect(vars.APP_ENV).toBe("production");
    expect(vars.ACCESS_TEAM_DOMAIN).toBeUndefined();
    expect(vars.ACCESS_AUD).toBeUndefined();
  });

  it("the vitest.config.ts test bindings still apply on top of it", () => {
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:5173");
  });
});

describe("P8: new Response(res.body, res) keeps the status, Location, a streamed body and both Set-Cookie", () => {
  it("a 308 with Location and two Set-Cookie, and a streamed body", async () => {
    const headers = new Headers({ Location: "https://studio.cimelia.pl/x" });
    headers.append("Set-Cookie", "a=1; Path=/");
    headers.append("Set-Cookie", "b=2; Path=/");
    const moved = new Response(null, { status: 308, headers });
    const copy = new Response(moved.body, moved);
    copy.headers.set("X-Robots-Tag", "noindex, nofollow");
    expect(copy.status).toBe(308);
    expect(copy.headers.get("location")).toBe("https://studio.cimelia.pl/x");
    expect(copy.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"]);
    // The original is not changed by the copy's header write.
    expect(moved.headers.get("x-robots-tag")).toBeNull();

    const chunks = ["x".repeat(70_000), "y".repeat(70_000)];
    const streamed = new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
          c.close();
        },
      }),
      { status: 201, statusText: "Created" },
    );
    const copy2 = new Response(streamed.body, streamed);
    expect(copy2.status).toBe(201);
    expect(copy2.statusText).toBe("Created");
    expect(await copy2.text()).toBe(chunks.join(""));
  });
});
