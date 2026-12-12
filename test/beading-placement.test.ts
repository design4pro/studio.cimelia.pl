/**
 * The stagger steps of a paste (issue #250, spec #247, ADR 0016). Expected values are the spec's table:
 * brick moves beads by an even number of rows and a multiple of the Drop count in columns, peyote by any rows and a
 * multiple of 2 x Drop count in columns, loom and stringing by anything; brick body and Fringe never mix.
 */
import { describe, expect, it } from "vitest";
import { placementRefusal, placementSteps, type StitchInput } from "~/lib/beading/stitches";

const of = (stitch: StitchInput["stitch"], drop?: number, fringeRows?: number): StitchInput => ({
  stitch,
  cols: 24,
  rows: 20,
  drop,
  fringeRows,
});

describe("placementSteps", () => {
  it.each([
    ["loom", 1, { rows: 1, cols: 1 }],
    ["stringing", 1, { rows: 1, cols: 1 }],
    ["peyote", 1, { rows: 1, cols: 2 }],
    ["peyote", 2, { rows: 1, cols: 4 }],
    ["peyote", 3, { rows: 1, cols: 6 }],
    ["brick", 1, { rows: 2, cols: 1 }],
    ["brick", 2, { rows: 2, cols: 2 }],
    ["brick", 3, { rows: 2, cols: 3 }],
  ] as const)("%s with Drop count %i", (stitch, drop, steps) => {
    expect(placementSteps(of(stitch, drop))).toEqual(steps);
  });
});

describe("placementRefusal without Fringe", () => {
  const beads = { top: 4, bottom: 5 };
  const at = (input: StitchInput, rows: number, cols: number) => placementRefusal(input, beads, { rows, cols });

  it.each([1, 2, 3])("brick, Drop count %i: even rows and Drop count columns, either way", (drop) => {
    const input = of("brick", drop);
    expect(at(input, 2, drop)).toBeNull();
    expect(at(input, -4, -2 * drop)).toBeNull();
    expect(at(input, 0, 0)).toBeNull();
    expect(at(input, 1, 0)).toBe("stagger");
    expect(at(input, -3, drop)).toBe("stagger");
    if (drop > 1) {
      expect(at(input, 2, 1)).toBe("stagger");
      expect(at(input, 0, drop + 1)).toBe("stagger");
    }
  });

  it.each([1, 2, 3])("peyote, Drop count %i: any rows, columns in twos of the Drop count", (drop) => {
    const input = of("peyote", drop);
    expect(at(input, 1, 2 * drop)).toBeNull();
    expect(at(input, -3, -4 * drop)).toBeNull();
    expect(at(input, 0, drop)).toBe("stagger");
    expect(at(input, 0, 2 * drop + 1)).toBe("stagger");
  });

  it.each(["loom", "stringing"] as const)("%s: any shift", (stitch) => {
    expect(at(of(stitch), 1, 1)).toBeNull();
    expect(at(of(stitch), -3, 5)).toBeNull();
  });

  it("a move past the last row is not a Fringe refusal when there is no Fringe", () => {
    expect(at(of("brick"), 30, 0)).toBeNull();
  });
});

describe("placementRefusal on brick with Fringe", () => {
  // 20 rows, the last 6 are Fringe: the body is rows 0-13.
  const refusal = (drop: number, beads: [number, number], rows: number, cols: number) =>
    placementRefusal(of("brick", drop, 6), { top: beads[0], bottom: beads[1] }, { rows, cols });

  it.each([1, 2, 3])("Drop count %i: body beads stay in the body and keep their stagger", (drop) => {
    expect(refusal(drop, [2, 3], 10, drop)).toBeNull();
    expect(refusal(drop, [2, 3], 12, 0)).toBe("fringe"); // the topmost bead would land in row 14
    expect(refusal(drop, [2, 3], 1, 0)).toBe("stagger");
  });

  it.each([1, 2, 3])("Drop count %i: Fringe beads move freely inside the straight Fringe", (drop) => {
    expect(refusal(drop, [14, 15], 1, 1)).toBeNull();
    expect(refusal(drop, [17, 17], -3, 5)).toBeNull();
    expect(refusal(drop, [14, 15], -1, 0)).toBe("fringe");
  });

  it.each([1, 2, 3])("Drop count %i: beads of both sides only move sideways", (drop) => {
    expect(refusal(drop, [13, 14], 0, drop)).toBeNull();
    expect(refusal(drop, [13, 14], -2, 0)).toBe("fringe");
    expect(refusal(drop, [13, 14], 2, 0)).toBe("fringe");
    if (drop > 1) expect(refusal(drop, [13, 14], 0, 1)).toBe("stagger");
  });
});
