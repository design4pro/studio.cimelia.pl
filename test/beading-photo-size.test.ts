/**
 * Photo to pattern's size planner (spec #60 seam B, ticket #63). Pure.
 * Round 11/0 as literals: H (along the hole) 1.43 mm, D (diameter) 2.1 mm. So a loom cell is 1.43 × 2.1 mm, a
 * peyote drawing is half a bead taller than its rows, and a brick one has 2.1 × 1.43 mm cells and is half a bead
 * wider than its columns.
 */
import { describe, expect, it } from "vitest";
import { planPatternSize } from "~/lib/beading/photo-size";

describe("decision 6: presets", () => {
  const preset = (choice: "simple" | "balanced" | "detailed" | "maximum", aspect: number) => {
    const { cols, rows, clamped, problem } = planPatternSize({ aspect, stitch: "loom", bead: "round-11", choice });
    expect({ clamped, problem }).toEqual({ clamped: null, problem: null });
    return [cols, rows];
  };

  it("a wide 3:1 crop: Simple ≈ 1350 cells, Balanced ≈ 5000, then the 150 columns are the end of it", () => {
    expect(preset("simple", 3)).toEqual([77, 17]); // 1309
    expect(preset("balanced", 3)).toEqual([148, 34]); // 5032
    expect(preset("detailed", 3)).toEqual([150, 34]);
    expect(preset("maximum", 3)).toEqual([150, 34]);
  });

  it("a tall 1:3 crop: Simple, Balanced, Detailed ≈ 12 000, and Maximum just under 30 000 cells", () => {
    expect(preset("simple", 1 / 3)).toEqual([26, 53]); // 1378
    expect(preset("balanced", 1 / 3)).toEqual([49, 100]); // 4900
    expect(preset("detailed", 1 / 3)).toEqual([77, 157]); // 12 089
    expect(preset("maximum", 1 / 3)).toEqual([121, 247]); // 29 887; 122 × 249 would be 30 378
  });

  it("a very tall 1:100 crop: Maximum stops at the 1000 rows", () => {
    expect(preset("maximum", 1 / 100)).toEqual([14, 953]); // 15 columns would be 1021 rows
  });

  it("a crop no grid can hold in shape is cut to the limits and says so", () => {
    const plan = (aspect: number) => planPatternSize({ aspect, stitch: "brick", bead: "round-11", choice: "simple" });
    expect(plan(0.0001)).toMatchObject({ cols: 2, rows: 1000, clamped: "too_long", problem: null });
    expect(plan(1000)).toMatchObject({ cols: 150, rows: 1, clamped: "too_small", problem: null });
  });

  it("keeps the crop's shape within one bead, whatever the stitch and the choice", () => {
    for (const stitch of ["loom", "peyote", "brick"] as const) {
      const beadTall = stitch === "brick" ? 1.43 : 2.1;
      for (const aspect of [3, 16 / 9, 1, 4 / 5, 1 / 3]) {
        for (const choice of ["simple", "balanced", "detailed", "maximum", { cols: 33 }] as const) {
          const plan = planPatternSize({ aspect, stitch, bead: "round-11", choice });
          const off = Math.abs(plan.widthMm / aspect - plan.beadworkLengthMm);
          expect(off, `${stitch} ${aspect} ${JSON.stringify(choice)}`).toBeLessThan(beadTall);
          expect(plan.problem).toBeNull();
        }
      }
    }
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("refuses a crop shape of %s", (aspect) => {
    expect(() => planPatternSize({ aspect, stitch: "loom", bead: "round-11", choice: "simple" })).toThrow(RangeError);
  });
});

describe("decision 6: a typed width, with the aspect locked", () => {
  const typed = (stitch: "loom" | "peyote" | "brick", cols: number, aspect = 1) =>
    planPatternSize({ aspect, stitch, bead: "round-11", choice: { cols } });

  it("loom: the rows make the drawing as tall as it is wide", () => {
    // 42 × 1.43 = 60.06 mm wide; 60.06 / 2.1 = 28.6 -> 29 rows = 60.9 mm, plus the 10 mm clasp.
    const plan = typed("loom", 42);
    expect(plan).toMatchObject({ cols: 42, rows: 29, problem: null, clamped: null });
    expect(plan.widthMm).toBeCloseTo(60.06, 6);
    expect(plan.beadworkLengthMm).toBeCloseTo(60.9, 6);
    expect(plan.finishedLengthMm).toBeCloseTo(70.9, 6);
  });

  it("peyote: the half bead of the offset columns counts towards the height", () => {
    // (60.06 − 1.05) / 2.1 = 28.1 -> 28 rows.
    expect(typed("peyote", 42)).toMatchObject({ cols: 42, rows: 28, clamped: null });
  });

  it("brick: the cells lie the other way and the offset rows widen the drawing", () => {
    // 42 × 2.1 + 1.05 = 89.25 mm wide; 89.25 / 1.43 = 62.4 -> 62 rows.
    expect(typed("brick", 42)).toMatchObject({ cols: 42, rows: 62, clamped: null });
  });

  describe("the grid limits: on the limit passes, one over is brought back with the reason", () => {
    /** The crop shape that makes `cols` loom columns come to exactly `rows` rows. */
    const shape = (cols: number, rows: number) => (cols * 1.43) / (rows * 2.1);

    it("150 columns", () => {
      expect(typed("loom", 150)).toMatchObject({ cols: 150, clamped: null });
      expect(typed("loom", 151)).toMatchObject({ cols: 150, clamped: "too_wide", problem: null });
    });

    it("1000 rows", () => {
      expect(typed("loom", 10, shape(10, 1000))).toMatchObject({ cols: 10, rows: 1000, clamped: null });
      // Narrowed rather than squashed: 9 columns at the same shape are 900.9 -> 901 rows.
      expect(typed("loom", 10, shape(10, 1001))).toMatchObject({ cols: 9, rows: 901, clamped: "too_long", problem: null });
    });

    it("30 000 cells", () => {
      expect(typed("loom", 150, shape(150, 200))).toMatchObject({ cols: 150, rows: 200, clamped: null });
      // 150 × 201 = 30 150; 149 columns at the same shape are 199.66 -> 200 rows, 29 800 cells.
      expect(typed("loom", 150, shape(150, 201))).toMatchObject({ cols: 149, rows: 200, clamped: "too_big", problem: null });
    });

    it.each(["peyote", "brick"] as const)("%s needs 2 columns", (stitch) => {
      expect(typed(stitch, 2)).toMatchObject({ cols: 2, clamped: null });
      expect(typed(stitch, 1)).toMatchObject({ cols: 2, clamped: "too_small", problem: null });
    });

    it("loom needs only 1 column; none, or a width not typed yet, is too small", () => {
      expect(typed("loom", 1)).toMatchObject({ cols: 1, rows: 1, clamped: null });
      expect(typed("loom", 0)).toMatchObject({ cols: 1, clamped: "too_small" });
      expect(typed("loom", Number.NaN)).toMatchObject({ cols: 1, clamped: "too_small" });
    });

    it("a crop too flat for even one row keeps 1 row and says so", () => {
      expect(typed("loom", 4, 20)).toMatchObject({ cols: 4, rows: 1, clamped: "too_small", problem: null });
    });

    it("a crop too tall for even the fewest columns stops at 1000 rows", () => {
      expect(typed("peyote", 30, 0.0001)).toMatchObject({ cols: 2, rows: 1000, clamped: "too_long", problem: null });
    });
  });
});

// Spec #137, ticket #141 (story 6, D10): Photo to pattern from /designs/new gives whole Stitch groups.
describe("decision D10: the width is a multiple of the Drop count", () => {
  const plan = (drop: number, choice: Parameters<typeof planPatternSize>[0]["choice"], aspect = 1) =>
    planPatternSize({ aspect, stitch: "peyote", bead: "round-11", choice, drop });

  it("a typed width rounds to the nearest multiple, a tie going up, without a message", () => {
    expect(plan(2, { cols: 41 })).toMatchObject({ cols: 42, clamped: null });
    expect(plan(2, { cols: 42 })).toMatchObject({ cols: 42, clamped: null });
    expect(plan(3, { cols: 40 })).toMatchObject({ cols: 39, clamped: null });
    expect(plan(3, { cols: 41 })).toMatchObject({ cols: 42, clamped: null });
  });

  it("near miss: an absent drop and a drop of 1 keep the typed width", () => {
    expect(planPatternSize({ aspect: 1, stitch: "peyote", bead: "round-11", choice: { cols: 41 } }).cols).toBe(41);
    expect(plan(1, { cols: 41 }).cols).toBe(41);
  });

  it("fewer than two Stitch groups gives the fewest columns, 2 × Drop count, and says too small", () => {
    expect(plan(2, { cols: 2 })).toMatchObject({ cols: 4, clamped: "too_small" });
    expect(plan(3, { cols: 3 })).toMatchObject({ cols: 6, clamped: "too_small" });
    expect(plan(3, { cols: 4 })).toMatchObject({ cols: 6, clamped: "too_small" }); // 4 rounds to 3: one group
    expect(plan(3, { cols: 6 })).toMatchObject({ cols: 6, clamped: null }); // near miss: exactly two groups
  });

  it("every preset gives a multiple of the Drop count of at least two groups, inside the limits", () => {
    for (const drop of [2, 3]) {
      for (const choice of ["simple", "balanced", "detailed", "maximum"] as const) {
        for (const aspect of [3, 1, 1 / 3]) {
          const p = plan(drop, choice, aspect);
          expect(p.cols % drop, `${drop}-drop ${choice} ${aspect}`).toBe(0);
          expect(p.cols).toBeGreaterThanOrEqual(2 * drop);
          expect(p.cols).toBeLessThanOrEqual(150);
          expect(p.problem).toBeNull();
        }
      }
    }
  });

  it("a width over 150 columns is cut to 150 (a multiple of 2 and of 3) and says too wide", () => {
    expect(plan(2, { cols: 155 })).toMatchObject({ cols: 150, clamped: "too_wide" });
    expect(plan(3, { cols: 200 })).toMatchObject({ cols: 150, clamped: "too_wide" });
  });
});

// Spec #137, ticket #142 (story 6, D10, D12): the same for a brick design, whose stagger is drop·D/2 wide.
describe("decision D12: Photo to pattern from /designs/new gives whole Stitch groups of a brick design", () => {
  const plan = (drop: number, choice: Parameters<typeof planPatternSize>[0]["choice"], aspect = 1) =>
    planPatternSize({ aspect, stitch: "brick", bead: "cyl-11", choice, drop });

  it("a typed width rounds to the nearest multiple, a tie going up, without a message", () => {
    expect(plan(2, { cols: 41 })).toMatchObject({ cols: 42, clamped: null });
    expect(plan(3, { cols: 40 })).toMatchObject({ cols: 39, clamped: null });
    expect(plan(3, { cols: 41 })).toMatchObject({ cols: 42, clamped: null });
    // near miss: a drop of 1 keeps the typed width
    expect(plan(1, { cols: 41 }).cols).toBe(41);
  });

  it("fewer than two Stitch groups gives the fewest columns, 2 × Drop count, and says too small", () => {
    expect(plan(2, { cols: 2 })).toMatchObject({ cols: 4, clamped: "too_small" });
    expect(plan(3, { cols: 3 })).toMatchObject({ cols: 6, clamped: "too_small" });
    expect(plan(3, { cols: 6 })).toMatchObject({ cols: 6, clamped: null });
  });

  it("every preset gives a multiple of the Drop count of at least two groups, inside the limits", () => {
    for (const drop of [1, 2, 3]) {
      for (const choice of ["simple", "balanced", "detailed", "maximum"] as const) {
        for (const aspect of [3, 1, 1 / 3]) {
          const p = plan(drop, choice, aspect);
          expect(p.cols % drop, `${drop}-drop ${choice} ${aspect}`).toBe(0);
          expect(p.cols).toBeGreaterThanOrEqual(2 * drop);
          expect(p.cols).toBeLessThanOrEqual(150);
          expect(p.problem).toBeNull();
        }
      }
    }
  });

  it("a width over 150 columns is cut to 150 and says too wide", () => {
    expect(plan(2, { cols: 155 })).toMatchObject({ cols: 150, clamped: "too_wide" });
    expect(plan(3, { cols: 200 })).toMatchObject({ cols: 150, clamped: "too_wide" });
  });

  it("the rows count the stagger: a 3-drop brick of the same width and aspect is not shorter than the 1-drop one by the stagger difference", () => {
    // Width 24 columns: 1-drop 24·1.6 + 0.8 = 39.2 mm, 3-drop 24·1.6 + 2.4 = 40.8 mm; a square photo needs width ÷ H rows.
    const one = plan(1, { cols: 24 });
    const three = plan(3, { cols: 24 });
    expect(three.rows).toBeGreaterThanOrEqual(one.rows);
    expect(three.rows).toBe(Math.round(40.8 / 1.3));
    expect(one.rows).toBe(Math.round(39.2 / 1.3));
  });
});
