import { afterEach, describe, expect, it, vi } from "vitest";
import { assertImportableUrl, ImportError, importFromUrl, safeFetch } from "~/server/import";
import { readCapped } from "~/server/import/url-guard";
import { ImageError, storeRemoteImage } from "~/server/images";
import noProductPage from "./fixtures/royal-stone-noproduct.html?raw";
import royalStoneProduct from "./fixtures/royal-stone-toho-round-8-0-cobalt.html?raw";

/**
 * SSRF guard for shop-URL import. The guard must refuse any URL whose host is
 * loopback, private, link-local, CGNAT, unspecified or otherwise internal, in
 * every spelling the WHATWG URL parser accepts, and redirects must not be a
 * way around it.
 */

describe("assertImportableUrl allows shop links by domain name", () => {
  it.each([
    [
      "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html",
      "royal-stone.pl",
    ],
    ["https://cdn.royal-stone.pl/img/p/24581.jpg", "cdn.royal-stone.pl"],
    ["http://shop.example/product.html", "shop.example"],
    ["https://ROYAL-STONE.PL/x", "royal-stone.pl"],
    ["https://localhost-shop.pl/x", "localhost-shop.pl"], // contains "localhost" but is not localhost
  ])("allows %s", (url, hostname) => {
    expect(assertImportableUrl(url).hostname).toBe(hostname);
  });
});

// Decision (review loop 1): a shop is always reached by name, so every IP-literal host is
// refused, public or not. These were "allowed" before the decision.
describe("assertImportableUrl blocks every IP-literal host, public ones included", () => {
  it.each([
    ["public IPv4", "http://93.184.216.34/product.html"],
    ["just below 172.16.0.0/12", "https://172.15.0.1/x"],
    ["just above 172.16.0.0/12", "https://172.32.0.1/x"],
    ["just below 100.64.0.0/10", "https://100.63.255.255/x"],
    ["above CGNAT", "http://100.128.0.1/"],
    ["public DNS v4", "http://8.8.8.8/"],
    ["public IPv6", "https://[2606:4700::1111]/x"],
    ["public IPv6 (short)", "https://[2606:4700::1]/"],
    ["IPv4-mapped public", "http://[::ffff:8.8.8.8]/"],
    ["6to4 wrapping 127.0.0.1", "http://[2002:7f00:1::]/"],
    ["NAT64 local-use prefix wrapping 10.0.0.1", "http://[64:ff9b:1::a00:1]/"],
    ["NAT64 well-known wrapping public", "http://[64:ff9b::808:808]/"],
    ["decimal public IPv4", "http://1572395042/"], // 93.184.216.34
  ])("blocks %s (%s)", (_label, url) => {
    expect(() => assertImportableUrl(url)).toThrow(ImportError);
  });
});

describe("assertImportableUrl rejects bad input", () => {
  it.each(["ftp://royal-stone.pl/", "not a url", "file:///etc/passwd", "javascript:alert(1)"])("rejects %s", (url) => {
    expect(() => assertImportableUrl(url)).toThrow(ImportError);
  });
});

/** If workerd ever stops normalising numeric hosts, these fail before the guard silently weakens. */
describe("URL parser pins", () => {
  it("normalises a decimal host to dotted IPv4", () => {
    expect(new URL("http://2130706433/").hostname).toBe("127.0.0.1");
  });
  it("normalises hex and octal hosts to dotted IPv4", () => {
    expect(new URL("http://0x7f.1/").hostname).toBe("127.0.0.1");
    expect(new URL("http://0177.0.0.1/").hostname).toBe("127.0.0.1");
  });
  it("writes IPv4-mapped IPv6 in hex", () => {
    expect(new URL("http://[::ffff:127.0.0.1]/").hostname).toBe("[::ffff:7f00:1]");
  });
});

describe("assertImportableUrl blocks internal addresses", () => {
  // Already blocked today: kept as regression cover for the rewrite.
  it.each([
    "http://localhost/",
    "http://127.0.0.1/",
    "http://10.0.0.1/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
  ])("blocks %s", (url) => {
    expect(() => assertImportableUrl(url)).toThrow(ImportError);
  });

  // Gaps from the planner review.
  it.each([
    ["172.16.0.0/12", "http://172.20.1.1/"],
    ["172.16.0.0/12 lower edge", "http://172.16.0.1/"],
    ["172.16.0.0/12 upper edge", "http://172.31.255.255/"],
    ["unspecified 0.0.0.0", "http://0.0.0.0/"],
    ["0.0.0.0/8", "http://0.1.2.3/"],
    ["CGNAT 100.64.0.0/10", "http://100.64.0.1/"],
    ["CGNAT upper edge", "http://100.127.255.255/"],
    ["IPv6 ULA fc00::/7", "http://[fd00::1]/"],
    ["IPv6 ULA fc00::", "http://[fc00::1]/"],
    ["IPv6 link-local fe80::/10", "http://[fe80::1]/"],
    ["IPv6 unspecified", "http://[::]/"],
    ["IPv4-mapped loopback (dotted)", "http://[::ffff:127.0.0.1]/"],
    ["IPv4-mapped loopback (hex)", "http://[::ffff:7f00:1]/"],
    ["IPv4-mapped private", "http://[::ffff:10.0.0.1]/"],
    ["decimal loopback", "http://2130706433/"],
    ["hex-octet loopback", "http://0x7f.1/"],
    ["octal loopback", "http://0177.0.0.1/"],
    ["*.localhost", "http://foo.localhost/"],
    ["localhost with trailing dot", "http://localhost./"],
  ])("blocks %s (%s)", (_label, url) => {
    expect(() => assertImportableUrl(url)).toThrow(ImportError);
  });
});

/**
 * Fake network that behaves like the runtime's fetch: with redirect "follow"
 * (the default) it follows Location itself, with "manual" it hands back the 3xx.
 */
function fakeNetwork(routes: Record<string, () => Response>) {
  const requested: string[] = [];
  const handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input.toString()).toString();
    requested.push(url);
    const route = routes[url];
    if (!route) return new Response("not found", { status: 404 });
    const res = route();
    const location = res.headers.get("location");
    const redirectMode = init?.redirect ?? (input instanceof Request ? input.redirect : "follow");
    if (res.status >= 300 && res.status < 400 && location && redirectMode === "follow") {
      return handle(new URL(location, url), init);
    }
    return res;
  };
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(handle as typeof fetch);
  return { requested, spy };
}

const PUBLIC_PAGE = "https://shop.example/product.html";
const PUBLIC_IMAGE = "https://shop.example/img/bead.jpg";
const PRIVATE = "http://127.0.0.1/";

const productHtml = `<html><head>
  <meta property="og:title" content="Miyuki Delica 11/0 DB-0010 Black 5g">
</head><body></body></html>`;

describe("redirects are re-checked by the guard", () => {
  afterEach(() => vi.restoreAllMocks());

  it("importFromUrl rejects a public page that redirects to a private address and never fetches it", async () => {
    const { requested } = fakeNetwork({
      [PUBLIC_PAGE]: () => new Response(null, { status: 302, headers: { Location: PRIVATE } }),
      [PRIVATE]: () => new Response(productHtml, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    });

    await expect(importFromUrl(PUBLIC_PAGE)).rejects.toBeInstanceOf(ImportError);
    expect(requested).toEqual([PUBLIC_PAGE]);
  });

  it("importFromUrl still imports a page that redirects to another public page", async () => {
    const target = "https://shop.example/product-canonical.html";
    const { requested } = fakeNetwork({
      [PUBLIC_PAGE]: () => new Response(null, { status: 301, headers: { Location: target } }),
      [target]: () => new Response(productHtml, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    });

    const product = await importFromUrl(PUBLIC_PAGE);
    expect(product.name).toBe("Miyuki Delica 11/0 DB-0010 Black 5g");
    expect(requested).toEqual([PUBLIC_PAGE, target]);
  });

  it("storeRemoteImage rejects an image URL that redirects to a private address and never fetches it", async () => {
    const { requested } = fakeNetwork({
      [PUBLIC_IMAGE]: () => new Response(null, { status: 302, headers: { Location: PRIVATE } }),
      [PRIVATE]: () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { "content-type": "image/jpeg" } }),
    });

    await expect(storeRemoteImage("user-a", PUBLIC_IMAGE)).rejects.toBeInstanceOf(ImageError);
    expect(requested).toEqual([PUBLIC_IMAGE]);
  });
});

/** Records every request the code under test sends: URL, method and redirect mode. */
function recordingNetwork(routes: Record<string, () => Response>) {
  const calls: Array<{ url: string; method: string | undefined; redirect: string | undefined }> = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation((async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : input.toString()).toString();
    calls.push({ url, method: init?.method ?? req?.method, redirect: init?.redirect ?? req?.redirect });
    const route = routes[url];
    return route ? route() : new Response("not found", { status: 404 });
  }) as typeof fetch);
  return { calls, spy };
}

const ok =
  (body = "ok") =>
  () =>
    new Response(body, { status: 200, headers: { "content-type": "text/html" } });
const redirectTo =
  (location: string, status = 302) =>
  () =>
    new Response(null, { status, headers: { Location: location } });

describe("safeFetch follows redirects by hand", () => {
  afterEach(() => vi.restoreAllMocks());
  const A = "https://shop.example/a";
  const B = "https://shop.example/b";
  const C = "https://shop.example/c";
  const D = "https://shop.example/d";
  const E = "https://shop.example/e";

  it("returns a 200 straight away with one request", async () => {
    const { calls } = recordingNetwork({ [A]: ok() });
    const { response, url } = await safeFetch(A);
    expect(response.status).toBe(200);
    expect(url.toString()).toBe(A);
    expect(calls).toHaveLength(1);
  });

  it("always sends method GET and redirect manual, whatever init says", async () => {
    const { calls } = recordingNetwork({ [A]: redirectTo(B), [B]: ok() });
    // A caller passing POST must not be able to turn safeFetch into a POST or into "follow".
    await safeFetch(A, { method: "POST", redirect: "follow" } as RequestInit);
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.method?.toUpperCase()).toBe("GET");
      expect(call.redirect).toBe("manual");
    }
  });

  it("follows 3 redirects and returns the final response and URL (4 requests)", async () => {
    const { calls } = recordingNetwork({ [A]: redirectTo(B, 301), [B]: redirectTo(C, 302), [C]: redirectTo(D, 307), [D]: ok("final") });
    const { response, url } = await safeFetch(A);
    expect(await response.text()).toBe("final");
    expect(url.toString()).toBe(D);
    expect(calls.map((c) => c.url)).toEqual([A, B, C, D]);
  });

  it("throws Too many redirects on the 4th redirect, after 4 requests", async () => {
    const { calls } = recordingNetwork({ [A]: redirectTo(B), [B]: redirectTo(C), [C]: redirectTo(D), [D]: redirectTo(E), [E]: ok() });
    const err = await safeFetch(A).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect((err as Error).message).toMatch(/too many redirects/i);
    expect(calls.map((c) => c.url)).toEqual([A, B, C, D]);
  });

  it("resolves a relative Location against the current URL", async () => {
    const start = "https://shop.example/catalog/item?id=1";
    const next = "https://shop.example/catalog/next";
    const { calls } = recordingNetwork({ [start]: redirectTo("next", 301), [next]: ok() });
    const { url } = await safeFetch(start);
    expect(url.toString()).toBe(next);
    expect(calls.map((c) => c.url)).toEqual([start, next]);
  });

  it("resolves a root-relative Location against the current hop, not the first URL", async () => {
    const other = "https://cdn.example/x";
    const final = "https://cdn.example/y";
    const { calls } = recordingNetwork({ [A]: redirectTo(other), [other]: redirectTo("/y"), [final]: ok() });
    const { url } = await safeFetch(A);
    expect(url.toString()).toBe(final);
    expect(calls.map((c) => c.url)).toEqual([A, other, final]);
  });

  it("throws ImportError on a 3xx without Location", async () => {
    const { calls } = recordingNetwork({ [A]: () => new Response(null, { status: 302 }) });
    await expect(safeFetch(A)).rejects.toBeInstanceOf(ImportError);
    expect(calls).toHaveLength(1);
  });

  it("refuses a redirect to an IPv4-mapped loopback and never requests it", async () => {
    const mapped = "http://[::ffff:7f00:1]/";
    const { calls } = recordingNetwork({ [A]: redirectTo(mapped, 307), [mapped]: ok() });
    await expect(safeFetch(A)).rejects.toBeInstanceOf(ImportError);
    expect(calls.map((c) => c.url)).toEqual([A]);
  });

  it("refuses a redirect to a public IP literal and never requests it", async () => {
    const ip = "http://93.184.216.34/";
    const { calls } = recordingNetwork({ [A]: redirectTo(ip), [ip]: ok() });
    await expect(safeFetch(A)).rejects.toBeInstanceOf(ImportError);
    expect(calls.map((c) => c.url)).toEqual([A]);
  });

  it("refuses a blocked start URL without any request", async () => {
    const { calls } = recordingNetwork({});
    await expect(safeFetch("http://127.0.0.1/")).rejects.toBeInstanceOf(ImportError);
    expect(calls).toHaveLength(0);
  });
});

const CHUNK = 64 * 1024;

/**
 * A body that keeps producing 64 KiB chunks up to `totalBytes` and records how much
 * was pulled and whether the reader cancelled it. highWaterMark 0: nothing is pulled
 * until someone reads.
 */
function meteredBody(totalBytes: number) {
  const meter = { pulled: 0, pulls: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        meter.pulls++;
        if (meter.pulled >= totalBytes) return controller.close();
        meter.pulled += CHUNK;
        controller.enqueue(new Uint8Array(CHUNK));
      },
      cancel() {
        meter.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, meter };
}

describe("readCapped limits how much of a body is read", () => {
  it("returns the bytes of a body under the cap", async () => {
    const buf = await readCapped(new Response(new Uint8Array([1, 2, 3, 4, 5])), 10);
    expect(new Uint8Array(buf)).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
  });

  it("accepts a body exactly at the cap", async () => {
    const buf = await readCapped(new Response(new Uint8Array(10)), 10);
    expect(buf.byteLength).toBe(10);
  });

  it("rejects an oversize Content-Length without reading the body", async () => {
    const { stream, meter } = meteredBody(10 * CHUNK);
    const res = new Response(stream, { headers: { "content-length": String(10 * CHUNK) } });
    expect(res.headers.get("content-length")).toBe(String(10 * CHUNK)); // runtime kept the header
    await expect(readCapped(res, CHUNK)).rejects.toBeInstanceOf(ImportError);
    expect(meter.pulled).toBe(0);
  });

  it("stops reading an oversize stream without Content-Length and cancels it", async () => {
    const { stream, meter } = meteredBody(64 * 1024 * 1024); // stands in for an endless body
    await expect(readCapped(new Response(stream), 4 * CHUNK)).rejects.toBeInstanceOf(ImportError);
    expect(meter.pulled).toBeLessThanOrEqual(6 * CHUNK);
    expect(meter.cancelled).toBe(true);
  });

  it("rejects a body one byte over the cap", async () => {
    await expect(readCapped(new Response(new Uint8Array(11)), 10)).rejects.toBeInstanceOf(ImportError);
  });
});

describe("callers cap the body", () => {
  afterEach(() => vi.restoreAllMocks());
  const PAGE_CAP = 3 * 1024 * 1024;
  const IMAGE_CAP = 5 * 1024 * 1024;

  it("importFromUrl rejects an oversize Content-Length with ImportError without reading", async () => {
    const { stream, meter } = meteredBody(64 * CHUNK);
    recordingNetwork({
      [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "text/html", "content-length": String(PAGE_CAP + 1) } }),
    });
    await expect(importFromUrl(PUBLIC_PAGE)).rejects.toBeInstanceOf(ImportError);
    expect(meter.pulled).toBe(0);
  });

  it("importFromUrl stops reading an endless page with ImportError and cancels it", async () => {
    const { stream, meter } = meteredBody(32 * 1024 * 1024);
    recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "text/html" } }) });
    await expect(importFromUrl(PUBLIC_PAGE)).rejects.toBeInstanceOf(ImportError);
    expect(meter.pulled).toBeLessThanOrEqual(PAGE_CAP + 2 * CHUNK);
    expect(meter.cancelled).toBe(true);
  });

  it("storeRemoteImage rejects an oversize Content-Length with ImageError without reading", async () => {
    const { stream, meter } = meteredBody(64 * CHUNK);
    recordingNetwork({
      [PUBLIC_IMAGE]: () => new Response(stream, { headers: { "content-type": "image/jpeg", "content-length": String(IMAGE_CAP + 1) } }),
    });
    await expect(storeRemoteImage("user-a", PUBLIC_IMAGE)).rejects.toBeInstanceOf(ImageError);
    expect(meter.pulled).toBe(0);
  });

  it("storeRemoteImage stops reading an endless image with ImageError and cancels it", async () => {
    const { stream, meter } = meteredBody(32 * 1024 * 1024);
    recordingNetwork({ [PUBLIC_IMAGE]: () => new Response(stream, { headers: { "content-type": "image/jpeg" } }) });
    await expect(storeRemoteImage("user-a", PUBLIC_IMAGE)).rejects.toBeInstanceOf(ImageError);
    expect(meter.pulled).toBeLessThanOrEqual(IMAGE_CAP + 2 * CHUNK);
    expect(meter.cancelled).toBe(true);
  });
});

// Review loop 3: rows from plan §5 acceptance 1–3 that were not yet covered.
describe("assertImportableUrl, plan §5 rows added in review loop 3", () => {
  it.each([
    ["all-zero shorthand", "http://0/"],
    ["two-part loopback", "http://127.1/"],
    ["loopback, one trailing dot", "http://127.0.0.1./"],
    ["loopback, two trailing dots", "http://127.0.0.1../"],
    ["localhost, two trailing dots", "http://localhost../"],
    ["LOCALHOST upper case", "http://LOCALHOST/"],
    ["nested *.localhost with trailing dot", "http://a.b.localhost./"],
  ])("blocks %s (%s)", (_label, url) => {
    expect(() => assertImportableUrl(url)).toThrow(ImportError);
  });

  it.each([
    ["http://royal-stone.pl/", "royal-stone.pl"],
    ["https://localhost.pl/", "localhost.pl"],
    ["https://my-localhost.example/", "my-localhost.example"],
    ["https://1password.com/", "1password.com"],
  ])("allows %s", (url, hostname) => {
    expect(assertImportableUrl(url).hostname).toBe(hostname);
  });

  it("accepts a URL object as well as a string", () => {
    const url = assertImportableUrl(new URL("https://royal-stone.pl/"));
    expect(url.hostname).toBe("royal-stone.pl");
  });

  it("rejects a URL object with a blocked host", () => {
    expect(() => assertImportableUrl(new URL("http://127.0.0.1/"))).toThrow(ImportError);
  });
});

describe("safeFetch, plan §6 cases added in review loop 3", () => {
  afterEach(() => vi.restoreAllMocks());

  it("resolves a protocol-relative Location (//other.example/x) to that host", async () => {
    const start = "https://shop.example/a";
    const target = "https://other.example/x";
    const { calls } = recordingNetwork({ [start]: redirectTo("//other.example/x"), [target]: ok() });
    const { url } = await safeFetch(start);
    expect(url.toString()).toBe(target);
    expect(calls.map((c) => c.url)).toEqual([start, target]);
  });

  it("refuses a protocol-relative Location to a blocked host and never requests it", async () => {
    const start = "https://shop.example/a";
    const { calls } = recordingNetwork({ [start]: redirectTo("//127.0.0.1/x") });
    await expect(safeFetch(start)).rejects.toBeInstanceOf(ImportError);
    expect(calls.map((c) => c.url)).toEqual([start]);
  });

  it("throws ImportError('Redirect without a location') for a 3xx without Location", async () => {
    recordingNetwork({ "https://shop.example/a": () => new Response(null, { status: 302 }) });
    const err = await safeFetch("https://shop.example/a").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect((err as Error).message).toBe("Redirect without a location");
  });

  it("passes a fetch TypeError through unchanged", async () => {
    const boom = new TypeError("Network connection lost.");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(boom);
    const err = await safeFetch("https://shop.example/a").catch((e: unknown) => e);
    expect(err).toBe(boom);
    expect(err).not.toBeInstanceOf(ImportError);
  });
});

describe("importFromUrl, plan §6 cases added in review loop 3", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sends a User-Agent that names +https://studio.cimelia.pl", async () => {
    const seen: Headers[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)));
      return new Response(productHtml, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    }) as typeof fetch);
    await importFromUrl(PUBLIC_PAGE);
    expect(seen).toHaveLength(1);
    expect(seen[0].get("user-agent")).toContain("+https://studio.cimelia.pl");
  });

  it("rejects an endless page with exactly 'The page is too large'", async () => {
    const { stream } = meteredBody(32 * 1024 * 1024);
    recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "text/html" } }) });
    const err = await importFromUrl(PUBLIC_PAGE).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect((err as Error).message).toBe("The page is too large");
  });

  it("rejects an oversize Content-Length page with exactly 'The page is too large'", async () => {
    const { stream } = meteredBody(64 * CHUNK);
    recordingNetwork({
      [PUBLIC_PAGE]: () =>
        new Response(stream, { headers: { "content-type": "text/html", "content-length": String(3 * 1024 * 1024 + 1) } }),
    });
    const err = await importFromUrl(PUBLIC_PAGE).catch((e: unknown) => e);
    expect((err as Error).message).toBe("The page is too large");
  });

  it("cancels the body of a non-ok page", async () => {
    const { stream, meter } = meteredBody(64 * CHUNK);
    recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { status: 500, headers: { "content-type": "text/html" } }) });
    await expect(importFromUrl(PUBLIC_PAGE)).rejects.toBeInstanceOf(ImportError);
    expect(meter.cancelled).toBe(true);
    expect(meter.pulled).toBe(0);
  });

  it("cancels the body of a non-HTML page", async () => {
    const { stream, meter } = meteredBody(64 * CHUNK);
    recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "application/pdf" } }) });
    await expect(importFromUrl(PUBLIC_PAGE)).rejects.toBeInstanceOf(ImportError);
    expect(meter.cancelled).toBe(true);
    expect(meter.pulled).toBe(0);
  });
});

// Hardening follow-up: hex/decimal IPv4 spellings followed by two or more dots are not
// IPv4 to the URL parser (it keeps them as a domain such as "0x7f.1.."), so the
// digits-and-dots rule does not catch them. A host that still contains ".." after
// parsing is never a real shop host and must be refused.
describe("assertImportableUrl blocks hosts that contain '..' after parsing", () => {
  it.each([
    ["hex-octet loopback, two trailing dots", "http://0x7f.1../"],
    ["hex loopback, two trailing dots", "http://0x7f000001../"],
    ["mixed decimal/hex, two trailing dots", "http://1.0x7f../"],
    ["hex-octet loopback, three trailing dots", "http://0x7f.1.../"],
    ["empty label inside a domain", "http://shop..example/"],
    ["empty label before a public suffix", "https://royal-stone..pl/x"],
  ])("blocks %s (%s)", (_label, url) => {
    expect(() => assertImportableUrl(url)).toThrow(ImportError);
  });

  it("pin: the parser keeps '..' in these hosts (so the guard sees it)", () => {
    // If this pin starts failing the parser changed; re-check the rows above.
    for (const raw of ["http://0x7f.1../", "http://0x7f000001../", "http://1.0x7f../", "http://shop..example/"]) {
      expect(new URL(raw).hostname).toContain("..");
    }
  });

  it("safeFetch refuses a redirect to http://0x7f.1../ and never requests it", async () => {
    const start = "https://shop.example/a";
    const target = "http://0x7f.1../";
    const { calls } = recordingNetwork({ [start]: redirectTo(target), [target]: ok() });
    await expect(safeFetch(start)).rejects.toBeInstanceOf(ImportError);
    expect(calls.map((c) => c.url)).toEqual([start]);
    vi.restoreAllMocks();
  });
});

/**
 * A body that never ends and never sends a byte: every pull waits forever. Only a
 * cancel can end it. Records whether cancel was called.
 */
function stalledBody() {
  const meter = { cancelled: false, cancelReason: undefined as unknown };
  const stream = new ReadableStream<Uint8Array>(
    {
      pull: () => new Promise<void>(() => {}),
      cancel(reason) {
        meter.cancelled = true;
        meter.cancelReason = reason;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, meter };
}

const HUNG = Symbol("hung");
/** Settles with the outcome of `p`, or HUNG if it has not settled within `ms`. */
async function outcome<T>(p: Promise<T>, ms = 1500) {
  return Promise.race([
    p.then(
      (value) => ({ status: "resolved" as const, value }),
      (error: unknown) => ({ status: "rejected" as const, error }),
    ),
    new Promise<typeof HUNG>((r) => setTimeout(() => r(HUNG), ms)),
  ]);
}

// Hardening follow-up: the timeout signal must cover reading the body too, not just
// the fetch. readCapped(response, maxBytes, signal?) stops on abort and cancels the body.
describe("readCapped honours an abort signal", () => {
  it("rejects at once with an already-aborted signal and cancels the stream", async () => {
    const { stream, meter } = stalledBody();
    const signal = AbortSignal.abort(new DOMException("timeout", "TimeoutError"));
    const res = await outcome(readCapped(new Response(stream), 1024, signal));
    expect(res).not.toBe(HUNG);
    expect(res).toMatchObject({ status: "rejected" });
    expect(meter.cancelled).toBe(true);
  });

  it("rejects when the signal aborts mid-read and cancels the stream", async () => {
    const { stream, meter } = stalledBody();
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), 30);
    const res = await outcome(readCapped(new Response(stream), 1024, ctrl.signal));
    expect(res).not.toBe(HUNG);
    expect(res).toMatchObject({ status: "rejected" });
    expect(meter.cancelled).toBe(true);
  });

  it("still returns the body when the signal never aborts", async () => {
    const ctrl = new AbortController();
    const buf = await readCapped(new Response(new Uint8Array([1, 2, 3])), 10, ctrl.signal);
    expect(new Uint8Array(buf)).toEqual(new Uint8Array([1, 2, 3]));
  });
});

/**
 * Makes AbortSignal.timeout(ms) fire after `fastMs` instead, so a 10 s caller timeout can
 * be observed in a unit test. The fetch mock answers at once, so the only place the
 * signal can act is while the body is read.
 */
function fastTimeouts(fastMs = 30) {
  const real = AbortSignal.timeout.bind(AbortSignal);
  return vi.spyOn(AbortSignal, "timeout").mockImplementation(() => real(fastMs));
}

describe("callers pass their timeout signal to readCapped", () => {
  afterEach(() => vi.restoreAllMocks());

  it("importFromUrl gives up on a page body that stalls past the timeout and cancels it", async () => {
    fastTimeouts();
    const { stream, meter } = stalledBody();
    recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "text/html" } }) });
    const res = await outcome(importFromUrl(PUBLIC_PAGE));
    expect(res).not.toBe(HUNG);
    expect(res).toMatchObject({ status: "rejected" });
    expect(meter.cancelled).toBe(true);
  });

  it("storeRemoteImage gives up on an image body that stalls past the timeout, as ImageError, and cancels it", async () => {
    fastTimeouts();
    const { stream, meter } = stalledBody();
    recordingNetwork({ [PUBLIC_IMAGE]: () => new Response(stream, { headers: { "content-type": "image/png" } }) });
    const res = await outcome(storeRemoteImage("user-a", PUBLIC_IMAGE));
    expect(res).not.toBe(HUNG);
    expect(res).toMatchObject({ status: "rejected" });
    expect((res as { error: unknown }).error).toBeInstanceOf(ImageError);
    expect(meter.cancelled).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Rev 2 of docs/plans/bead-designer-phase-1-catalog.md §3.13: every ImportError carries a stable
// `code` (and `status` for http_status). The English messages must not change, because MCP
// clients and the tests above read them.
// ---------------------------------------------------------------------------

/** The error a promise rejects with (or a sync function throws). */
async function caught(fn: () => unknown) {
  try {
    await fn();
  } catch (e) {
    return e;
  }
  throw new Error("expected an error");
}
const codeOf = (e: unknown) => (e as { code?: unknown }).code;
const statusOf = (e: unknown) => (e as { status?: unknown }).status;

function expectImportError(e: unknown, code: string, message?: string) {
  expect(e).toBeInstanceOf(ImportError);
  expect(codeOf(e)).toBe(code);
  if (message !== undefined) expect((e as Error).message).toBe(message);
}

describe("ImportError codes", () => {
  afterEach(() => vi.restoreAllMocks());

  describe("assertImportableUrl", () => {
    it.each([
      ["not a url", "Invalid URL"],
      ["ftp://x.example/", "Only http(s) links are supported"],
    ])("%s -> invalid_url", async (url, message) => {
      expectImportError(await caught(() => assertImportableUrl(url)), "invalid_url", message);
    });

    it.each(["http://127.0.0.1/", "http://localhost/", "http://[::1]/"])("%s -> blocked_host", async (url) => {
      expectImportError(await caught(() => assertImportableUrl(url)), "blocked_host", "Private addresses are not allowed");
    });
  });

  describe("safeFetch", () => {
    const A = "https://shop.example/a";
    const B = "https://shop.example/b";
    const C = "https://shop.example/c";
    const D = "https://shop.example/d";
    const E = "https://shop.example/e";

    it("a redirect to http://127.0.0.1/ -> blocked_host", async () => {
      recordingNetwork({ [A]: redirectTo("http://127.0.0.1/") });
      expectImportError(await caught(() => safeFetch(A)), "blocked_host", "Private addresses are not allowed");
    });

    it("a 302 without Location -> redirect", async () => {
      recordingNetwork({ [A]: () => new Response(null, { status: 302 }) });
      expectImportError(await caught(() => safeFetch(A)), "redirect", "Redirect without a location");
    });

    it("an invalid Location -> redirect", async () => {
      recordingNetwork({ [A]: redirectTo("http://[") });
      expect(() => new URL("http://[", A)).toThrow(); // precondition: really unparseable
      expectImportError(await caught(() => safeFetch(A)), "redirect", "Invalid redirect");
    });

    it("4 redirects -> redirect", async () => {
      recordingNetwork({ [A]: redirectTo(B), [B]: redirectTo(C), [C]: redirectTo(D), [D]: redirectTo(E), [E]: ok() });
      expectImportError(await caught(() => safeFetch(A)), "redirect", "Too many redirects");
    });

    it("a raw fetch TypeError still passes through unchanged (no code)", async () => {
      const boom = new TypeError("Network connection lost.");
      vi.spyOn(globalThis, "fetch").mockRejectedValue(boom);
      expect(await caught(() => safeFetch(A))).toBe(boom);
    });
  });

  describe("readCapped", () => {
    it("too large -> too_large", async () => {
      expectImportError(await caught(() => readCapped(new Response(new Uint8Array(11)), 10)), "too_large", "The page is too large");
    });

    it("aborted signal -> timeout", async () => {
      const { stream } = stalledBody();
      const signal = AbortSignal.abort(new DOMException("timeout", "TimeoutError"));
      expectImportError(await caught(() => readCapped(new Response(stream), 1024, signal)), "timeout", "The page took too long to respond");
    });
  });

  describe("importFromUrl", () => {
    const html =
      (body: BodyInit | null, init: ResponseInit = {}) =>
      () =>
        new Response(body, { status: 200, ...init, headers: { "content-type": "text/html; charset=utf-8", ...(init.headers ?? {}) } });

    it("a 404 page -> http_status with status 404", async () => {
      recordingNetwork({ [PUBLIC_PAGE]: () => new Response("gone", { status: 404, headers: { "content-type": "text/html" } }) });
      const e = await caught(() => importFromUrl(PUBLIC_PAGE));
      expectImportError(e, "http_status", "The page answered with HTTP 404");
      expect(statusOf(e)).toBe(404);
    });

    it("a 500 page -> http_status with status 500", async () => {
      recordingNetwork({ [PUBLIC_PAGE]: () => new Response("boom", { status: 500, headers: { "content-type": "text/html" } }) });
      const e = await caught(() => importFromUrl(PUBLIC_PAGE));
      expectImportError(e, "http_status", "The page answered with HTTP 500");
      expect(statusOf(e)).toBe(500);
    });

    it("a PDF -> not_html", async () => {
      recordingNetwork({ [PUBLIC_PAGE]: () => new Response("%PDF-1.4", { headers: { "content-type": "application/pdf" } }) });
      expectImportError(await caught(() => importFromUrl(PUBLIC_PAGE)), "not_html", "The link is not an HTML page");
    });

    it("an oversize Content-Length -> too_large", async () => {
      const { stream } = meteredBody(64 * CHUNK);
      recordingNetwork({
        [PUBLIC_PAGE]: () =>
          new Response(stream, { headers: { "content-type": "text/html", "content-length": String(3 * 1024 * 1024 + 1) } }),
      });
      expectImportError(await caught(() => importFromUrl(PUBLIC_PAGE)), "too_large", "The page is too large");
    });

    it("an endless page -> too_large", async () => {
      const { stream } = meteredBody(32 * 1024 * 1024);
      recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "text/html" } }) });
      expectImportError(await caught(() => importFromUrl(PUBLIC_PAGE)), "too_large", "The page is too large");
    });

    it("a page with no product -> no_product", async () => {
      recordingNetwork({ [PUBLIC_PAGE]: html("<html><head></head><body><p>nothing here</p></body></html>") });
      expectImportError(await caught(() => importFromUrl(PUBLIC_PAGE)), "no_product", "No product found on this page");
    });

    it("fetch rejecting with a TypeError -> unreachable", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network connection lost."));
      expectImportError(await caught(() => importFromUrl(PUBLIC_PAGE)), "unreachable", "The page could not be reached");
    });

    it("headers that never arrive -> timeout (no raw TimeoutError escapes)", async () => {
      fastTimeouts();
      vi.spyOn(globalThis, "fetch").mockImplementation(
        ((_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_, reject) => {
            const signal = init?.signal;
            if (!signal) return; // never settles: the test then hangs, which outcome() reports
            if (signal.aborted) return reject(signal.reason);
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          })) as typeof fetch,
      );
      const res = await outcome(importFromUrl(PUBLIC_PAGE));
      expect(res, "importFromUrl must pass its signal to fetch and give up").not.toBe(HUNG);
      expect(res).toMatchObject({ status: "rejected" });
      // §3.13 names only the code here; the message for an early timeout is not specified.
      expectImportError((res as { error: unknown }).error, "timeout");
    });

    it("a body that stalls -> timeout", async () => {
      fastTimeouts();
      const { stream } = stalledBody();
      recordingNetwork({ [PUBLIC_PAGE]: () => new Response(stream, { headers: { "content-type": "text/html" } }) });
      const res = await outcome(importFromUrl(PUBLIC_PAGE));
      expect(res).not.toBe(HUNG);
      expectImportError((res as { error: unknown }).error, "timeout", "The page took too long to respond");
    });

    it("a blocked start URL -> blocked_host, and a redirect to a private address -> blocked_host", async () => {
      expectImportError(await caught(() => importFromUrl("http://127.0.0.1/")), "blocked_host", "Private addresses are not allowed");
      recordingNetwork({ [PUBLIC_PAGE]: redirectTo(PRIVATE) });
      expectImportError(await caught(() => importFromUrl(PUBLIC_PAGE)), "blocked_host", "Private addresses are not allowed");
    });
  });

  describe("storeRemoteImage keeps its messages", () => {
    it("a too-large image is still ImageError('Image is too large')", async () => {
      const { stream } = meteredBody(64 * CHUNK);
      recordingNetwork({
        [PUBLIC_IMAGE]: () =>
          new Response(stream, { headers: { "content-type": "image/jpeg", "content-length": String(5 * 1024 * 1024 + 1) } }),
      });
      const e = await caught(() => storeRemoteImage("user-a", PUBLIC_IMAGE));
      expect(e).toBeInstanceOf(ImageError);
      expect((e as Error).message).toBe("Image is too large");
    });

    it("an endless image is still ImageError('Image is too large')", async () => {
      const { stream } = meteredBody(32 * 1024 * 1024);
      recordingNetwork({ [PUBLIC_IMAGE]: () => new Response(stream, { headers: { "content-type": "image/jpeg" } }) });
      const e = await caught(() => storeRemoteImage("user-a", PUBLIC_IMAGE));
      expect((e as Error).message).toBe("Image is too large");
    });

    it("a blocked host is still ImageError('Image URL not allowed')", async () => {
      const e = await caught(() => storeRemoteImage("user-a", "http://127.0.0.1/a.jpg"));
      expect(e).toBeInstanceOf(ImageError);
      expect((e as Error).message).toBe("Image URL not allowed");
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Verifier loop 1: royal-stone answers a missing product with a redirect to a 200 "noproduct"
// page. That page must give no_product, not an import of a product named "Royal-Stone".
// The fixture is modelled on that page (test/fixtures/royal-stone-noproduct.html).
// ---------------------------------------------------------------------------------------------
describe("importFromUrl: the shop's 'noproduct' page -> no_product", () => {
  afterEach(() => vi.restoreAllMocks());

  const PRODUCT = "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-removed-24999.html";
  const NOPRODUCT = "https://royal-stone.pl/pl/noproduct.html";
  const htmlPage = (body: string) => () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

  it("a product URL that redirects to the 200 noproduct page -> no_product", async () => {
    const { requested } = fakeNetwork({ [PRODUCT]: redirectTo(NOPRODUCT, 302), [NOPRODUCT]: htmlPage(noProductPage) });
    expectImportError(await caught(() => importFromUrl(PRODUCT)), "no_product", "No product found on this page");
    expect(requested).toEqual([PRODUCT, NOPRODUCT]);
  });

  it("a final URL containing 'noproduct' -> no_product even when the page has a title", async () => {
    // The URL rule on its own: this page would otherwise parse a name.
    fakeNetwork({ [NOPRODUCT]: htmlPage(productHtml) });
    expectImportError(await caught(() => importFromUrl(NOPRODUCT)), "no_product", "No product found on this page");
  });

  it("a page whose parsed name is the site name ('Royal-Stone') -> no_product, on any URL", async () => {
    // The name rule on its own: an ordinary URL, no redirect.
    fakeNetwork({ [PRODUCT]: htmlPage(noProductPage) });
    expectImportError(await caught(() => importFromUrl(PRODUCT)), "no_product", "No product found on this page");
  });

  // Verifier loop 2: the URL rule must match a whole path segment or file name, not "no-product"
  // inside a word. productHtml has a real product name, so only the URL can decide these.
  it.each([
    "https://royal-stone.pl/noproduct",
    "https://royal-stone.pl/no-product/",
    "https://royal-stone.pl/no_product.html",
    "https://royal-stone.pl/pl/noproduct?x=1",
  ])("URL rule: %s -> no_product", async (url) => {
    fakeNetwork({ [url]: htmlPage(productHtml) });
    expectImportError(await caught(() => importFromUrl(url)), "no_product", "No product found on this page");
  });

  it.each(["https://royal-stone.pl/casino-products/x.html", "https://royal-stone.pl/mono-product-x.html"])(
    "URL rule: 'no-product' inside a word does not count, %s still imports",
    async (url) => {
      fakeNetwork({ [url]: htmlPage(productHtml) });
      const product = await importFromUrl(url);
      expect(product.name).toBe("Miyuki Delica 11/0 DB-0010 Black 5g");
    },
  );

  it("control: the real product fixture behind a redirect still imports", async () => {
    const canonical =
      "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html";
    fakeNetwork({ [PRODUCT]: redirectTo(canonical, 301), [canonical]: htmlPage(royalStoneProduct) });
    const product = await importFromUrl(PRODUCT);
    expect(product).toMatchObject({ brand: "TOHO", manufacturerCode: "TR-08-8" });
  });
});
