/**
 * `toDesignStitch` (app/lib/domain.ts), the read-side guard that turns a stored stitch string into a DesignStitch
 * (plan docs/plans/beadbrush-parity-phase-3a.md §3.1–§3.2; security audit gap "toDesignStitch directly").
 *
 * Pinned fallback, read from the code on 2026-12-04: any value that is not exactly one of DESIGN_STITCHES
 * (case-sensitive, no trimming) becomes "loom". The type says `string`, but the value comes from a D1 row, so
 * null and undefined are checked at runtime too.
 */
import { describe, expect, it } from "vitest";
import { DESIGN_STITCHES, toDesignStitch } from "~/lib/domain";

describe("toDesignStitch", () => {
  it("the four stitches are exactly loom, peyote, brick and stringing", () => {
    expect([...DESIGN_STITCHES].sort()).toEqual(["brick", "loom", "peyote", "stringing"]);
  });

  it.each(["loom", "stringing", "peyote", "brick"])("%s maps to itself", (s) => {
    expect(toDesignStitch(s)).toBe(s);
  });

  it.each([
    ["an unknown stitch", "kite"],
    ["an empty string", ""],
    ["wrong case (Peyote)", "Peyote"],
    ["wrong case (BRICK)", "BRICK"],
    ["trailing space (near miss)", "peyote "],
    ["leading space (near miss)", " brick"],
    ["a prefix of a stitch (near miss)", "peyot"],
    ["a stitch with a suffix (near miss)", "bricks"],
    ["another stitch name that is not supported", "herringbone"],
    ["square stitch (not supported)", "square"],
  ])("%s falls back to loom", (_label, s) => {
    expect(toDesignStitch(s)).toBe("loom");
  });

  it("null and undefined (a bad row at runtime) fall back to loom and do not throw", () => {
    expect(toDesignStitch(null as unknown as string)).toBe("loom");
    expect(toDesignStitch(undefined as unknown as string)).toBe("loom");
  });
});
