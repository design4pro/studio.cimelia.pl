/**
 * Post-login redirect target (security audit on the studio domain switch): `safeNext` must only ever
 * return a path on this origin. Browsers read `\` as `/` and drop tabs, so `/\evil.example` and
 * `/<tab>/evil.example` are `//evil.example`, a different host.
 */
import { RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { requireUserMiddleware, safeNext } from "~/server/session";

describe("safeNext", () => {
  it.each(["/\\evil.example", "/\t/evil.example", "/\\\\evil.example", "/..//evil.example", "//evil.example", "https://evil.example"])(
    "%j → the fallback /",
    (value) => {
      expect(safeNext(value)).toBe("/");
    },
  );

  // T12 (plan §6.2, AC18, U17): a browser drops newline and carriage return the way it drops a tab, so these are
  // //evil.example too. Running here also probes workerd's URL parser on them (U17).
  it.each(["/\n/evil.example", "/\r/evil.example", "/\r\n/evil.example", "/\n\\evil.example"])("T12: %j → the fallback /", (value) => {
    expect(safeNext(value)).toBe("/");
  });

  it("T12 near miss: a newline or carriage return inside a same-origin path is dropped, and the path is kept", () => {
    expect(safeNext("/\nitems")).toBe("/items");
    expect(safeNext("/items/\r\nabc?x=1")).toBe("/items/abc?x=1");
  });

  it("a same-origin path with a query comes back unchanged", () => {
    expect(safeNext("/items/abc?x=1")).toBe("/items/abc?x=1");
  });

  it("empty or missing → the fallback", () => {
    expect(safeNext("")).toBe("/");
    expect(safeNext(null)).toBe("/");
    expect(safeNext(undefined, "/designs")).toBe("/designs");
  });
});

/** Runs the signed-out guard on `url` and returns the redirect's Location. */
async function loginRedirect(url: string) {
  const context = new RouterContextProvider();
  try {
    await requireUserMiddleware({ request: new Request(url), context, params: {} } as never, () => Promise.resolve(new Response()));
  } catch (e) {
    if (e instanceof Response) return e.headers.get("location");
    throw e;
  }
  throw new Error("no redirect");
}

describe("requireUserMiddleware: next after an expired session", () => {
  it("a document request keeps its path and query", async () => {
    expect(await loginRedirect("http://localhost/designs?page=2")).toBe("/login?next=%2Fdesigns%3Fpage%3D2");
  });

  it("a client navigation (/designs.data?_routes=…) → next=/designs, without .data or _routes", async () => {
    expect(await loginRedirect("http://localhost/designs.data?_routes=routes%2Fapp-layout%2Croutes%2Fdesigns")).toBe(
      "/login?next=%2Fdesigns",
    );
  });

  it("other query params stay; only _routes goes", async () => {
    expect(await loginRedirect("http://localhost/items/abc.data?x=1&_routes=routes%2Fitem")).toBe("/login?next=%2Fitems%2Fabc%3Fx%3D1");
  });

  it("T13: a nested index data request (/items/_.data) → next=/items/", async () => {
    expect(await loginRedirect("http://localhost/items/_.data?_routes=routes%2Fitems")).toBe("/login?next=%2Fitems%2F");
  });

  it("T13 near misses: /items/x_.data → next=/items/x_ (only a whole _ segment is the index); /designs.datax is not a data request", async () => {
    expect(await loginRedirect("http://localhost/items/x_.data")).toBe("/login?next=%2Fitems%2Fx_");
    expect(await loginRedirect("http://localhost/designs.datax")).toBe("/login?next=%2Fdesigns.datax");
  });

  it("the root's data request (/_root.data) → /login with no next", async () => {
    expect(await loginRedirect("http://localhost/_root.data?_routes=root")).toBe("/login");
  });
});
