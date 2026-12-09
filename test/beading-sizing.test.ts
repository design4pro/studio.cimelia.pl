/**
 * Sizing and thread (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.6; §6 "test/beading-sizing.test.ts";
 * acceptance A4, A5). Pure modules.
 *
 * Reference geometry (Phase 1 generic rows, research §1.1), written as literals so the test does not
 * recompute what the code computes:
 * - Round 11/0 generic = average of Miyuki (D 2.0, H 1.36) and Toho (D 2.2, H 1.5): D 2.1 mm, H 1.43 mm.
 * - Round 15/0 generic: D 1.5 mm, H 1.0 mm.
 */
import { describe, expect, it } from "vitest";
import { resolveGeometry } from "~/lib/beading/geometry";
import { DESIGN_BEADS, defaultsFor, planSize } from "~/lib/beading/sizing";
import { threadEstimate } from "~/lib/beading/thread";

const D11 = 2.1;
const H11 = 1.43;

describe("DESIGN_BEADS", () => {
  it("has the seven keys of §3.6 with their size and shape", () => {
    expect(DESIGN_BEADS).toMatchObject({
      "round-15": { beadSize: "15/0", beadShape: "round" },
      "round-11": { beadSize: "11/0", beadShape: "round" },
      "round-8": { beadSize: "8/0", beadShape: "round" },
      "round-6": { beadSize: "6/0", beadShape: "round" },
      "cyl-11": { beadSize: "11/0", beadShape: "cylinder" },
      "cyl-10": { beadSize: "10/0", beadShape: "cylinder" },
      "cyl-8": { beadSize: "8/0", beadShape: "cylinder" },
    });
    expect(Object.keys(DESIGN_BEADS).sort()).toEqual(["cyl-10", "cyl-11", "cyl-8", "round-11", "round-15", "round-6", "round-8"].sort());
  });

  it("every key resolves to non-null D and H in the geometry table", () => {
    for (const [key, b] of Object.entries(DESIGN_BEADS)) {
      const g = resolveGeometry({ sizeLabel: b.beadSize, shape: b.beadShape });
      expect(g.diameterMm, `${key} D`).not.toBeNull();
      expect(g.lengthMm, `${key} H`).not.toBeNull();
      expect(g.diameterMm!).toBeGreaterThan(0);
      expect(g.lengthMm!).toBeGreaterThan(0);
    }
  });
});

describe("defaultsFor", () => {
  it("loom and wire: ease 1.5 cm, clasp 10 mm; elastic: ease 0.5 cm, clasp 0", () => {
    expect(defaultsFor("loom", null)).toEqual({ easeCm: 1.5, claspMm: 10 });
    expect(defaultsFor("stringing", "wire")).toEqual({ easeCm: 1.5, claspMm: 10 });
    expect(defaultsFor("stringing", "elastic")).toEqual({ easeCm: 0.5, claspMm: 0 });
  });
});

describe("planSize (A4)", () => {
  it("loom, Round 11/0, wrist 16 cm, ease 1.5 cm, clasp 10 mm, 10 columns", () => {
    const p = planSize({ mode: "wrist", stitch: "loom", bead: "round-11", wristCm: 16, easeCm: 1.5, claspMm: 10, cols: 10 });
    expect(p.problem).toBeNull();
    expect(p.cols).toBe(10);
    // Target beadwork = 160 + 15 - 10 = 165 mm -> rows = round(165 / 2.1) = round(78.57) = 79.
    expect(p.rows).toBe(79);
    // The returned lengths are what those whole rows give (79 x 2.1 = 165.9 mm), so /designs/new, the
    // Materials panel and the list card show the same number (A35). See the tester's report: the plan's
    // "beadwork = finished - clasp" is read as the target that picks the rows.
    expect(p.beadworkLengthMm).toBeCloseTo(165.9, 6);
    expect(p.finishedLengthMm).toBeCloseTo(175.9, 6);
    expect(p.widthMm).toBeCloseTo(14.3, 6); // 10 x 1.43
  });

  it("loom width by mm: 14 mm of Round 11/0 gives round(14 / 1.43) = 10 columns", () => {
    const p = planSize({ mode: "wrist", stitch: "loom", bead: "round-11", wristCm: 16, easeCm: 1.5, claspMm: 10, widthMm: 14 });
    expect(p.cols).toBe(10);
    expect(p.widthMm).toBeCloseTo(10 * H11, 6);
  });

  it("stringing: one column, rows = round(beadwork / H), width = D", () => {
    const p = planSize({ mode: "wrist", stitch: "stringing", bead: "round-11", wristCm: 16, easeCm: 1.5, claspMm: 10 });
    expect(p.cols).toBe(1);
    expect(p.rows).toBe(115); // round(165 / 1.43) = round(115.38)
    expect(p.widthMm).toBeCloseTo(D11, 6);
    expect(p.problem).toBeNull();
  });

  it("stringing on elastic with its defaults: target = wrist + 0.5 cm, no clasp", () => {
    const d = defaultsFor("stringing", "elastic");
    const p = planSize({ mode: "wrist", stitch: "stringing", bead: "round-11", wristCm: 16, ...d });
    expect(p.rows).toBe(115); // round(165 / 1.43) = round(115.38)
    expect(p.beadworkLengthMm).toBeCloseTo(115 * H11, 6); // 164.45
    expect(p.finishedLengthMm).toBeCloseTo(p.beadworkLengthMm, 9); // clasp 0
  });

  it("count mode keeps the given columns and rows (stringing forces one column)", () => {
    expect(planSize({ mode: "count", stitch: "loom", bead: "cyl-11", cols: 12, rows: 80 })).toMatchObject({
      cols: 12,
      rows: 80,
      problem: null,
    });
    expect(planSize({ mode: "count", stitch: "stringing", bead: "round-8", cols: 1, rows: 60 })).toMatchObject({ cols: 1, rows: 60 });
  });
});

describe("planSize problems, with a near miss just inside each limit", () => {
  const count = (cols: number, rows: number) => planSize({ mode: "count", stitch: "loom", bead: "round-11", cols, rows }).problem;

  it("too_wide: 151 columns; 150 columns is fine", () => {
    expect(count(151, 1)).toBe("too_wide");
    expect(count(150, 1)).toBeNull();
  });

  it("too_long: 1001 rows; exactly 1000 rows is fine", () => {
    expect(count(1, 1001)).toBe("too_long");
    expect(count(1, 1000)).toBeNull();
  });

  it("too_big: 150 x 201 = 30 150 cells; exactly 30 000 cells (150 x 200 and 30 x 1000) is fine", () => {
    expect(count(150, 201)).toBe("too_big");
    expect(count(31, 968)).toBe("too_big"); // 30 008
    expect(count(150, 200)).toBeNull();
    expect(count(30, 1000)).toBeNull();
  });

  it("too_small: 0 rows or 0 columns, or a wrist shorter than the clasp", () => {
    expect(count(10, 0)).toBe("too_small");
    expect(count(0, 10)).toBe("too_small");
    expect(planSize({ mode: "wrist", stitch: "loom", bead: "round-11", wristCm: 0.5, easeCm: 0, claspMm: 10, cols: 10 }).problem).toBe(
      "too_small",
    );
    expect(count(1, 1)).toBeNull();
  });

  it("too_long by wrist: stringing Round 15/0 (H 1.0 mm) on a 120 cm wrist needs > 1000 beads", () => {
    const p = planSize({ mode: "wrist", stitch: "stringing", bead: "round-15", wristCm: 120, easeCm: 1.5, claspMm: 10 });
    expect(p.problem).toBe("too_long");
  });
});

describe("threadEstimate (A5)", () => {
  it("loom: cols + 1 warps of (beadwork + 50 cm), rounded up to 5 cm; weft = rows x 2 x width x 1.15", () => {
    const t = threadEstimate({ stitch: "loom", cord: null, cols: 10, rows: 79, beadworkLengthMm: 165, widthMm: 14.3 });
    expect(t.kind).toBe("loom");
    expect(t.warps).toEqual({ count: 11, eachCm: 70 }); // 16.5 + 50 = 66.5 -> 70
    expect(t.weftCm).toBe(260); // 79 x 2 x 14.3 mm x 1.15 = 259.8 cm -> 260
    expect(t.totalCm).toBe(11 * 70 + 260);
  });

  it("near miss: a length already on a 5 cm step is not rounded up again", () => {
    const t = threadEstimate({ stitch: "loom", cord: null, cols: 4, rows: 10, beadworkLengthMm: 150, widthMm: 5 });
    expect(t.warps).toEqual({ count: 5, eachCm: 65 }); // 15 + 50 = 65 exactly
  });

  it("wire: length + 20 cm; elastic: length + 15 cm; rounded up to 5 cm", () => {
    const wire = threadEstimate({ stitch: "stringing", cord: "wire", cols: 1, rows: 115, beadworkLengthMm: 165, widthMm: 2.1 });
    expect(wire.kind).toBe("wire");
    expect(wire.totalCm).toBe(40); // 16.5 + 20 = 36.5 -> 40
    expect(wire.warps).toBeUndefined();
    const elastic = threadEstimate({ stitch: "stringing", cord: "elastic", cols: 1, rows: 115, beadworkLengthMm: 165, widthMm: 2.1 });
    expect(elastic.kind).toBe("elastic");
    expect(elastic.totalCm).toBe(35); // 16.5 + 15 = 31.5 -> 35
    expect(threadEstimate({ stitch: "stringing", cord: "wire", cols: 1, rows: 100, beadworkLengthMm: 150, widthMm: 2.1 }).totalCm).toBe(35);
  });
});

// ─── Phase 3a (plan docs/plans/beadbrush-parity-phase-3a.md §3.6; §6 "test/beading-sizing.test.ts"; G2, G5) ──
// Written red first in step 3a.2. Cylinder 11/0 (Delica row): D 1.6 mm, H 1.3 mm. Wrist 16, ease 1.5, clasp 10:
// target beadwork 165 mm. Expected values are the plan's worked example.
describe("planSize: peyote and brick (3a)", () => {
  const wrist = { mode: "wrist" as const, bead: "cyl-11" as const, wristCm: 16, easeCm: 1.5, claspMm: 10 };

  it("peyote, wrist, 10 columns: rows 103, beadwork 165.6 mm, finished 175.6 mm, width 13 mm", () => {
    const p = planSize({ ...wrist, stitch: "peyote", cols: 10 });
    expect(p).toMatchObject({ cols: 10, rows: 103, problem: null });
    expect(p.beadworkLengthMm).toBeCloseTo(165.6, 9);
    expect(p.finishedLengthMm).toBeCloseTo(175.6, 9);
    expect(p.widthMm).toBeCloseTo(13, 9);
  });

  it("peyote, wrist, width 13 mm: 10 columns", () => {
    expect(planSize({ ...wrist, stitch: "peyote", widthMm: 13 })).toMatchObject({ cols: 10, rows: 103 });
  });

  it("brick, wrist, 10 columns: rows 127, beadwork 165.1 mm, width 16.8 mm", () => {
    const p = planSize({ ...wrist, stitch: "brick", cols: 10 });
    expect(p).toMatchObject({ cols: 10, rows: 127, problem: null });
    expect(p.beadworkLengthMm).toBeCloseTo(165.1, 9);
    expect(p.finishedLengthMm).toBeCloseTo(175.1, 9);
    expect(p.widthMm).toBeCloseTo(16.8, 9);
  });

  it("brick, wrist, width 17 mm: 10 columns, round((17 − 0.8) / 1.6) (not 11, as round(17 / 1.6) would give)", () => {
    expect(planSize({ ...wrist, stitch: "brick", widthMm: 17 }).cols).toBe(10);
    // Second point: (18.4 − 0.8) / 1.6 = 11; without the half-bead it would be round(11.5) = 12.
    expect(planSize({ ...wrist, stitch: "brick", widthMm: 18.4 }).cols).toBe(11);
  });

  it("count mode keeps grid rows: peyote 10 × 10 → beadwork 16.8 mm, width 13; brick 10 × 10 → 13 mm, width 16.8", () => {
    const p = planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 10, rows: 10 });
    expect(p).toMatchObject({ cols: 10, rows: 10, problem: null });
    expect(p.beadworkLengthMm).toBeCloseTo(16.8, 9);
    expect(p.widthMm).toBeCloseTo(13, 9);
    const b = planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 10, rows: 10 });
    expect(b).toMatchObject({ cols: 10, rows: 10, problem: null });
    expect(b.beadworkLengthMm).toBeCloseTo(13, 9);
    expect(b.widthMm).toBeCloseTo(16.8, 9);
  });

  it("too_small for 1 column on peyote and brick (count and wrist); near miss: 2 columns is fine", () => {
    for (const stitch of ["peyote", "brick"] as const) {
      expect(planSize({ mode: "count", stitch, bead: "cyl-11", cols: 1, rows: 10 }).problem, stitch).toBe("too_small");
      expect(planSize({ ...wrist, stitch, cols: 1 }).problem, stitch).toBe("too_small");
      expect(planSize({ mode: "count", stitch, bead: "cyl-11", cols: 2, rows: 10 }).problem, stitch).toBeNull();
    }
    // Loom keeps 1 column as valid (near miss for the new rule).
    expect(planSize({ mode: "count", stitch: "loom", bead: "cyl-11", cols: 1, rows: 10 }).problem).toBeNull();
  });
});

// Spec #137, ticket #141 (story 4, 5; D10): the width comes out as a whole number of Stitch groups. Cylinder 11/0:
// H 1.3 mm, D 1.6 mm; wrist 16, ease 1.5, clasp 10 (target beadwork 165 mm).
describe("planSize: the width is a multiple of the Drop count (peyote)", () => {
  const wrist = { mode: "wrist" as const, bead: "cyl-11" as const, wristCm: 16, easeCm: 1.5, claspMm: 10, stitch: "peyote" as const };

  it("typed columns round to the nearest multiple of the Drop count, a tie going up", () => {
    // 2-drop: 9 → 10 (nearer than 8? 9 is one from 8 and one from 10: the tie goes up), 11 → 12, 10 stays.
    for (const [typed, want] of [
      [10, 10],
      [11, 12],
      [9, 10],
      [12, 12],
    ] as const) {
      expect(planSize({ ...wrist, cols: typed, drop: 2 }).cols, `2-drop ${typed}`).toBe(want);
    }
    // 3-drop: 10 → 9 (nearer than 12), 11 → 12, 13 → 12, 14 → 15.
    for (const [typed, want] of [
      [10, 9],
      [11, 12],
      [13, 12],
      [14, 15],
      [12, 12],
    ] as const) {
      expect(planSize({ ...wrist, cols: typed, drop: 3 }).cols, `3-drop ${typed}`).toBe(want);
    }
  });

  it("a width in mm rounds the same way: 13 mm is 10 columns, so 2-drop keeps 10 and 3-drop gives 9", () => {
    expect(planSize({ ...wrist, widthMm: 13, drop: 1 }).cols).toBe(10);
    expect(planSize({ ...wrist, widthMm: 13, drop: 2 }).cols).toBe(10);
    expect(planSize({ ...wrist, widthMm: 13, drop: 3 }).cols).toBe(9);
  });

  it("count mode rounds too, and the width in mm follows the rounded columns", () => {
    const p = planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 11, rows: 10, drop: 3 });
    expect(p).toMatchObject({ cols: 12, rows: 10, problem: null });
    expect(p.widthMm).toBeCloseTo(15.6, 9);
  });

  it("an absent drop is 1: no rounding, as before", () => {
    expect(planSize({ ...wrist, cols: 7 }).cols).toBe(7);
    expect(planSize({ ...wrist, cols: 7, drop: 1 }).cols).toBe(7);
  });

  it("a width that rounds up to two whole Stitch groups is not too small: 3 columns of a 2-drop make 4", () => {
    expect(planSize({ ...wrist, cols: 3, drop: 2 })).toMatchObject({ cols: 4, problem: null });
  });

  it("2-drop needs 4 columns and 3-drop needs 6: a width that rounds to one group (2 or 3 columns) is too_small", () => {
    expect(planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 2, rows: 10, drop: 2 })).toMatchObject({
      cols: 2,
      problem: "too_small",
    });
    expect(planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 4, rows: 10, drop: 2 })).toMatchObject({
      cols: 4,
      problem: null,
    });
    expect(planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 3, rows: 10, drop: 3 })).toMatchObject({
      cols: 3,
      problem: "too_small",
    });
    expect(planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 6, rows: 10, drop: 3 })).toMatchObject({
      cols: 6,
      problem: null,
    });
    expect(planSize({ mode: "count", stitch: "peyote", bead: "cyl-11", cols: 4, rows: 10, drop: 3 })).toMatchObject({
      cols: 3,
      problem: "too_small",
    });
  });

  it("loom and stringing ignore the Drop count", () => {
    expect(planSize({ mode: "count", stitch: "loom", bead: "cyl-11", cols: 7, rows: 10, drop: 3 }).cols).toBe(7);
    expect(planSize({ mode: "count", stitch: "stringing", bead: "cyl-11", cols: 1, rows: 10, drop: 3 }).cols).toBe(1);
  });
});

// Spec #137, ticket #142 (story 4, 5; D10, D12): brick comes out in whole Stitch groups too, and its width holds the
// row stagger drop·D/2 (not D/2). Cylinder 11/0: H 1.3 mm, D 1.6 mm.
describe("planSize: the width of a brick design is a multiple of the Drop count", () => {
  const wrist = { mode: "wrist" as const, bead: "cyl-11" as const, wristCm: 16, easeCm: 1.5, claspMm: 10, stitch: "brick" as const };

  it("typed columns round to the nearest multiple of the Drop count, a tie going up", () => {
    for (const [typed, want] of [
      [10, 10],
      [11, 12],
      [9, 10],
    ] as const) {
      expect(planSize({ ...wrist, cols: typed, drop: 2 }).cols, `2-drop ${typed}`).toBe(want);
    }
    for (const [typed, want] of [
      [10, 9],
      [11, 12],
      [14, 15],
    ] as const) {
      expect(planSize({ ...wrist, cols: typed, drop: 3 }).cols, `3-drop ${typed}`).toBe(want);
    }
    expect(planSize({ ...wrist, cols: 7 }).cols, "absent drop").toBe(7);
  });

  it("a width in mm takes the stagger drop·D/2 off before counting columns: 18 mm is 11, 10 and 9 columns", () => {
    // 1-drop (18 − 0.8) ÷ 1.6 = 10.75 → 11; 2-drop (18 − 1.6) ÷ 1.6 = 10.25 → 10; 3-drop (18 − 2.4) ÷ 1.6 = 9.75 → 10 → 9 whole groups.
    expect(planSize({ ...wrist, widthMm: 18, drop: 1 }).cols).toBe(11);
    expect(planSize({ ...wrist, widthMm: 18, drop: 2 }).cols).toBe(10);
    expect(planSize({ ...wrist, widthMm: 18, drop: 3 }).cols).toBe(9);
  });

  it("the width in mm follows the whole rows: cols·D + drop·D/2", () => {
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 10, rows: 10, drop: 2 }).widthMm).toBeCloseTo(17.6, 9);
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 9, rows: 10, drop: 3 }).widthMm).toBeCloseTo(16.8, 9);
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 10, rows: 10 }).widthMm).toBeCloseTo(16.8, 9);
    // near miss: a brick of one row has no stagger
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 9, rows: 1, drop: 3 }).widthMm).toBeCloseTo(14.4, 9);
  });

  it("the length does not depend on the Drop count: a brick row is one bead (H) tall", () => {
    const one = planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 6, rows: 10, drop: 1 });
    const three = planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 6, rows: 10, drop: 3 });
    expect(three.beadworkLengthMm).toBeCloseTo(one.beadworkLengthMm, 9);
    expect(three.beadworkLengthMm).toBeCloseTo(13, 9);
  });

  it("2-drop needs 4 columns and 3-drop 6: one Stitch group is too_small, two are fine", () => {
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 2, rows: 10, drop: 2 }).problem).toBe("too_small");
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 4, rows: 10, drop: 2 }).problem).toBeNull();
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 3, rows: 10, drop: 3 }).problem).toBe("too_small");
    expect(planSize({ mode: "count", stitch: "brick", bead: "cyl-11", cols: 6, rows: 10, drop: 3 }).problem).toBeNull();
  });
});
