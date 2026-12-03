/**
 * Post-login redirect target (security audit on the studio domain switch): `safeNext` must only ever
 * return a path on this origin. Browsers read `\` as `/` and drop tabs, so `/\evil.example` and
 * `/<tab>/evil.example` are `//evil.example`, a different host.
 */
import { describe, expect, it } from "vitest";
import { safeNext } from "~/server/session";

describe("safeNext", () => {
  it.each(["/\\evil.example", "/\t/evil.example", "/\\\\evil.example", "/..//evil.example", "//evil.example", "https://evil.example"])(
    "%j → the fallback /",
    (value) => {
      expect(safeNext(value)).toBe("/");
    },
  );

  it("a same-origin path with a query comes back unchanged", () => {
    expect(safeNext("/items/abc?x=1")).toBe("/items/abc?x=1");
  });

  it("empty or missing → the fallback", () => {
    expect(safeNext("")).toBe("/");
    expect(safeNext(null)).toBe("/");
    expect(safeNext(undefined, "/designs")).toBe("/designs");
  });
});
