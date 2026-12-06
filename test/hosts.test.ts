/**
 * Host config and the host redirect (plan docs/plans/studio-domain-switch.md §3.2, tests T1–T3 in §6.1).
 * Pure functions, run in workerd so `new URL(request.url)` behaves as in production (U14).
 */
import { describe, expect, it } from "vitest";
import { type HostConfig, HostConfigError, hostRedirect, parseHostConfig } from "~/server/hosts";

const INVENTORY = "https://inventory.cimelia.pl";
const STUDIO = "https://studio.cimelia.pl";
const WORKERS_DEV = "cimelia-inventory.design4pro.workers.dev";

const DEPLOY_A = { BETTER_AUTH_URL: INVENTORY, AUTH_EXTRA_ORIGINS: STUDIO, REDIRECT_HOSTS: "" };
const DEPLOY_B = { BETTER_AUTH_URL: STUDIO, AUTH_EXTRA_ORIGINS: "", REDIRECT_HOSTS: `inventory.cimelia.pl,${WORKERS_DEV}` };

describe("T1 parseHostConfig: accepted values", () => {
  it("Deploy A: canonical inventory, studio trusted, nothing redirected", () => {
    expect(parseHostConfig(DEPLOY_A)).toEqual({
      canonicalOrigin: INVENTORY,
      extraTrustedOrigins: [STUDIO],
      redirectHosts: [],
    });
  });

  it("Deploy B: canonical studio, nothing extra trusted, inventory and workers.dev redirected", () => {
    expect(parseHostConfig(DEPLOY_B)).toEqual({
      canonicalOrigin: STUDIO,
      extraTrustedOrigins: [],
      redirectHosts: ["inventory.cimelia.pl", WORKERS_DEV],
    });
  });

  it("local dev: http on localhost with a port is a valid canonical origin; the lists may be missing", () => {
    expect(parseHostConfig({ BETTER_AUTH_URL: "http://localhost:5173" })).toEqual({
      canonicalOrigin: "http://localhost:5173",
      extraTrustedOrigins: [],
      redirectHosts: [],
    });
  });

  it("a trailing slash on the canonical value is dropped", () => {
    expect(parseHostConfig({ BETTER_AUTH_URL: `${STUDIO}/` }).canonicalOrigin).toBe(STUDIO);
  });

  it("empty and whitespace-only lists give empty arrays", () => {
    const cfg = parseHostConfig({ BETTER_AUTH_URL: STUDIO, AUTH_EXTRA_ORIGINS: " , ,", REDIRECT_HOSTS: "  " });
    expect(cfg.extraTrustedOrigins).toEqual([]);
    expect(cfg.redirectHosts).toEqual([]);
  });

  it("entries are trimmed; duplicates are dropped; redirect hosts are lower-cased", () => {
    const cfg = parseHostConfig({
      BETTER_AUTH_URL: STUDIO,
      AUTH_EXTRA_ORIGINS: ` https://a.example.test , https://a.example.test,https://b.example.test`,
      REDIRECT_HOSTS: " Inventory.Cimelia.PL ,inventory.cimelia.pl ",
    });
    expect(cfg.extraTrustedOrigins).toEqual(["https://a.example.test", "https://b.example.test"]);
    expect(cfg.redirectHosts).toEqual(["inventory.cimelia.pl"]);
  });

  it("an extra origin equal to the canonical one is dropped", () => {
    expect(parseHostConfig({ BETTER_AUTH_URL: STUDIO, AUTH_EXTRA_ORIGINS: STUDIO }).extraTrustedOrigins).toEqual([]);
  });
});

describe("T1 parseHostConfig: refused values (fail closed)", () => {
  it.each([
    ["a path", `${STUDIO}/app`],
    ["a query", `${STUDIO}/?x=1`],
    ["an empty query", `${STUDIO}?`],
    ["a hash", `${STUDIO}/#x`],
    ["credentials", "https://user:pw@studio.cimelia.pl"],
    ["http on a non-loopback host", "http://studio.cimelia.pl"],
    ["http on a localhost look-alike", "http://localhost.evil.test:5173"],
    ["a wildcard", "https://*.cimelia.pl"],
    ["another scheme", "ftp://studio.cimelia.pl"],
    ["not a URL", "studio.cimelia.pl"],
    ["empty", ""],
  ])("canonical with %s: %s", (_why, value) => {
    expect(() => parseHostConfig({ BETTER_AUTH_URL: value })).toThrow(HostConfigError);
  });

  it.each([
    ["http", "http://studio.cimelia.pl"],
    ["http on localhost (https only for extras)", "http://localhost:5173"],
    ["a path", `${STUDIO}/x`],
    ["a trailing slash", `${STUDIO}/`],
    ["a wildcard", "https://*.cimelia.pl"],
    ["a bare wildcard", "*"],
    ["credentials", "https://user@studio.cimelia.pl"],
    ["not a URL", "studio.cimelia.pl"],
    ["a query", `${STUDIO}?x=1`],
    ["upper case (not its own origin)", "https://Studio.cimelia.pl"],
    ["the default port spelled out", "https://studio.cimelia.pl:443"],
  ])("extra origin with %s: %s", (_why, value) => {
    expect(() => parseHostConfig({ BETTER_AUTH_URL: INVENTORY, AUTH_EXTRA_ORIGINS: value })).toThrow(HostConfigError);
  });

  it("one bad extra origin among good ones still throws", () => {
    expect(() => parseHostConfig({ BETTER_AUTH_URL: INVENTORY, AUTH_EXTRA_ORIGINS: `${STUDIO},https://*.cimelia.pl` })).toThrow(
      HostConfigError,
    );
  });

  it.each([
    ["a scheme", "https://inventory.cimelia.pl"],
    ["a port", "inventory.cimelia.pl:443"],
    ["a path", "inventory.cimelia.pl/x"],
    ["a wildcard", "*.cimelia.pl"],
    ["an @", "user@inventory.cimelia.pl"],
    ["a space inside", "inventory .cimelia.pl"],
    ["an empty label", "inventory..cimelia.pl"],
  ])("redirect host with %s: %s", (_why, value) => {
    expect(() => parseHostConfig({ BETTER_AUTH_URL: STUDIO, REDIRECT_HOSTS: value })).toThrow(HostConfigError);
  });

  it.each(["studio.cimelia.pl", "STUDIO.Cimelia.pl"])("redirect host equal to the canonical host (%s) would loop", (value) => {
    expect(() => parseHostConfig({ BETTER_AUTH_URL: STUDIO, REDIRECT_HOSTS: `inventory.cimelia.pl,${value}` })).toThrow(HostConfigError);
  });

  it("redirect host equal to a local canonical host (localhost) would loop", () => {
    expect(() => parseHostConfig({ BETTER_AUTH_URL: "http://localhost:5173", REDIRECT_HOSTS: "localhost" })).toThrow(HostConfigError);
  });
});

// ---------------------------------------------------------------------------------------------
const B = parseHostConfig(DEPLOY_B);

/** A body stream that counts the bytes anyone pulls from it (as in test/body-limit.test.ts). */
function meteredBody(text: string) {
  const bytes = new TextEncoder().encode(text);
  const meter = { pulled: 0 };
  let sent = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent) return controller.close();
        sent = true;
        meter.pulled += bytes.byteLength;
        controller.enqueue(bytes);
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, meter, length: bytes.byteLength };
}

function expectRedirect(res: Response | null, location: string) {
  expect(res).not.toBeNull();
  expect(res!.status).toBe(308);
  expect(res!.headers.get("location")).toBe(location);
  expect(res!.headers.get("cache-control")).toBe("max-age=86400");
  expect(res!.body).toBeNull();
}

describe("T2 hostRedirect: listed hosts get a 308 to the same path and query on the canonical origin", () => {
  it.each([
    ["GET", "/", `${STUDIO}/`],
    ["GET", "/items/abc?x=1&y=%20z", `${STUDIO}/items/abc?x=1&y=%20z`],
    ["GET", "/designs/1.data", `${STUDIO}/designs/1.data`],
    ["GET", "/images/k", `${STUDIO}/images/k`],
    ["GET", "/login?next=%2Fitems%2Fx", `${STUDIO}/login?next=%2Fitems%2Fx`],
    ["HEAD", "/items", `${STUDIO}/items`],
    ["OPTIONS", "/mcp", `${STUDIO}/mcp`],
    ["DELETE", "/mcp", `${STUDIO}/mcp`],
    ["PUT", "/x", `${STUDIO}/x`],
    ["GET", "/.well-known/oauth-authorization-server/api/auth", `${STUDIO}/.well-known/oauth-authorization-server/api/auth`],
  ])("%s %s → 308 %s", (method, path, location) => {
    expectRedirect(hostRedirect(new Request(`${INVENTORY}${path}`, { method }), B), location);
  });

  it("the workers.dev host is redirected too (Deploy B)", () => {
    expectRedirect(hostRedirect(new Request(`https://${WORKERS_DEV}/items/x?a=1`), B), `${STUDIO}/items/x?a=1`);
  });

  it.each(["POST", "PUT", "DELETE"])("%s /mcp with a body → 308; the body is never read", (method) => {
    const body = meteredBody(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    const request = new Request(`${INVENTORY}/mcp`, {
      method,
      body: body.stream,
      headers: { "content-type": "application/json", "content-length": String(body.length) },
    });
    expectRedirect(hostRedirect(request, B), `${STUDIO}/mcp`);
    expect(body.meter.pulled).toBe(0);
    expect(request.bodyUsed).toBe(false);
  });

  it("an upper-case host in the request URL matches", () => {
    expectRedirect(hostRedirect(new Request("https://INVENTORY.Cimelia.PL/x"), B), `${STUDIO}/x`);
  });

  it("a listed host with one trailing dot matches", () => {
    expectRedirect(hostRedirect(new Request("https://inventory.cimelia.pl./x?q=1"), B), `${STUDIO}/x?q=1`);
  });
});

describe("T3 hostRedirect near misses: the Location never leaves the canonical origin", () => {
  it.each(["//evil.example/x", "/\\evil.example", "/%2F%2Fevil.example", "/@evil.example", "/..//evil.example", "/%5Cevil.example"])(
    "path %s",
    (path) => {
      const res = hostRedirect(new Request(`${INVENTORY}${path}`), B);
      expect(res?.status).toBe(308);
      const location = res!.headers.get("location")!;
      expect(location.startsWith(`${STUDIO}/`)).toBe(true);
      expect(new URL(location).host).toBe("studio.cimelia.pl");
      expect(new URL(location).origin).toBe(STUDIO);
    },
  );

  it("a Host header naming another host changes nothing: only the request URL's host is matched", () => {
    const viaHeader = new Request(`${STUDIO}/x`, { headers: { host: "inventory.cimelia.pl" } });
    expect(hostRedirect(viaHeader, B)).toBeNull();
    const target = hostRedirect(
      new Request(`${INVENTORY}/x`, { headers: { host: "evil.example", "x-forwarded-host": "evil.example" } }),
      B,
    );
    expect(target!.headers.get("location")).toBe(`${STUDIO}/x`);
  });

  it.each([
    "https://inventory.cimelia.pl.evil.test/x",
    "https://xinventory.cimelia.pl/x",
    "https://evil-inventory.cimelia.pl/x",
    "https://cimelia.pl/x",
    "https://inventory.cimelia.pl../x",
    "https://studio.cimelia.pl/x",
    "https://studio.cimelia.pl./x",
    "http://localhost:5173/x",
    "http://127.0.0.1:5173/x",
  ])("host not redirected: %s", (url) => {
    expect(hostRedirect(new Request(url), B)).toBeNull();
  });

  it("Deploy A redirects nothing", () => {
    const a = parseHostConfig(DEPLOY_A);
    for (const url of [`${INVENTORY}/`, `${STUDIO}/`, `https://${WORKERS_DEV}/`]) expect(hostRedirect(new Request(url), a)).toBeNull();
  });

  it("the canonical host is never redirected, even when a hand-built config lists it", () => {
    const loop: HostConfig = {
      canonicalOrigin: STUDIO,
      extraTrustedOrigins: [],
      redirectHosts: ["studio.cimelia.pl", "inventory.cimelia.pl"],
    };
    expect(hostRedirect(new Request(`${STUDIO}/x`), loop)).toBeNull();
    expect(hostRedirect(new Request("https://studio.cimelia.pl./x"), loop)).toBeNull();
    expect(hostRedirect(new Request("https://STUDIO.cimelia.pl/x"), loop)).toBeNull();
    expect(hostRedirect(new Request(`${INVENTORY}/x`), loop)?.status).toBe(308);
  });
});
