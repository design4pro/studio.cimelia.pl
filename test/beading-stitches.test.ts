/**
 * Stitch geometry and rules (plan docs/plans/beadbrush-parity-phase-3a.md §3.2, §3.3; §6 "test/beading-stitches.test.ts";
 * acceptance G3, G4, G7, G8, G9, G10, G11, G12). Pure module, written red first in step 3a.2.
 *
 * Expected values are literals from the plan's tables and worked examples (§3.2 table, §3.3 fixtures, confirmed by
 * the user as D1–D4 on 2026-12-04), or brute force over the drawn boxes (a different path from the rules code).
 *
 * Bead used throughout: H (beadW, along the hole) 1.3 mm, D (beadH, diameter) 1.6 mm, so D/2 = 0.8.
 * Cell i: column c = i % cols, grid row k = floor(i / cols), k = 0 at the top.
 */
import { describe, expect, it } from "vitest";
import {
  colsProblems,
  minCols,
  mirrorHalfBeadOff,
  neighbourTable,
  stitchLayout,
  stitchRules,
  type ChartRow,
  type Corner,
  type StartMethod,
} from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
type Stitch = "loom" | "peyote" | "brick" | "stringing";
type Box = { x: number; y: number; w: number; h: number };

const layout = (stitch: Stitch, cols: number, rows: number) => stitchLayout({ stitch, cols, rows, beadW: H, beadH: D });

function expectBox(b: Box, x: number, y: number, w: number, h: number, label = "") {
  expect(b.x, `${label} x`).toBeCloseTo(x, 9);
  expect(b.y, `${label} y`).toBeCloseTo(y, 9);
  expect(b.w, `${label} w`).toBeCloseTo(w, 9);
  expect(b.h, `${label} h`).toBeCloseTo(h, 9);
}

/** Deterministic PRNG (mulberry32), so the 40 rectangles are the same on every run. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EPS = 1e-7;
/** Brute force: does box b overlap [x0, x1) × [y0, y1) by a positive area (touching an edge does not count)? */
const overlaps = (b: Box, x0: number, y0: number, x1: number, y1: number) =>
  b.x < x1 - EPS && b.x + b.w > x0 + EPS && b.y < y1 - EPS && b.y + b.h > y0 + EPS;
/** Brute force: do two boxes share an edge of positive length? */
function shareEdge(a: Box, b: Box): boolean {
  const ySpan = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const xSpan = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const vertical = Math.abs(a.x + a.w - b.x) < EPS || Math.abs(b.x + b.w - a.x) < EPS;
  const horizontal = Math.abs(a.y + a.h - b.y) < EPS || Math.abs(b.y + b.h - a.y) < EPS;
  return (vertical && ySpan > EPS) || (horizontal && xSpan > EPS);
}

// ─── §3.2 table: boxes, sizes ─────────────────────────────────────────────────────────────────────────

describe("stitchLayout: boxes and sizes (§3.2 table)", () => {
  it("loom 3 × 2: H × D boxes, no offset; width = cols·H, height = rows·D; widthMm, lengthMm = width, height", () => {
    const l = layout("loom", 3, 2);
    expect(l).toMatchObject({ stitch: "loom", kind: "grid", cols: 3, rows: 2 });
    expectBox(l.box(4), 1.3, 1.6, 1.3, 1.6, "box 4");
    expect(l.width).toBeCloseTo(3.9, 9);
    expect(l.height).toBeCloseTo(3.2, 9);
    expect(l.widthMm).toBeCloseTo(3.9, 9);
    expect(l.lengthMm).toBeCloseTo(3.2, 9);
  });

  it("peyote 2 × 3 (cols 2): odd columns half a bead lower; height = rows·D + D/2", () => {
    const l = layout("peyote", 2, 3);
    expect(l).toMatchObject({ stitch: "peyote", kind: "grid", cols: 2, rows: 3 });
    expectBox(l.box(0), 0, 0, 1.3, 1.6, "box 0 (c0 k0)");
    expectBox(l.box(1), 1.3, 0.8, 1.3, 1.6, "box 1 (c1 k0, offset)");
    expectBox(l.box(2), 0, 1.6, 1.3, 1.6, "box 2 (c0 k1)");
    expectBox(l.box(5), 1.3, 4.0, 1.3, 1.6, "box 5 (c1 k2, offset)");
    expect(l.width).toBeCloseTo(2.6, 9);
    expect(l.height).toBeCloseTo(5.6, 9);
    expect(l.widthMm).toBeCloseTo(2.6, 9);
    expect(l.lengthMm).toBeCloseTo(5.6, 9);
  });

  it("peyote 7 × 2 (odd count): the last column (6, even) is not offset, column 5 is", () => {
    const l = layout("peyote", 7, 2);
    expectBox(l.box(6), 7.8, 0, 1.3, 1.6, "box 6 (c6 k0)");
    expectBox(l.box(13), 7.8, 1.6, 1.3, 1.6, "box 13 (c6 k1)");
    expectBox(l.box(5), 6.5, 0.8, 1.3, 1.6, "box 5 (c5 k0, offset)");
    expect(l.width).toBeCloseTo(9.1, 9);
    expect(l.height).toBeCloseTo(4.0, 9);
  });

  it("brick 3 × 1 (rows 1): D × H boxes; no half-bead added to the width with one row", () => {
    const l = layout("brick", 3, 1);
    expect(l).toMatchObject({ stitch: "brick", kind: "grid", cols: 3, rows: 1 });
    expectBox(l.box(2), 3.2, 0, 1.6, 1.3, "box 2");
    expect(l.width).toBeCloseTo(4.8, 9);
    expect(l.height).toBeCloseTo(1.3, 9);
    expect(l.widthMm).toBeCloseTo(4.8, 9);
    expect(l.lengthMm).toBeCloseTo(1.3, 9);
  });

  it("brick 3 × 2 (rows 2): odd rows half a bead right; width = cols·D + D/2", () => {
    const l = layout("brick", 3, 2);
    expectBox(l.box(0), 0, 0, 1.6, 1.3, "box 0 (c0 k0)");
    expectBox(l.box(3), 0.8, 1.3, 1.6, 1.3, "box 3 (c0 k1, offset)");
    expectBox(l.box(5), 4.0, 1.3, 1.6, 1.3, "box 5 (c2 k1, offset)");
    expect(l.width).toBeCloseTo(5.6, 9);
    expect(l.height).toBeCloseTo(2.6, 9);
    expect(l.widthMm).toBeCloseTo(5.6, 9);
    expect(l.lengthMm).toBeCloseTo(2.6, 9);
  });

  it("stringing 10 beads: kind strand; widthMm = D, lengthMm = cells·H", () => {
    const s = stitchLayout({ stitch: "stringing", cols: 1, rows: 10, beadW: 1.5, beadH: 2.2, wrap: 4 });
    expect(s).toMatchObject({ stitch: "stringing", kind: "strand", cols: 1, rows: 10 });
    expect(s.widthMm).toBeCloseTo(2.2, 9);
    expect(s.lengthMm).toBeCloseTo(15, 9);
  });
});

// ─── cellAt ───────────────────────────────────────────────────────────────────────────────────────────

describe("stitchLayout: cellAt (G3, G4)", () => {
  const cases: [Stitch, number, number][] = [
    ["loom", 3, 2],
    ["peyote", 4, 3],
    ["peyote", 5, 3],
    ["brick", 4, 3],
    ["brick", 4, 4],
  ];

  for (const [stitch, cols, rows] of cases) {
    it(`${stitch} ${cols} × ${rows}: every bead centre, and 1e-6 mm inside each of its edges, gives that bead`, () => {
      const l = layout(stitch, cols, rows);
      for (let i = 0; i < cols * rows; i++) {
        const b = l.box(i);
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        expect(l.cellAt(cx, cy), `centre of ${i}`).toBe(i);
        expect(l.cellAt(b.x + 1e-6, cy), `left edge of ${i}`).toBe(i);
        expect(l.cellAt(b.x + b.w - 1e-6, cy), `right edge of ${i}`).toBe(i);
        expect(l.cellAt(cx, b.y + 1e-6), `top edge of ${i}`).toBe(i);
        expect(l.cellAt(cx, b.y + b.h - 1e-6), `bottom edge of ${i}`).toBe(i);
      }
    });
  }

  it("peyote: the notch above an odd column is -1; near miss: just below the notch is that column's top bead", () => {
    const l = layout("peyote", 2, 3);
    expect(l.cellAt(1.3 + 0.65, 0.4)).toBe(-1);
    expect(l.cellAt(1.3 + 0.65, 0.8 + 1e-6)).toBe(1);
  });

  it("peyote: the gap below an even column (its last bead ends D/2 above the drawing's bottom) is -1", () => {
    const l = layout("peyote", 2, 3);
    expect(l.cellAt(0.65, 4.8 + 0.4)).toBe(-1);
    expect(l.cellAt(0.65, 4.8 - 1e-6)).toBe(4); // near miss: still c0 k2
    expect(l.cellAt(1.3 + 0.65, 4.8 + 0.4)).toBe(5); // the odd column reaches the bottom
  });

  it("brick: the notch beside an odd row (left end) is -1; near miss: just right of it is that row's first bead", () => {
    const l = layout("brick", 3, 2);
    expect(l.cellAt(0.4, 1.3 + 0.65)).toBe(-1);
    expect(l.cellAt(0.8 + 1e-6, 1.3 + 0.65)).toBe(3);
  });

  it("brick: the gap at the right end of an even row is -1; near miss: the even row's last bead", () => {
    const l = layout("brick", 3, 2);
    expect(l.cellAt(4.8 + 0.4, 0.65)).toBe(-1);
    expect(l.cellAt(4.8 - 1e-6, 0.65)).toBe(2);
    expect(l.cellAt(4.8 + 0.4, 1.3 + 0.65)).toBe(5); // the odd row reaches the right edge
  });

  it("points outside the drawing give -1 for every stitch", () => {
    for (const [stitch, cols, rows] of cases) {
      const l = layout(stitch, cols, rows);
      expect(l.cellAt(-0.01, 0.5), stitch).toBe(-1);
      expect(l.cellAt(0.5, -0.01), stitch).toBe(-1);
      expect(l.cellAt(l.width + 0.01, 0.5), stitch).toBe(-1);
      expect(l.cellAt(0.5, l.height + 0.01), stitch).toBe(-1);
      expect(l.cellAt(100, 100), stitch).toBe(-1);
    }
  });
});

// ─── cellsIn ──────────────────────────────────────────────────────────────────────────────────────────

describe("stitchLayout: cellsIn equals a brute-force overlap scan", () => {
  const cases: [Stitch, number, number][] = [
    ["loom", 7, 5],
    ["peyote", 6, 5],
    ["peyote", 7, 5],
    ["brick", 6, 5],
    ["brick", 7, 4],
  ];
  for (const [stitch, cols, rows] of cases) {
    it(`${stitch} ${cols} × ${rows}: 40 fixed rectangles`, () => {
      const l = layout(stitch, cols, rows);
      const rand = rng(cols * 1000 + rows * 10 + stitch.length);
      for (let n = 0; n < 40; n++) {
        const x0 = -1 + rand() * (l.width + 2);
        const y0 = -1 + rand() * (l.height + 2);
        const x1 = x0 + rand() * (l.width / 2);
        const y1 = y0 + rand() * (l.height / 2);
        const want: number[] = [];
        for (let i = 0; i < cols * rows; i++) if (overlaps(l.box(i), x0, y0, x1, y1)) want.push(i);
        expect([...l.cellsIn(x0, y0, x1, y1)], `rect ${n}: [${x0}, ${x1}) × [${y0}, ${y1})`).toEqual(want);
      }
    });
  }

  it("near miss: a rectangle that only touches a box's edge does not include it (peyote and brick)", () => {
    // Peyote 2 × 3: [0, 1.3) × [0, 1.6) is exactly box 0; box 1 (x from 1.3) only touches it.
    expect([...layout("peyote", 2, 3).cellsIn(0, 0, 1.3, 1.6)]).toEqual([0]);
    // Brick 3 × 2: [0, 1.6) × [0, 1.3) is exactly box 0; box 3 (y from 1.3) and box 1 (x from 1.6) only touch it.
    expect([...layout("brick", 3, 2).cellsIn(0, 0, 1.6, 1.3)]).toEqual([0]);
  });

  it("a rectangle covering the whole drawing lists every cell in index order", () => {
    const l = layout("peyote", 7, 5);
    expect([...l.cellsIn(-1, -1, l.width + 1, l.height + 1)]).toEqual(Array.from({ length: 35 }, (_, i) => i));
  });
});

// ─── Neighbours ───────────────────────────────────────────────────────────────────────────────────────

function neighbours(stitch: Stitch, cols: number, rows: number, i: number): number[] {
  const out: number[] = [];
  stitchRules({ stitch, cols, rows }).forEachNeighbour(i, (j) => out.push(j));
  return out;
}

describe("stitchRules: forEachNeighbour (G7)", () => {
  const cases: [Stitch, number, number][] = [
    ["peyote", 4, 3],
    ["peyote", 5, 3],
    ["brick", 4, 3],
    ["brick", 4, 4],
    ["loom", 4, 3],
  ];
  for (const [stitch, cols, rows] of cases) {
    it(`${stitch} ${cols} × ${rows}: every cell's neighbours are the beads whose boxes share an edge; each once; symmetric`, () => {
      const l = layout(stitch, cols, rows);
      const n = cols * rows;
      const sets: Set<number>[] = [];
      for (let i = 0; i < n; i++) {
        const got = neighbours(stitch, cols, rows, i);
        expect(new Set(got).size, `cell ${i} visits a neighbour twice: ${got}`).toBe(got.length);
        const want: number[] = [];
        for (let j = 0; j < n; j++) if (j !== i && shareEdge(l.box(i), l.box(j))) want.push(j);
        expect(
          [...got].sort((a, b) => a - b),
          `cell ${i}`,
        ).toEqual(want);
        sets.push(new Set(got));
      }
      for (let i = 0; i < n; i++) for (const j of sets[i]) expect(sets[j].has(i), `${i} → ${j} but not back`).toBe(true);
    });
  }

  const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
  it("peyote 4 × 3: cell 5 (odd column) → {1, 4, 6, 8, 9, 10}", () => {
    expect(sorted(neighbours("peyote", 4, 3, 5))).toEqual([1, 4, 6, 8, 9, 10]);
  });
  it("peyote 4 × 3: cell 6 (even column) → {1, 2, 3, 5, 7, 10}; near miss: 9 is not a neighbour of 6", () => {
    const n6 = neighbours("peyote", 4, 3, 6);
    expect(sorted(n6)).toEqual([1, 2, 3, 5, 7, 10]);
    expect(n6).not.toContain(9);
  });
  it("brick 4 × 3: cell 5 (odd row) → {1, 2, 4, 6, 9, 10}", () => {
    expect(sorted(neighbours("brick", 4, 3, 5))).toEqual([1, 2, 4, 6, 9, 10]);
  });
  it("brick 4 × 3: cell 9 (even row, last row) → {4, 5, 8, 10}; near miss: 6 is not a neighbour of 9", () => {
    const n9 = neighbours("brick", 4, 3, 9);
    expect(sorted(n9)).toEqual([4, 5, 8, 10]);
    expect(n9).not.toContain(6);
  });
  it("loom stays 4-neighbour: cell 5 of 4 × 3 → {1, 4, 6, 9}", () => {
    expect(sorted(neighbours("loom", 4, 3, 5))).toEqual([1, 4, 6, 9]);
  });
  it("stringing: i ± 1 only", () => {
    expect(sorted(neighbours("stringing", 1, 10, 4))).toEqual([3, 5]);
    expect(sorted(neighbours("stringing", 1, 10, 0))).toEqual([1]);
    expect(sorted(neighbours("stringing", 1, 10, 9))).toEqual([8]);
  });
});

// ─── Start corners and the chart (§3.3) ───────────────────────────────────────────────────────────────

describe("stitchRules: kind, chartRowCount, startCorners (G11)", () => {
  it("kind and chartRowCount per stitch", () => {
    expect(stitchRules({ stitch: "loom", cols: 3, rows: 2 })).toMatchObject({ kind: "grid", chartRowCount: 2, cols: 3, rows: 2 });
    expect(stitchRules({ stitch: "peyote", cols: 6, rows: 4 })).toMatchObject({ kind: "grid", chartRowCount: 8 });
    expect(stitchRules({ stitch: "brick", cols: 5, rows: 3 })).toMatchObject({ kind: "grid", chartRowCount: 3 });
    expect(stitchRules({ stitch: "stringing", cols: 1, rows: 10 })).toMatchObject({ kind: "strand", chartRowCount: 1 });
  });

  it("canAutoTurn: only the stitches whose Lines alternate direction (peyote, brick), never loom or stringing", () => {
    expect(stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).canAutoTurn).toBe(true);
    expect(stitchRules({ stitch: "brick", cols: 5, rows: 3 }).canAutoTurn).toBe(true);
    expect(stitchRules({ stitch: "loom", cols: 3, rows: 2 }).canAutoTurn).toBe(false);
    expect(stitchRules({ stitch: "stringing", cols: 1, rows: 10 }).canAutoTurn).toBe(false);
  });

  it("startCorners, default first: loom all 4; peyote even BL, TR; peyote odd TL, TR; brick all 4 from BL; stringing TL", () => {
    expect(stitchRules({ stitch: "loom", cols: 3, rows: 2 }).startCorners).toEqual([
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
    ]);
    expect(stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).startCorners).toEqual(["bottom-left", "top-right"]);
    expect(stitchRules({ stitch: "peyote", cols: 2, rows: 4 }).startCorners).toEqual(["bottom-left", "top-right"]);
    expect(stitchRules({ stitch: "peyote", cols: 7, rows: 4 }).startCorners).toEqual(["top-left", "top-right"]);
    expect(stitchRules({ stitch: "brick", cols: 5, rows: 3 }).startCorners).toEqual([
      "bottom-left",
      "bottom-right",
      "top-left",
      "top-right",
    ]);
    expect(stitchRules({ stitch: "stringing", cols: 1, rows: 10 }).startCorners).toEqual(["top-left"]);
  });
});

type Line = [rows: number[], dir: "ltr" | "rtl", cells: number[]];
const plain = (chart: ChartRow[]): Line[] => chart.map((r) => [[...r.rows], r.dir, [...r.cells]]);
const range = (a: number, b: number) =>
  a <= b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : Array.from({ length: a - b + 1 }, (_, i) => a - i);

describe("stitchRules.chart: the §3.3 worked examples (D1–D4)", () => {
  const fixtures: [Stitch, number, number, Corner, Line[]][] = [
    [
      "peyote",
      6,
      4,
      "bottom-left",
      [
        [[1, 2], "ltr", [18, 19, 20, 21, 22, 23]],
        [[3], "rtl", [17, 15, 13]],
        [[4], "ltr", [12, 14, 16]],
        [[5], "rtl", [11, 9, 7]],
        [[6], "ltr", [6, 8, 10]],
        [[7], "rtl", [5, 3, 1]],
        [[8], "ltr", [0, 2, 4]],
      ],
    ],
    [
      "peyote",
      6,
      4,
      "top-right",
      [
        [[1, 2], "rtl", [5, 4, 3, 2, 1, 0]],
        [[3], "ltr", [6, 8, 10]],
        [[4], "rtl", [11, 9, 7]],
        [[5], "ltr", [12, 14, 16]],
        [[6], "rtl", [17, 15, 13]],
        [[7], "ltr", [18, 20, 22]],
        [[8], "rtl", [23, 21, 19]],
      ],
    ],
    [
      "peyote",
      7,
      4,
      "top-left",
      [
        [[1, 2], "ltr", [0, 1, 2, 3, 4, 5, 6]],
        [[3], "rtl", [13, 11, 9, 7]],
        [[4], "ltr", [8, 10, 12]],
        [[5], "rtl", [20, 18, 16, 14]],
        [[6], "ltr", [15, 17, 19]],
        [[7], "rtl", [27, 25, 23, 21]],
        [[8], "ltr", [22, 24, 26]],
      ],
    ],
    [
      "peyote",
      7,
      4,
      "top-right",
      [
        [[1, 2], "rtl", [6, 5, 4, 3, 2, 1, 0]],
        [[3], "ltr", [7, 9, 11, 13]],
        [[4], "rtl", [12, 10, 8]],
        [[5], "ltr", [14, 16, 18, 20]],
        [[6], "rtl", [19, 17, 15]],
        [[7], "ltr", [21, 23, 25, 27]],
        [[8], "rtl", [26, 24, 22]],
      ],
    ],
    [
      "brick",
      5,
      3,
      "bottom-left",
      [
        [[1], "ltr", range(10, 14)],
        [[2], "rtl", [9, 8, 7, 6, 5]],
        [[3], "ltr", range(0, 4)],
      ],
    ],
    [
      "brick",
      5,
      3,
      "top-right",
      [
        [[1], "rtl", range(4, 0)],
        [[2], "ltr", range(5, 9)],
        [[3], "rtl", range(14, 10)],
      ],
    ],
    [
      "loom",
      3,
      2,
      "bottom-right",
      [
        [[1], "rtl", [5, 4, 3]],
        [[2], "rtl", [2, 1, 0]],
      ],
    ],
    [
      "loom",
      3,
      2,
      "top-left",
      [
        [[1], "ltr", [0, 1, 2]],
        [[2], "ltr", [3, 4, 5]],
      ],
    ],
  ];
  for (const [stitch, cols, rows, corner, want] of fixtures) {
    it(`${stitch} ${cols} × ${rows}, ${corner}`, () => {
      expect(plain(stitchRules({ stitch, cols, rows }).chart(corner))).toEqual(want);
    });
  }

  it("stringing: one line, rows [], ltr, every bead in order", () => {
    expect(plain(stitchRules({ stitch: "stringing", cols: 1, rows: 5 }).chart("top-left"))).toEqual([[[], "ltr", [0, 1, 2, 3, 4]]]);
  });

  const nearMisses: [Stitch, number, number, Corner][] = [
    ["peyote", 6, 4, "bottom-right"],
    ["peyote", 6, 4, "top-left"],
    ["peyote", 7, 4, "bottom-left"],
    ["peyote", 7, 4, "bottom-right"],
    ["stringing", 1, 5, "bottom-left"],
  ];
  for (const [stitch, cols, rows, corner] of nearMisses) {
    it(`near miss: ${stitch} ${cols} × ${rows} from ${corner} is a RangeError`, () => {
      expect(() => stitchRules({ stitch, cols, rows }).chart(corner)).toThrow(RangeError);
    });
  }
});

describe("stitchRules.chart: property over sizes and corners", () => {
  it("loom, peyote, brick, cols 2…7, rows 1…5, every valid corner: each cell once; rows run 1…chartRowCount", () => {
    for (const stitch of ["loom", "peyote", "brick"] as const) {
      for (let cols = 2; cols <= 7; cols++) {
        for (let rows = 1; rows <= 5; rows++) {
          const rules = stitchRules({ stitch, cols, rows });
          for (const corner of rules.startCorners) {
            const label = `${stitch} ${cols} × ${rows} ${corner}`;
            const chart = rules.chart(corner);
            const cells = chart.flatMap((r) => [...r.cells]);
            expect(cells.length, label).toBe(cols * rows);
            expect(
              [...cells].sort((a, b) => a - b),
              label,
            ).toEqual(range(0, cols * rows - 1));
            expect(
              chart.flatMap((r) => [...r.rows]),
              label,
            ).toEqual(range(1, rules.chartRowCount));
            for (const r of chart) expect(["ltr", "rtl"], label).toContain(r.dir);
          }
        }
      }
    }
  });

  it("stringing, 1…5 beads: one line with every bead once", () => {
    for (let n = 1; n <= 5; n++) {
      const chart = stitchRules({ stitch: "stringing", cols: 1, rows: n }).chart("top-left");
      expect(chart.length).toBe(1);
      expect([...chart[0].cells]).toEqual(range(0, n - 1));
    }
  });
});

// ─── Resize and row-shift rules (G8, G9) ──────────────────────────────────────────────────────────────

describe("stitchRules: resizeAllowed (G8)", () => {
  const e = (p: Partial<{ top: number; bottom: number; left: number; right: number }>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...p });

  it("peyote: left −2 and +2 allowed; near miss: left −1 and +1 refused (they would flip the stagger)", () => {
    const r = stitchRules({ stitch: "peyote", cols: 6, rows: 4 });
    expect(r.resizeAllowed(e({ left: -2 }))).toBe(true);
    expect(r.resizeAllowed(e({ left: 2 }))).toBe(true);
    expect(r.resizeAllowed(e({ left: -1 }))).toBe(false);
    expect(r.resizeAllowed(e({ left: 1 }))).toBe(false);
  });
  it("peyote: any change on the right, top and bottom is allowed", () => {
    const r = stitchRules({ stitch: "peyote", cols: 6, rows: 4 });
    for (const p of [{ right: 1 }, { right: -1 }, { top: 1 }, { top: -1 }, { bottom: 3 }, { bottom: -1 }, { left: 2, right: 1, top: 1 }])
      expect(r.resizeAllowed(e(p)), JSON.stringify(p)).toBe(true);
  });
  it("peyote: refused when cols after would be below 2, even with an even left change", () => {
    expect(stitchRules({ stitch: "peyote", cols: 3, rows: 4 }).resizeAllowed(e({ right: -2 }))).toBe(false);
    expect(stitchRules({ stitch: "peyote", cols: 2, rows: 4 }).resizeAllowed(e({ left: -2 }))).toBe(false);
    expect(stitchRules({ stitch: "peyote", cols: 3, rows: 4 }).resizeAllowed(e({ right: -1 }))).toBe(true); // near miss: exactly 2 left
  });

  it("brick: top −2 and +2 allowed; near miss: top −1 and +1 refused", () => {
    const r = stitchRules({ stitch: "brick", cols: 6, rows: 4 });
    expect(r.resizeAllowed(e({ top: -2 }))).toBe(true);
    expect(r.resizeAllowed(e({ top: 2 }))).toBe(true);
    expect(r.resizeAllowed(e({ top: -1 }))).toBe(false);
    expect(r.resizeAllowed(e({ top: 1 }))).toBe(false);
  });
  it("brick: any change on the bottom, left and right is allowed", () => {
    const r = stitchRules({ stitch: "brick", cols: 6, rows: 4 });
    for (const p of [{ bottom: 1 }, { bottom: -1 }, { left: 1 }, { left: -1 }, { right: 1 }, { right: -3 }])
      expect(r.resizeAllowed(e(p)), JSON.stringify(p)).toBe(true);
  });
  it("brick: refused when cols after would be below 2", () => {
    expect(stitchRules({ stitch: "brick", cols: 3, rows: 4 }).resizeAllowed(e({ right: -2 }))).toBe(false);
    expect(stitchRules({ stitch: "brick", cols: 3, rows: 4 }).resizeAllowed(e({ left: -1 }))).toBe(true);
  });

  it("loom: every edge allowed, odd or even", () => {
    const r = stitchRules({ stitch: "loom", cols: 6, rows: 4 });
    for (const p of [{ left: 1 }, { left: -1 }, { top: 1 }, { top: -1 }, { right: 3 }, { bottom: -3 }])
      expect(r.resizeAllowed(e(p)), JSON.stringify(p)).toBe(true);
  });
  it("stringing: only top and bottom (left = right = 0)", () => {
    const r = stitchRules({ stitch: "stringing", cols: 1, rows: 10 });
    expect(r.resizeAllowed(e({ top: 3 }))).toBe(true);
    expect(r.resizeAllowed(e({ bottom: -2 }))).toBe(true);
    expect(r.resizeAllowed(e({ left: 1 }))).toBe(false);
    expect(r.resizeAllowed(e({ right: 1 }))).toBe(false);
  });
});

describe("stitchRules: rowShiftAllowed (G9)", () => {
  it("brick: even shifts only (near miss: ±1, 3)", () => {
    const r = stitchRules({ stitch: "brick", cols: 6, rows: 10 });
    for (const s of [0, 2, -2, 4]) expect(r.rowShiftAllowed(s), `shift ${s}`).toBe(true);
    for (const s of [1, -1, 3, -3]) expect(r.rowShiftAllowed(s), `shift ${s}`).toBe(false);
  });
  it("loom, peyote and stringing: any shift", () => {
    for (const [stitch, cols] of [
      ["loom", 6],
      ["peyote", 6],
      ["stringing", 1],
    ] as const) {
      const r = stitchRules({ stitch, cols, rows: 10 });
      for (const s of [1, -1, 2, 3]) expect(r.rowShiftAllowed(s), `${stitch} shift ${s}`).toBe(true);
    }
  });
});

describe("minCols", () => {
  it("stringing 1, loom 1, peyote 2, brick 2", () => {
    expect(minCols({ stitch: "stringing" })).toBe(1);
    expect(minCols({ stitch: "loom" })).toBe(1);
    expect(minCols({ stitch: "peyote" })).toBe(2);
    expect(minCols({ stitch: "brick" })).toBe(2);
  });

  it("takes the same input object as the rules; an explicit drop of 1 changes nothing", () => {
    expect(minCols({ stitch: "peyote", cols: 8, rows: 4, drop: 1, fringeRows: 0 })).toBe(2);
    expect(minCols({ stitch: "loom", cols: 8, rows: 4, drop: 1, fringeRows: 0 })).toBe(1);
  });

  it("peyote and brick need two Stitch groups: 2 × Drop count; loom and stringing ignore the Drop count", () => {
    expect(minCols({ stitch: "peyote", drop: 2 })).toBe(4);
    expect(minCols({ stitch: "brick", drop: 3 })).toBe(6);
    expect(minCols({ stitch: "loom", drop: 3 })).toBe(1);
    expect(minCols({ stitch: "stringing", drop: 2 })).toBe(1);
  });
});

describe("colsProblems: the column rule the geometry and the schemas share", () => {
  const problems = (stitch: Stitch, cols: number, drop?: number) => colsProblems({ stitch, cols, drop });

  it("Drop count 1 gives today's limits: peyote and brick at least 2, loom at least 1, stringing exactly 1", () => {
    for (const stitch of ["peyote", "brick"] as const) {
      expect(problems(stitch, 1), `${stitch} 1`).toEqual(["At least 2 columns"]);
      expect(problems(stitch, 2), `${stitch} 2`).toEqual([]); // near miss: the smallest valid width
      expect(problems(stitch, 3), `${stitch} 3`).toEqual([]);
    }
    expect(problems("loom", 1)).toEqual([]);
    expect(problems("loom", 0)).toEqual(["At least 1 columns"]);
    expect(problems("stringing", 1)).toEqual([]);
    expect(problems("stringing", 2)).toEqual(["A stringing design has one column"]); // near miss: one too many
    expect(problems("stringing", 0)).toEqual(["A stringing design has one column", "At least 1 columns"]);
  });

  it("an absent drop is 1, the same as an explicit 1", () => {
    for (const cols of [1, 2, 3, 7]) expect(problems("peyote", cols, 1)).toEqual(problems("peyote", cols));
  });

  it("peyote and brick: the column count is a multiple of the Drop count and at least two Stitch groups", () => {
    expect(problems("peyote", 4, 2)).toEqual([]);
    expect(problems("peyote", 6, 2)).toEqual([]);
    expect(problems("peyote", 2, 2)).toEqual(["At least 4 columns"]); // one group only
    expect(problems("peyote", 5, 2)).toEqual(["Columns must be a multiple of 2"]); // near miss: one over a multiple
    expect(problems("peyote", 3, 2)).toEqual(["At least 4 columns", "Columns must be a multiple of 2"]);
    expect(problems("brick", 6, 3)).toEqual([]);
    expect(problems("brick", 7, 3)).toEqual(["Columns must be a multiple of 3"]);
    expect(problems("brick", 3, 3)).toEqual(["At least 6 columns"]);
  });

  it("loom and stringing never read the Drop count", () => {
    expect(problems("loom", 5, 3)).toEqual([]);
    expect(problems("stringing", 1, 2)).toEqual([]);
  });
});

describe("stitch input object: absent drop is 1 and absent fringeRows is 0", () => {
  const cases: [Stitch, number, number][] = [
    ["loom", 3, 2],
    ["peyote", 6, 4],
    ["peyote", 7, 3],
    ["brick", 5, 3],
    ["stringing", 1, 10],
  ];
  for (const [stitch, cols, rows] of cases) {
    it(`${stitch} ${cols} × ${rows}: rules, layout, neighbour table and chart match the explicit drop 1, fringeRows 0`, () => {
      const bare = { stitch, cols, rows };
      const full = { stitch, cols, rows, drop: 1, fringeRows: 0 };
      const a = stitchRules(bare);
      const b = stitchRules(full);
      expect(a.chartRowCount).toBe(b.chartRowCount);
      expect(a.startCorners).toEqual(b.startCorners);
      for (const corner of a.startCorners) expect(plain(a.chart(corner))).toEqual(plain(b.chart(corner)));
      const la = stitchLayout({ ...bare, beadW: H, beadH: D });
      const lb = stitchLayout({ ...full, beadW: H, beadH: D });
      expect([la.width, la.height, la.lengthMm, la.widthMm]).toEqual([lb.width, lb.height, lb.lengthMm, lb.widthMm]);
      for (let i = 0; i < cols * rows; i++) expect(la.box(i)).toEqual(lb.box(i));
      expect(neighbourTable(bare)).toEqual(neighbourTable(full));
      for (const axis of ["h", "v"] as const) {
        expect(mirrorHalfBeadOff({ ...bare, axis })).toBe(mirrorHalfBeadOff({ ...full, axis }));
      }
    });
  }
});

describe("mirrorHalfBeadOff (G10)", () => {
  // Literals from the §3.2 drawing: peyote odd columns sit D/2 lower, brick odd rows D/2 right.
  it("peyote left ↔ right: off on an even column count, exact on an odd one", () => {
    expect(mirrorHalfBeadOff({ stitch: "peyote", cols: 6, rows: 4, axis: "h" })).toBe(true);
    expect(mirrorHalfBeadOff({ stitch: "peyote", cols: 2, rows: 3, axis: "h" })).toBe(true);
    expect(mirrorHalfBeadOff({ stitch: "peyote", cols: 7, rows: 4, axis: "h" })).toBe(false);
    expect(mirrorHalfBeadOff({ stitch: "peyote", cols: 3, rows: 3, axis: "h" })).toBe(false);
  });

  it("peyote top ↔ bottom: always off (the row keeps its column, but the drawing is D/2 taller on one side)", () => {
    for (const [cols, rows] of [
      [6, 4],
      [7, 4],
      [6, 5],
      [7, 5],
      [2, 1],
    ] as const) {
      expect(mirrorHalfBeadOff({ stitch: "peyote", cols, rows, axis: "v" }), `${cols} × ${rows}`).toBe(true);
    }
  });

  it("brick top ↔ bottom: off on an even row count, exact on an odd one", () => {
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 5, rows: 4, axis: "v" })).toBe(true);
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 5, rows: 2, axis: "v" })).toBe(true);
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 5, rows: 3, axis: "v" })).toBe(false);
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 5, rows: 1, axis: "v" })).toBe(false);
  });

  it("brick left ↔ right: off from two rows up, exact on one row (no stagger)", () => {
    for (const [cols, rows] of [
      [5, 2],
      [5, 3],
      [6, 4],
      [6, 5],
    ] as const) {
      expect(mirrorHalfBeadOff({ stitch: "brick", cols, rows, axis: "h" }), `${cols} × ${rows}`).toBe(true);
    }
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 5, rows: 1, axis: "h" })).toBe(false);
  });

  it("loom and stringing: never, on either axis", () => {
    for (const axis of ["h", "v"] as const) {
      for (const [cols, rows] of [
        [6, 4],
        [7, 5],
        [1, 1],
      ] as const) {
        expect(mirrorHalfBeadOff({ stitch: "loom", cols, rows, axis }), `loom ${cols} × ${rows} ${axis}`).toBe(false);
      }
      expect(mirrorHalfBeadOff({ stitch: "stringing", cols: 1, rows: 40, axis }), `stringing ${axis}`).toBe(false);
      expect(mirrorHalfBeadOff({ stitch: "stringing", cols: 1, rows: 41, axis }), `stringing odd ${axis}`).toBe(false);
    }
  });

  // Brute force over the drawn boxes: the grid mirror copy of cell i is exact when its box is the reflection of
  // box(i) across the drawing's centre line. A different path from the rule.
  it("agrees with reflecting every drawn box", () => {
    for (const stitch of ["loom", "peyote", "brick"] as const) {
      for (let cols = 2; cols <= 5; cols++) {
        for (let rows = 1; rows <= 4; rows++) {
          const l = layout(stitch, cols, rows);
          for (const axis of ["h", "v"] as const) {
            let off = false;
            for (let i = 0; i < cols * rows; i++) {
              const c = i % cols;
              const k = Math.floor(i / cols);
              const j = axis === "h" ? k * cols + (cols - 1 - c) : (rows - 1 - k) * cols + c;
              const a = l.box(i);
              const b = l.box(j);
              const rx = axis === "h" ? l.width - a.x - a.w : a.x;
              const ry = axis === "v" ? l.height - a.y - a.h : a.y;
              if (Math.abs(b.x - rx) > 1e-9 || Math.abs(b.y - ry) > 1e-9) off = true;
            }
            expect(mirrorHalfBeadOff({ stitch, cols, rows, axis }), `${stitch} ${cols} × ${rows} ${axis}`).toBe(off);
          }
        }
      }
    }
  });
});

// ─── Start methods (ticket #145, spec #137, claim D13 confirmed 2026-12-09) ────────────────────────────

describe("stitchRules.chart: Start method (D13)", () => {
  // Hand-worked from the §3.2 stagger: peyote height level ℓ = 2k + (c odd ? 1 : 0). The starter strip reads Row 1 on
  // its own, then Row 2 on its own the other way, then every row turns: the thread leaves each row where the next
  // one begins. Cell i: column i % cols, grid row ⌊i / cols⌋.
  const strips: [string, number, number, Corner, Line[]][] = [
    [
      "peyote 6 × 4, bottom-left",
      6,
      4,
      "bottom-left",
      [
        [[1], "ltr", [19, 21, 23]],
        [[2], "rtl", [22, 20, 18]],
        [[3], "ltr", [13, 15, 17]],
        [[4], "rtl", [16, 14, 12]],
        [[5], "ltr", [7, 9, 11]],
        [[6], "rtl", [10, 8, 6]],
        [[7], "ltr", [1, 3, 5]],
        [[8], "rtl", [4, 2, 0]],
      ],
    ],
    [
      "peyote 6 × 4, top-right",
      6,
      4,
      "top-right",
      [
        [[1], "rtl", [4, 2, 0]],
        [[2], "ltr", [1, 3, 5]],
        [[3], "rtl", [10, 8, 6]],
        [[4], "ltr", [7, 9, 11]],
        [[5], "rtl", [16, 14, 12]],
        [[6], "ltr", [13, 15, 17]],
        [[7], "rtl", [22, 20, 18]],
        [[8], "ltr", [19, 21, 23]],
      ],
    ],
    [
      "peyote 7 × 4, top-left",
      7,
      4,
      "top-left",
      [
        [[1], "ltr", [0, 2, 4, 6]],
        [[2], "rtl", [5, 3, 1]],
        [[3], "ltr", [7, 9, 11, 13]],
        [[4], "rtl", [12, 10, 8]],
        [[5], "ltr", [14, 16, 18, 20]],
        [[6], "rtl", [19, 17, 15]],
        [[7], "ltr", [21, 23, 25, 27]],
        [[8], "rtl", [26, 24, 22]],
      ],
    ],
  ];
  for (const [name, cols, rows, corner, want] of strips) {
    it(`D13: the starter strip reads ${name}: Row 1, then Row 2 the other way, each its own Line`, () => {
      expect(plain(stitchRules({ stitch: "peyote", cols, rows }).chart(corner, "starter-strip"))).toEqual(want);
    });
  }

  // Brick 5 × 3: grid rows 0 (cells 0–4), 1 (5–9, drawn half a bead right), 2 (10–14). Row 1 is the grid row at the
  // start corner's side, row 2 the next one. The two-row start picks both up as one Line, column by column: the
  // corner bead first, then the bead of row 2 beside it, so the Line ends on a row 2 bead, which row 3 attaches to.
  // Row 3 then turns back, as peyote's does after "Rows 1–2".
  const twoRows: [Corner, Line[]][] = [
    [
      "bottom-left",
      [
        [[1, 2], "ltr", [10, 5, 11, 6, 12, 7, 13, 8, 14, 9]],
        [[3], "rtl", [4, 3, 2, 1, 0]],
      ],
    ],
    [
      "bottom-right",
      [
        [[1, 2], "rtl", [14, 9, 13, 8, 12, 7, 11, 6, 10, 5]],
        [[3], "ltr", [0, 1, 2, 3, 4]],
      ],
    ],
    [
      "top-left",
      [
        [[1, 2], "ltr", [0, 5, 1, 6, 2, 7, 3, 8, 4, 9]],
        [[3], "rtl", [14, 13, 12, 11, 10]],
      ],
    ],
    [
      "top-right",
      [
        [[1, 2], "rtl", [4, 9, 3, 8, 2, 7, 1, 6, 0, 5]],
        [[3], "ltr", [10, 11, 12, 13, 14]],
      ],
    ],
  ];
  for (const [corner, want] of twoRows) {
    it(`D13: the two-row start reads brick 5 × 3, ${corner}: rows 1 and 2 as one Line, then row 3 turned back`, () => {
      expect(plain(stitchRules({ stitch: "brick", cols: 5, rows: 3 }).chart(corner, "two-row"))).toEqual(want);
    });
  }

  it("D13: a brick of one row has nothing to pair: the two-row start is Row 1 alone", () => {
    expect(plain(stitchRules({ stitch: "brick", cols: 3, rows: 1 }).chart("bottom-left", "two-row"))).toEqual([[[1], "ltr", [0, 1, 2]]]);
  });

  it("D13: a brick of two rows is the pair and nothing else", () => {
    expect(plain(stitchRules({ stitch: "brick", cols: 2, rows: 2 }).chart("top-left", "two-row"))).toEqual([[[1, 2], "ltr", [0, 2, 1, 3]]]);
  });

  it("each stitch lists its Start methods, today's start first; loom and stringing have none", () => {
    expect(stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).startMethods).toEqual(["rows-1-2", "starter-strip"]);
    expect(stitchRules({ stitch: "brick", cols: 5, rows: 3 }).startMethods).toEqual(["ladder", "two-row"]);
    expect(stitchRules({ stitch: "loom", cols: 3, rows: 2 }).startMethods).toEqual([]);
    expect(stitchRules({ stitch: "stringing", cols: 1, rows: 5 }).startMethods).toEqual([]);
  });

  it("existing callers with no method read exactly as before: absent equals the first listed method", () => {
    for (const stitch of ["loom", "peyote", "brick", "stringing"] as const) {
      for (const [cols, rows] of [
        [2, 1],
        [6, 4],
        [7, 5],
      ] as const) {
        const rules = stitchRules({ stitch, cols: stitch === "stringing" ? 1 : cols, rows });
        for (const corner of rules.startCorners) {
          const label = `${stitch} ${cols} × ${rows} ${corner}`;
          const bare = plain(rules.chart(corner));
          expect(plain(rules.chart(corner, undefined)), label).toEqual(bare);
          if (rules.startMethods.length > 0) expect(plain(rules.chart(corner, rules.startMethods[0])), label).toEqual(bare);
        }
      }
    }
  });

  const refused: [Stitch, number, number, Corner, StartMethod][] = [
    ["peyote", 6, 4, "bottom-left", "ladder"],
    ["peyote", 6, 4, "bottom-left", "two-row"],
    ["brick", 5, 3, "bottom-left", "starter-strip"],
    ["brick", 5, 3, "bottom-left", "rows-1-2"],
    ["loom", 3, 2, "top-left", "starter-strip"],
    ["loom", 3, 2, "top-left", "two-row"],
    ["stringing", 1, 5, "top-left", "ladder"],
  ];
  for (const [stitch, cols, rows, corner, method] of refused) {
    it(`near miss: ${stitch} has no ${method} start, so it is a RangeError`, () => {
      expect(() => stitchRules({ stitch, cols, rows }).chart(corner, method)).toThrow(RangeError);
    });
  }

  it("near miss: an unknown method, as a stored value could be, is a RangeError, not a quiet default", () => {
    const rules = stitchRules({ stitch: "peyote", cols: 6, rows: 4 });
    expect(() => rules.chart("bottom-left", "strip" as StartMethod)).toThrow(RangeError);
    expect(() => rules.chart("bottom-left", "" as StartMethod)).toThrow(RangeError);
  });

  it("D13 and D1: the starter strip has the corners of 'Rows 1–2', and a corner that is not one still throws", () => {
    expect(() => stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).chart("top-left", "starter-strip")).toThrow(RangeError);
    expect(() => stitchRules({ stitch: "peyote", cols: 7, rows: 4 }).chart("bottom-left", "starter-strip")).toThrow(RangeError);
  });

  it("every cell exactly once per Start corner × Start method, peyote and brick, cols 2…7, rows 1…5", () => {
    for (const stitch of ["peyote", "brick"] as const) {
      for (let cols = 2; cols <= 7; cols++) {
        for (let rows = 1; rows <= 5; rows++) {
          const rules = stitchRules({ stitch, cols, rows });
          for (const corner of rules.startCorners) {
            for (const method of rules.startMethods) {
              const label = `${stitch} ${cols} × ${rows} ${corner} ${method}`;
              const chart = rules.chart(corner, method);
              expect(
                chart.flatMap((r) => [...r.cells]).sort((a, b) => a - b),
                label,
              ).toEqual(range(0, cols * rows - 1));
              for (const r of chart) expect(["ltr", "rtl"], label).toContain(r.dir);
            }
          }
        }
      }
    }
  });

  it("D13: the Lines are numbered as the beader counts them: Row 1, Row 2, Row 3… for the strip; Rows 1–2, Row 3… for the two-row start", () => {
    const strip = stitchRules({ stitch: "peyote", cols: 6, rows: 4 }).chart("bottom-left", "starter-strip");
    expect(strip.map((r) => [...r.rows])).toEqual([[1], [2], [3], [4], [5], [6], [7], [8]]);
    const pair = stitchRules({ stitch: "brick", cols: 5, rows: 4 }).chart("bottom-left", "two-row");
    expect(pair.map((r) => [...r.rows])).toEqual([[1, 2], [3], [4]]);
  });

  it("D13: every Line after the first two alternates direction, so auto-turn has something to turn, for both new methods", () => {
    const strip = stitchRules({ stitch: "peyote", cols: 7, rows: 4 }).chart("top-right", "starter-strip");
    expect(strip.map((r) => r.dir)).toEqual(["rtl", "ltr", "rtl", "ltr", "rtl", "ltr", "rtl", "ltr"]);
    const pair = stitchRules({ stitch: "brick", cols: 4, rows: 5 }).chart("bottom-left", "two-row");
    expect(pair.map((r) => r.dir)).toEqual(["ltr", "rtl", "ltr", "rtl"]);
  });
});
