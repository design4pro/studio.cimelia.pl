/**
 * Brick Fringe geometry (spec #137, ticket #147; ADR 0010; beading claim D14, confirmed by the user 2026-12-09).
 * Pure module, written red first.
 *
 * The last `fringeRows` grid rows of a brick design are its Fringe: one straight, unstaggered strand under each bead of
 * the body's bottom row, the same at every Drop count (one strand per bead). The body is the rows above. A Fringe cell
 * sits right under the body bead of its column, so its box has the x of the body's bottom row.
 * Expected values are literals worked out by hand from that picture, or brute force over the drawn boxes (a different
 * path from the rules code).
 *
 * Bead used throughout: H (beadW) 1.3 mm, D (beadH) 1.6 mm. Cell i: column c = i % cols, row k = ⌊i / cols⌋.
 */
import { describe, expect, it } from "vitest";
import {
  fringeAfterResize,
  fringeGapStrands,
  fringeProblem,
  fringeRowsOf,
  hasDropCount,
  mirrorHalfBeadOff,
  NEIGHBOUR_STRIDE,
  neighbourTable,
  readCells,
  stitchLayout,
  stitchRules,
  type ChartRow,
} from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
type Box = { x: number; y: number; w: number; h: number };

const layout = (cols: number, rows: number, drop: number, fringeRows: number) =>
  stitchLayout({ stitch: "brick", cols, rows, drop, fringeRows, beadW: H, beadH: D });
const rulesOf = (cols: number, rows: number, drop: number, fringeRows: number) =>
  stitchRules({ stitch: "brick", cols, rows, drop, fringeRows });

function expectBox(b: Box, x: number, y: number, label = "") {
  expect(b.x, `${label} x`).toBeCloseTo(x, 9);
  expect(b.y, `${label} y`).toBeCloseTo(y, 9);
  expect(b.w, `${label} w`).toBeCloseTo(D, 9);
  expect(b.h, `${label} h`).toBeCloseTo(H, 9);
}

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
const overlaps = (b: Box, x0: number, y0: number, x1: number, y1: number) =>
  b.x < x1 - EPS && b.x + b.w > x0 + EPS && b.y < y1 - EPS && b.y + b.h > y0 + EPS;

/**
 * Every Drop count, with a body whose bottom row is even (3 rows) and one whose bottom row is odd (4 rows), 2 Fringe
 * rows under each. The bottom row of an odd body is drawn drop·D/2 right, and the Fringe hangs under it there.
 */
const SIZES: { drop: number; cols: number; rows: number; fringeRows: number; bottom: "even" | "odd" }[] = [
  { drop: 1, cols: 4, rows: 5, fringeRows: 2, bottom: "even" },
  { drop: 1, cols: 5, rows: 6, fringeRows: 2, bottom: "odd" },
  { drop: 2, cols: 4, rows: 5, fringeRows: 2, bottom: "even" },
  { drop: 2, cols: 6, rows: 6, fringeRows: 2, bottom: "odd" },
  { drop: 3, cols: 6, rows: 5, fringeRows: 2, bottom: "even" },
  { drop: 3, cols: 9, rows: 6, fringeRows: 2, bottom: "odd" },
];

describe("decision D14: boxes and size of a brick with Fringe", () => {
  it("1-drop 4 × 5, 2 Fringe rows (body of 3, bottom row even): Fringe beads hang straight at x = c·D, below the body; size includes the Fringe", () => {
    const l = layout(4, 5, 1, 2);
    // body rows 0-2 as ever: the odd row 1 is half a bead (0.8 mm) right
    expectBox(l.box(4), 0.8, 1.3, "body c0 k1");
    expectBox(l.box(8), 0, 2.6, "body c0 k2 (the bottom row)");
    // Fringe rows 3 and 4: not staggered, even though row 3 is an odd grid row
    expectBox(l.box(12), 0, 3.9, "fringe c0 k3");
    expectBox(l.box(15), 4.8, 3.9, "fringe c3 k3");
    expectBox(l.box(16), 0, 5.2, "fringe c0 k4");
    expectBox(l.box(19), 4.8, 5.2, "fringe c3 k4");
    expect(l.width).toBeCloseTo(7.2, 9); // cols·D + 0.8: the body has an odd row
    expect(l.height).toBeCloseTo(6.5, 9); // all 5 rows
    expect(l.widthMm).toBeCloseTo(7.2, 9);
    expect(l.lengthMm).toBeCloseTo(6.5, 9);
  });

  it("1-drop 4 × 5, 1 Fringe row (body of 4, bottom row odd): the Fringe hangs under the shifted bottom row, 0.8 mm right", () => {
    const l = layout(4, 5, 1, 1);
    expectBox(l.box(12), 0.8, 3.9, "body c0 k3 (the bottom row)");
    expectBox(l.box(16), 0.8, 5.2, "fringe c0 k4");
    expectBox(l.box(19), 5.6, 5.2, "fringe c3 k4");
    expect(l.width).toBeCloseTo(7.2, 9);
    expect(l.height).toBeCloseTo(6.5, 9);
  });

  it("2-drop 4 × 6, 2 Fringe rows (body of 4, bottom row odd): the Fringe sits drop·D/2 = 1.6 mm right, under the bottom row", () => {
    const l = layout(4, 6, 2, 2);
    expectBox(l.box(12), 1.6, 3.9, "body c0 k3 (the bottom row)");
    expectBox(l.box(16), 1.6, 5.2, "fringe c0 k4");
    expectBox(l.box(23), 6.4, 6.5, "fringe c3 k5");
    expect(l.width).toBeCloseTo(8.0, 9);
    expect(l.height).toBeCloseTo(7.8, 9);
  });

  it("3-drop 6 × 5, 2 Fringe rows (body of 3, bottom row even): the Fringe is straight under row 2, and the width still holds the body's offset 2.4 mm", () => {
    const l = layout(6, 5, 3, 2);
    expectBox(l.box(18), 0, 3.9, "fringe c0 k3");
    expectBox(l.box(29), 8.0, 5.2, "fringe c5 k4");
    expect(l.width).toBeCloseTo(12.0, 9); // 6 · 1.6 + 2.4
    expect(l.height).toBeCloseTo(6.5, 9);
  });

  it("near miss: a body of one row has no odd row, so the width carries no offset even though the grid has several rows", () => {
    // 6 × 3, 2 Fringe rows → body of 1 row: width = cols·D, not cols·D + 2.4
    expect(layout(6, 3, 3, 2).width).toBeCloseTo(9.6, 9);
    // near miss of the near miss: a body of two rows has its odd row, so the offset is there
    expect(layout(6, 4, 3, 2).width).toBeCloseTo(12.0, 9);
    // and a Fringe of 0 is today's brick: 3 rows → the offset is there
    expect(layout(6, 3, 3, 0).width).toBeCloseTo(12.0, 9);
  });

  it("an absent fringeRows draws as no Fringe: the 2-drop brick of #142 is unchanged", () => {
    const l = stitchLayout({ stitch: "brick", cols: 4, rows: 3, drop: 2, beadW: H, beadH: D });
    expectBox(l.box(8), 0, 2.6, "c0 k2");
    expectBox(l.box(4), 1.6, 1.3, "c0 k1");
    expect(l.width).toBeCloseTo(8.0, 9);
  });

  it("fringeRows is read for brick only: a peyote layout with one is drawn as with none", () => {
    const withFringe = stitchLayout({ stitch: "peyote", cols: 4, rows: 3, fringeRows: 2, beadW: H, beadH: D });
    const without = stitchLayout({ stitch: "peyote", cols: 4, rows: 3, beadW: H, beadH: D });
    expect(withFringe.width).toBe(without.width);
    expect(withFringe.height).toBe(without.height);
    for (let i = 0; i < 12; i++) expect(withFringe.box(i)).toEqual(without.box(i));
  });

  it("every box is D × H and no two beads overlap, at every Drop count and bottom-row parity", () => {
    for (const { drop, cols, rows, fringeRows } of SIZES) {
      const l = layout(cols, rows, drop, fringeRows);
      for (let i = 0; i < cols * rows; i++) {
        expect(l.box(i).w, `${drop}-drop ${cols} box ${i} w`).toBeCloseTo(D, 9);
        expect(l.box(i).h, `${drop}-drop ${cols} box ${i} h`).toBeCloseTo(H, 9);
        for (let j = i + 1; j < cols * rows; j++) {
          expect(
            overlaps(l.box(i), l.box(j).x, l.box(j).y, l.box(j).x + D, l.box(j).y + H),
            `${drop}-drop ${cols}: ${i} overlaps ${j}`,
          ).toBe(false);
        }
      }
    }
  });

  it("every Fringe bead sits exactly under the body bead of its column, at every Drop count (same x, the next rows down)", () => {
    for (const { drop, cols, rows, fringeRows } of SIZES) {
      const l = layout(cols, rows, drop, fringeRows);
      const bodyRows = rows - fringeRows;
      for (let c = 0; c < cols; c++) {
        const above = l.box((bodyRows - 1) * cols + c);
        for (let k = bodyRows; k < rows; k++) {
          const b = l.box(k * cols + c);
          expect(b.x, `${drop}-drop ${cols}: column ${c}, row ${k}`).toBeCloseTo(above.x, 9);
          expect(b.y, `${drop}-drop ${cols}: column ${c}, row ${k}`).toBeCloseTo(k * H, 9);
        }
      }
    }
  });
});

describe("decision D14: a click paints the bead clicked and nothing beside a Fringe strand (cellAt)", () => {
  for (const { drop, cols, rows, fringeRows, bottom } of SIZES) {
    it(`${drop}-drop ${cols} × ${rows}, ${fringeRows} Fringe rows (bottom row ${bottom}): every bead centre, and 1e-6 mm inside each edge, gives that bead`, () => {
      const l = layout(cols, rows, drop, fringeRows);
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

  it("2-drop 4 × 6, 2 Fringe rows: left of the Fringe (x < 1.6, under the shifted bottom row) is -1; near miss: the same x in the body's even row is a bead", () => {
    const l = layout(4, 6, 2, 2);
    expect(l.cellAt(0.8, 5.2 + 0.65)).toBe(-1);
    expect(l.cellAt(1.6 - 1e-6, 5.2 + 0.65)).toBe(-1);
    expect(l.cellAt(1.6 + 1e-6, 5.2 + 0.65)).toBe(16);
    // the body's row 2 (even) starts at x = 0
    expect(l.cellAt(0.8, 2.6 + 0.65)).toBe(8);
  });

  it("1-drop 4 × 5, 2 Fringe rows (bottom row even): right of the Fringe (x ≥ 6.4) is -1 although the body's odd row reaches 7.2; near miss: just inside is the last strand", () => {
    const l = layout(4, 5, 1, 2);
    expect(l.cellAt(6.4 + 1e-6, 3.9 + 0.65)).toBe(-1);
    expect(l.cellAt(7.0, 5.2 + 0.65)).toBe(-1);
    expect(l.cellAt(6.4 - 1e-6, 3.9 + 0.65)).toBe(15);
    // the body's odd row 1 reaches there
    expect(l.cellAt(7.0, 1.3 + 0.65)).toBe(7);
  });

  it("the boundary between the body and its Fringe belongs to the Fringe: y = 3.9 is the first Fringe row", () => {
    const l = layout(4, 5, 1, 2);
    expect(l.cellAt(0.5, 3.9 - 1e-6)).toBe(8);
    expect(l.cellAt(0.5, 3.9 + 1e-6)).toBe(12);
  });

  it("points below the Fringe or outside the drawing give -1", () => {
    const l = layout(6, 5, 3, 2);
    expect(l.cellAt(0.5, l.height + 0.01)).toBe(-1);
    expect(l.cellAt(-0.01, 4.5)).toBe(-1);
    expect(l.cellAt(l.width + 0.01, 4.5)).toBe(-1);
  });
});

describe("decision D14: cellsIn equals a brute-force overlap scan with Fringe", () => {
  for (const { drop, cols, rows, fringeRows, bottom } of SIZES) {
    it(`${drop}-drop ${cols} × ${rows}, ${fringeRows} Fringe rows (bottom row ${bottom}): 40 fixed rectangles`, () => {
      const l = layout(cols, rows, drop, fringeRows);
      const rand = rng(cols * 1000 + drop * 10 + rows);
      for (let n = 0; n < 40; n++) {
        const x0 = -1 + rand() * (l.width + 2);
        const y0 = -1 + rand() * (l.height + 2);
        const x1 = x0 + rand() * (l.width / 2);
        const y1 = y0 + rand() * (l.height / 2);
        const want: number[] = [];
        for (let i = 0; i < cols * rows; i++) if (overlaps(l.box(i), x0, y0, x1, y1)) want.push(i);
        expect([...l.cellsIn(x0, y0, x1, y1)], `rect ${n}`).toEqual(want);
      }
    });
  }

  it("near miss: a rectangle that only touches a Fringe bead's edge does not include it", () => {
    // 2-drop 4 × 6, 2 Fringe rows: row 4 starts at x = 1.6, y = 5.2; [0, 1.6) × [5.2, 6.5) is the notch left of it
    expect([...layout(4, 6, 2, 2).cellsIn(0, 5.2, 1.6, 6.5)]).toEqual([]);
    expect([...layout(4, 6, 2, 2).cellsIn(1.6, 5.2, 3.2, 6.5)]).toEqual([16]);
  });

  it("a rectangle covering the whole drawing lists every cell in index order", () => {
    const l = layout(9, 6, 3, 2);
    expect([...l.cellsIn(-1, -1, l.width + 1, l.height + 1)]).toEqual(Array.from({ length: 54 }, (_, i) => i));
  });
});

function shareEdge(a: Box, b: Box): boolean {
  const ySpan = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const xSpan = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const vertical = Math.abs(a.x + a.w - b.x) < EPS || Math.abs(b.x + b.w - a.x) < EPS;
  const horizontal = Math.abs(a.y + a.h - b.y) < EPS || Math.abs(b.y + b.h - a.y) < EPS;
  return (vertical && ySpan > EPS) || (horizontal && xSpan > EPS);
}

describe("decision D14: neighbours are the beads whose boxes share an edge, Fringe included", () => {
  const neighbours = (cols: number, rows: number, drop: number, fringeRows: number, i: number): number[] => {
    const out: number[] = [];
    rulesOf(cols, rows, drop, fringeRows).forEachNeighbour(i, (j) => out.push(j));
    return out;
  };
  const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

  for (const { drop, cols, rows, fringeRows, bottom } of SIZES) {
    it(`${drop}-drop ${cols} × ${rows}, ${fringeRows} Fringe rows (bottom row ${bottom}): neighbours equal brute force over the boxes, each once, symmetric`, () => {
      const l = layout(cols, rows, drop, fringeRows);
      const n = cols * rows;
      const sets: Set<number>[] = [];
      for (let i = 0; i < n; i++) {
        const got = neighbours(cols, rows, drop, fringeRows, i);
        expect(new Set(got).size, `cell ${i} visits a neighbour twice: ${got}`).toBe(got.length);
        const want: number[] = [];
        for (let j = 0; j < n; j++) if (j !== i && shareEdge(l.box(i), l.box(j))) want.push(j);
        expect(sorted(got), `cell ${i}`).toEqual(want);
        sets.push(new Set(got));
      }
      for (let i = 0; i < n; i++) for (const j of sets[i]) expect(sets[j].has(i), `${i} → ${j} but not back`).toBe(true);
    });

    it(`${drop}-drop ${cols} × ${rows}, ${fringeRows} Fringe rows: the neighbour table holds the callback's neighbours, in the same order, -1 for an empty slot`, () => {
      const table = neighbourTable({ stitch: "brick", cols, rows, drop, fringeRows });
      expect(table).not.toBeNull();
      expect(table!.length).toBe(cols * rows * NEIGHBOUR_STRIDE);
      for (let i = 0; i < cols * rows; i++) {
        const want = neighbours(cols, rows, drop, fringeRows, i);
        const slots = [...table!.subarray(i * NEIGHBOUR_STRIDE, (i + 1) * NEIGHBOUR_STRIDE)];
        expect(
          slots.filter((s) => s >= 0),
          `cell ${i}`,
        ).toEqual(want);
      }
    });
  }

  it("1-drop 4 × 5, 2 Fringe rows: a Fringe bead touches its strand above and below and the strands beside it: cell 13 (c1 k3) → {9, 12, 14, 17}", () => {
    // c1 k3 (cell 13) hangs under c1 k2 (cell 9); below it is c1 k4 (cell 17); beside it are cells 12 and 14.
    expect(sorted(neighbours(4, 5, 1, 2, 13))).toEqual([9, 12, 14, 17]);
    // near miss: the beads of the body's row 2 at c0 and c2 (cells 8 and 10) only share a corner with it
    expect(neighbours(4, 5, 1, 2, 13)).not.toContain(8);
    expect(neighbours(4, 5, 1, 2, 13)).not.toContain(10);
    // the last bead of a strand has no bead below
    expect(sorted(neighbours(4, 5, 1, 2, 17))).toEqual([13, 16, 18]);
  });

  it("the body's bottom bead touches the first Fringe bead straight below it (not the staggered one a body row would give)", () => {
    // 2-drop 4 × 6, 2 Fringe rows: body rows 0-3; c1 k3 (cell 13) is drawn at x 3.2-4.8, over c2 k2 (cell 10), and the
    // Fringe bead under it is c1 k4 (cell 17), drawn at the same x.
    expect(sorted(neighbours(4, 6, 2, 2, 13))).toEqual([10, 12, 14, 17]);
    // the staggered neighbour a body row 4 would have had (c2, cell 18) only shares a corner with it
    expect(neighbours(4, 6, 2, 2, 13)).not.toContain(18);
    // the bead above the shifted bottom row still touches it as in the body: cell 10 reaches down to cell 13 only
    expect(sorted(neighbours(4, 6, 2, 2, 10))).toContain(13);
  });

  it("without Fringe the neighbours are the brick's of #142: cell 5 of 2-drop 4 × 3 → {2, 4, 6, 10}", () => {
    expect(sorted(neighbours(4, 3, 2, 0, 5))).toEqual([2, 4, 6, 10]);
  });
});

type Line = [rows: number[], dir: ChartRow["dir"], cells: number[], strand?: number];
const plain = (chart: ChartRow[]): Line[] =>
  chart.map((r) => (r.strand === undefined ? [[...r.rows], r.dir, [...r.cells]] : [[...r.rows], r.dir, [...r.cells], r.strand]));
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe("decision D14: the reading order puts the Fringe strands after every body Line, from the Start corner's side", () => {
  it("1-drop 4 × 5, 2 Fringe rows, from top-left: the body's 3 rows, then strands 1-4 left to right, each top to bottom", () => {
    expect(plain(rulesOf(4, 5, 1, 2).chart("top-left"))).toEqual([
      [[1], "ltr", [0, 1, 2, 3]],
      [[2], "rtl", [7, 6, 5, 4]],
      [[3], "ltr", [8, 9, 10, 11]],
      [[], "down", [12, 16], 1],
      [[], "down", [13, 17], 2],
      [[], "down", [14, 18], 3],
      [[], "down", [15, 19], 4],
    ]);
  });

  it("from top-right: the same body mirrored, and the strands start at the right (strand 1 is the last column)", () => {
    expect(plain(rulesOf(4, 5, 1, 2).chart("top-right"))).toEqual([
      [[1], "rtl", [3, 2, 1, 0]],
      [[2], "ltr", [4, 5, 6, 7]],
      [[3], "rtl", [11, 10, 9, 8]],
      [[], "down", [15, 19], 1],
      [[], "down", [14, 18], 2],
      [[], "down", [13, 17], 3],
      [[], "down", [12, 16], 4],
    ]);
  });

  it("from bottom-left: the body is read from its bottom row (the one the Fringe hangs from) up, then strands left to right", () => {
    expect(plain(rulesOf(4, 5, 1, 2).chart("bottom-left"))).toEqual([
      [[1], "ltr", [8, 9, 10, 11]],
      [[2], "rtl", [7, 6, 5, 4]],
      [[3], "ltr", [0, 1, 2, 3]],
      [[], "down", [12, 16], 1],
      [[], "down", [13, 17], 2],
      [[], "down", [14, 18], 3],
      [[], "down", [15, 19], 4],
    ]);
  });

  it("from bottom-right: strands start at the right", () => {
    const chart = plain(rulesOf(4, 5, 1, 2).chart("bottom-right"));
    expect(chart.slice(0, 3)).toEqual([
      [[1], "rtl", [11, 10, 9, 8]],
      [[2], "ltr", [4, 5, 6, 7]],
      [[3], "rtl", [3, 2, 1, 0]],
    ]);
    expect(chart.slice(3)).toEqual([
      [[], "down", [15, 19], 1],
      [[], "down", [14, 18], 2],
      [[], "down", [13, 17], 3],
      [[], "down", [12, 16], 4],
    ]);
  });

  it("two-row start: rows 1 and 2 of the body are one Line, the body goes on, and the strands come last", () => {
    expect(plain(rulesOf(4, 5, 1, 2).chart("bottom-left", "two-row"))).toEqual([
      [[1, 2], "ltr", [8, 4, 9, 5, 10, 6, 11, 7]],
      [[3], "rtl", [3, 2, 1, 0]],
      [[], "down", [12, 16], 1],
      [[], "down", [13, 17], 2],
      [[], "down", [14, 18], 3],
      [[], "down", [15, 19], 4],
    ]);
  });

  it("2-drop 4 × 6, 1 Fringe row: still one strand under each bead, 4 strands, not 2 (one per bead, not per Stitch group)", () => {
    const chart = plain(rulesOf(4, 6, 2, 1).chart("top-left"));
    expect(chart).toHaveLength(5 + 4);
    expect(chart.slice(5)).toEqual([
      [[], "down", [20], 1],
      [[], "down", [21], 2],
      [[], "down", [22], 3],
      [[], "down", [23], 4],
    ]);
  });

  it("3-drop 6 × 4, 2 Fringe rows (body of 2): 6 strands of 2 beads", () => {
    const strands = plain(rulesOf(6, 4, 3, 2).chart("top-left")).filter((l) => l[3] !== undefined);
    expect(strands).toEqual(range(0, 5).map((c) => [[], "down", [12 + c, 18 + c], c + 1]));
  });

  it("a body of one row with Fringe: the body is one Line and the two-row start has no row 2 to pair, so the strands follow the single row", () => {
    expect(plain(rulesOf(4, 3, 1, 2).chart("top-left", "two-row"))).toEqual([
      [[1], "ltr", [0, 1, 2, 3]],
      [[], "down", [4, 8], 1],
      [[], "down", [5, 9], 2],
      [[], "down", [6, 10], 3],
      [[], "down", [7, 11], 4],
    ]);
  });

  it("rows are counted as the beader counts them: the body's rows only; the Fringe is its number of strands", () => {
    expect(rulesOf(4, 5, 1, 2)).toMatchObject({ chartRowCount: 3, fringeStrands: 4, cols: 4, rows: 5 });
    expect(rulesOf(6, 6, 2, 2)).toMatchObject({ chartRowCount: 4, fringeStrands: 6 });
    // near miss: no Fringe is no strands, and the rows are all of them
    expect(rulesOf(4, 5, 1, 0)).toMatchObject({ chartRowCount: 5, fringeStrands: 0 });
  });

  it("near miss: peyote, loom and stringing have no Fringe, whatever fringeRows says", () => {
    for (const stitch of ["peyote", "loom"] as const) {
      const rules = stitchRules({ stitch, cols: 4, rows: 5, fringeRows: 2 });
      expect(rules.fringeStrands, stitch).toBe(0);
      expect(rules.chartRowCount, stitch).toBe(stitch === "peyote" ? 10 : 5);
      for (const line of rules.chart(rules.startCorners[0])) expect(line.strand, stitch).toBeUndefined();
    }
    expect(stitchRules({ stitch: "stringing", cols: 1, rows: 6, fringeRows: 2 }).fringeStrands).toBe(0);
  });

  it("near miss: a Fringe that takes every row leaves one body row (the schemas refuse it, the reading order never loses the body)", () => {
    const chart = plain(rulesOf(4, 3, 1, 3).chart("top-left"));
    expect(chart[0]).toEqual([[1], "ltr", [0, 1, 2, 3]]);
    expect(chart).toHaveLength(1 + 4);
  });

  it("every Drop count × bottom-row parity × corner × Start method × Fringe length: each cell exactly once, strands numbered 1..cols after the body", () => {
    for (const { drop, cols, rows: base } of SIZES) {
      for (let fringeRows = 1; fringeRows <= 3; fringeRows++) {
        const body = base - 2; // 3 rows (bottom row even) or 4 (odd)
        const rows = body + fringeRows;
        const rules = rulesOf(cols, rows, drop, fringeRows);
        for (const corner of rules.startCorners) {
          for (const method of rules.startMethods) {
            const label = `${drop}-drop ${cols} × ${rows}, Fringe ${fringeRows}, ${corner}, ${method}`;
            const chart = rules.chart(corner, method);
            const seen = new Set<number>();
            for (const line of chart) for (const cell of line.cells) seen.add(cell);
            expect(seen.size, label).toBe(cols * rows);
            expect(
              chart.reduce((n, l) => n + l.cells.length, 0),
              `${label}: no cell twice`,
            ).toBe(cols * rows);
            const strands = chart.filter((l) => l.strand !== undefined);
            expect(
              strands.map((l) => l.strand),
              label,
            ).toEqual(range(1, cols));
            expect(chart.slice(chart.length - cols), `${label}: strands come last`).toEqual(strands);
            for (const line of strands) {
              expect(line.dir, label).toBe("down");
              expect(line.rows, label).toEqual([]);
              expect(line.cells.length, label).toBe(fringeRows);
              // one column, top to bottom
              line.cells.forEach((cell, j) => {
                expect(cell, label).toBe((body + j) * cols + (line.cells[0] % cols));
              });
            }
          }
        }
      }
    }
  });

  it("a Fringe strand sits under its body bead: the first strand from a left corner is column 0, from a right corner column cols - 1", () => {
    for (const { drop, cols, rows, fringeRows } of SIZES) {
      const rules = rulesOf(cols, rows, drop, fringeRows);
      const first = (corner: "top-left" | "bottom-right") => rules.chart(corner).find((l) => l.strand === 1)!.cells[0] % cols;
      expect(first("top-left"), `${drop}-drop ${cols} top-left`).toBe(0);
      expect(first("bottom-right"), `${drop}-drop ${cols} bottom-right`).toBe(cols - 1);
    }
  });
});

describe("decision D14: the mirror hint follows the Fringe", () => {
  it("left-right: a Fringe hangs under the body's bottom row, so the copy is half a bead off whenever the body has two rows, as for the body", () => {
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 4, rows: 5, drop: 1, fringeRows: 2, axis: "h" })).toBe(true);
    // near miss: a body of one row has no offset row, so a left-right mirror lands exactly, Fringe or not
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 4, rows: 3, drop: 1, fringeRows: 2, axis: "h" })).toBe(false);
  });

  it("top-bottom: with Fringe the copy goes into the strands, so it never lands where the reflection is", () => {
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 4, rows: 5, drop: 1, fringeRows: 2, axis: "v" })).toBe(true);
    // near miss: without Fringe, 5 rows (odd) reflect exactly, as before
    expect(mirrorHalfBeadOff({ stitch: "brick", cols: 4, rows: 5, drop: 1, axis: "v" })).toBe(false);
  });
});

// Ticket #148, ADR 0010 "How does resize work?": rows added or removed at the bottom edge of a brick design with Fringe change
// the Fringe length, never below 0, so a body row never turns into Fringe and a Fringe row never into body.
describe("ADR 0010 resize: the bottom edge of a brick design with Fringe moves the Fringe length", () => {
  const none = { top: 0, bottom: 0, left: 0, right: 0 };
  const fringeAfter = (
    rows: number,
    fringeRows: number | undefined,
    edges: Partial<typeof none>,
    stitch: "brick" | "peyote" | "loom" = "brick",
  ) => fringeAfterResize({ stitch, rows, fringeRows }, { ...none, ...edges });

  it("rows added at the bottom lengthen the Fringe, rows removed there shorten it", () => {
    expect(fringeAfter(7, 2, { bottom: 3 })).toBe(5);
    expect(fringeAfter(7, 2, { bottom: -1 })).toBe(1);
  });

  it("never below 0: removing more than the Fringe cuts into the body and leaves no Fringe", () => {
    expect(fringeAfter(7, 2, { bottom: -2 })).toBe(0);
    expect(fringeAfter(7, 2, { bottom: -5 })).toBe(0);
  });

  it("the other edges leave the Fringe length alone", () => {
    expect(fringeAfter(7, 2, { top: 2 })).toBe(2);
    expect(fringeAfter(7, 2, { top: -2, left: 1, right: -1 })).toBe(2);
  });

  it("a brick design with no Fringe stays with none: its bottom rows are body rows (near miss)", () => {
    expect(fringeAfter(7, 0, { bottom: 3 })).toBe(0);
    expect(fringeAfter(7, undefined, { bottom: 3 })).toBe(0);
  });

  it("peyote and loom have no Fringe at any edge (near miss)", () => {
    expect(fringeAfter(7, 2, { bottom: 3 }, "peyote")).toBe(0);
    expect(fringeAfter(7, 2, { bottom: 3 }, "loom")).toBe(0);
  });

  it("a resize that would leave no body row is not allowed: the top edge may not eat into the body", () => {
    // 6 rows, 4 of them Fringe: a body of 2. Taking the 2 top rows leaves a body of 0.
    expect(rulesOf(4, 6, 1, 4).resizeAllowed({ ...none, top: -2 })).toBe(false);
    // near miss: 3 Fringe rows leave a body of 3, and the same cut leaves a body of 1
    expect(rulesOf(4, 6, 1, 3).resizeAllowed({ ...none, top: -2 })).toBe(true);
  });

  it("the bottom edge may remove every Fringe row and then body rows, but not the last body row", () => {
    // 6 rows, 2 Fringe, body 4: removing 5 at the bottom leaves 1 row, no Fringe
    expect(rulesOf(4, 6, 1, 2).resizeAllowed({ ...none, bottom: -5 })).toBe(true);
    // the same with a top cut as well takes the whole body
    expect(rulesOf(4, 6, 1, 2).resizeAllowed({ ...none, top: -4, bottom: -2 })).toBe(false);
  });

  it("the top edge still moves in pairs with Fringe, the left and right edges in steps of the Drop count", () => {
    expect(rulesOf(6, 8, 3, 2).resizeAllowed({ ...none, top: 1 })).toBe(false);
    expect(rulesOf(6, 8, 3, 2).resizeAllowed({ ...none, top: 2 })).toBe(true);
    expect(rulesOf(6, 8, 3, 2).resizeAllowed({ ...none, left: 2 })).toBe(false);
    expect(rulesOf(6, 8, 3, 2).resizeAllowed({ ...none, left: 3 })).toBe(true);
  });
});

// Review of plan 3c: one rule for "a body row stays" (`fringeProblem`) and one reading of the Drop count (`dropOf`, `hasDropCount`).
describe("one rule for a Fringe length and one reading of the Drop count", () => {
  it("fringeProblem: none for no Fringe, a brick length that leaves a body row, and a refusal for the rest", () => {
    expect(fringeProblem("brick", 6, 0)).toBeNull();
    expect(fringeProblem("brick", 6, 5)).toBeNull();
    expect(fringeProblem("brick", 6, 6)).toBe("Fringe leaves no body row");
    expect(fringeProblem("brick", 6, 9)).toBe("Fringe leaves no body row");
    expect(fringeProblem("peyote", 6, 1)).toBe("Only a brick design has Fringe");
    expect(fringeProblem("loom", 6, 0), "near miss: 0 is no Fringe for any stitch").toBeNull();
  });

  it("fringeRowsOf cuts back exactly the lengths fringeProblem refuses, and keeps the rest", () => {
    for (let fringeRows = 0; fringeRows <= 8; fringeRows++) {
      const refused = fringeProblem("brick", 6, fringeRows) !== null;
      expect(fringeRowsOf({ stitch: "brick", rows: 6, fringeRows }), `length ${fringeRows}`).toBe(refused ? 5 : fringeRows);
    }
    expect(fringeRowsOf({ stitch: "brick", rows: 6, fringeRows: -2 })).toBe(0);
    expect(fringeRowsOf({ stitch: "brick", rows: 6, fringeRows: Number.NaN })).toBe(0);
  });

  it("resizeAllowed refuses a resize exactly when fringeProblem refuses the new Fringe, or no row is left", () => {
    const none = { top: 0, bottom: 0, left: 0, right: 0 };
    // 6 rows, 3 Fringe, body 3: cutting 2 at the top keeps a body of 1, cutting 3 leaves none (and 3 Fringe in 3 rows).
    expect(rulesOf(4, 6, 1, 3).resizeAllowed({ ...none, top: -2 })).toBe(true);
    expect(rulesOf(4, 6, 1, 3).resizeAllowed({ ...none, top: -4 })).toBe(false);
    expect(rulesOf(4, 6, 1, 3).resizeAllowed({ ...none, bottom: -6 })).toBe(false); // no row at all
  });

  it("hasDropCount: peyote and brick only", () => {
    expect(hasDropCount("peyote")).toBe(true);
    expect(hasDropCount("brick")).toBe(true);
    expect(hasDropCount("loom")).toBe(false);
    expect(hasDropCount("stringing")).toBe(false);
  });

  it("a Drop count out of range is read as 1 everywhere, as dropOf reads it", () => {
    for (const drop of [0, 4, 1.5, -1]) {
      const odd = rulesOf(6, 4, drop, 0);
      const one = rulesOf(6, 4, 1, 0);
      expect(odd.resizeAllowed({ top: 0, bottom: 0, left: 1, right: 0 }), `drop ${drop}`).toBe(
        one.resizeAllowed({ top: 0, bottom: 0, left: 1, right: 0 }),
      );
      expect(layout(6, 4, drop, 0).width, `drop ${drop}`).toBeCloseTo(layout(6, 4, 1, 0).width, 9);
      expect(mirrorHalfBeadOff({ stitch: "peyote", cols: 4, rows: 4, drop, axis: "h" }), `peyote drop ${drop}`).toBe(
        mirrorHalfBeadOff({ stitch: "peyote", cols: 4, rows: 4, drop: 1, axis: "h" }),
      );
    }
  });
});

// Review of plan 3c, ADR 0010 / D14: a Fringe strand ends at its first empty cell, but the beads below such a gap are still
// counted (legend, stats, materials). The editor warns that they are not read, so it asks which strands have one.
describe("D14: Fringe strands with beads below an empty cell", () => {
  // 4 columns, 5 rows, 3 of them Fringe (rows 2-4). Column c of the Fringe is the strand under body bead c. -1 is empty.
  const E = -1;
  const input = { stitch: "brick", cols: 4, rows: 5, fringeRows: 3 } as const;
  const cells = (body: number, fringe: number[][]) => Int8Array.from([...Array(8).fill(body), ...fringe.flat()]);
  // Fringe rows listed row by row: strand 0 is column 0 of each row.
  const strands = (...cols: number[][]) => Array.from({ length: 3 }, (_, j) => cols.map((strand) => strand[j]));

  it("counts a strand with a bead after an empty cell, wherever the gap is", () => {
    const grid = cells(0, strands([0, E, 0], [0, 0, E], [E, E, E], [E, 0, 0]));
    expect(fringeGapStrands(input, grid)).toBe(2); // strands 0 and 3
  });

  it("near miss: a full strand, a strand that only ends early and an empty strand have no gap", () => {
    const grid = cells(0, strands([0, 0, 0], [0, E, E], [E, E, E], [0, 0, E]));
    expect(fringeGapStrands(input, grid)).toBe(0);
  });

  it("the body is not a strand: an empty body cell above a Fringe bead is no gap", () => {
    const grid = cells(E, strands([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]));
    expect(fringeGapStrands(input, grid)).toBe(0);
  });

  it("no Fringe, or another stitch, has no strands", () => {
    const grid = cells(0, strands([0, E, 0], [0, E, 0], [0, E, 0], [0, E, 0]));
    expect(fringeGapStrands({ ...input, fringeRows: 0 }, grid)).toBe(0);
    expect(fringeGapStrands({ stitch: "peyote", cols: 4, rows: 5, fringeRows: 3 }, grid)).toBe(0);
    expect(fringeGapStrands({ stitch: "loom", cols: 4, rows: 5 }, grid)).toBe(0);
  });

  it("agrees with what is read: a strand has a gap exactly when readCells stops before its last bead", () => {
    const grid = cells(0, strands([0, E, 0], [0, 0, E], [E, 0, 0], [E, E, E]));
    const lines = stitchRules(input).chart("bottom-left");
    const gapped = lines.filter((line) => {
      if (line.strand === undefined) return false;
      const lastBead = Math.max(-1, ...Array.from(line.cells, (cell, j) => (grid[cell] === E ? -1 : j)));
      return readCells(line, grid).length <= lastBead;
    });
    expect(gapped).toHaveLength(fringeGapStrands(input, grid));
  });
});

// Review of plan 3c, ADR 0010: Paste and Repeat move whole rows. Body rows are staggered by their parity and Fringe rows are
// straight, so rows may not move from the body into the Fringe or back; inside the body the shift stays even.
describe("ADR 0010 row moves: rowShiftAllowed keeps body rows in the body and Fringe rows in the Fringe", () => {
  // 8 rows, 2 Fringe: body rows 0-5, Fringe rows 6 and 7.
  const rules = rulesOf(4, 8, 1, 2);
  const body = (top: number, bottom = top) => ({ top, bottom });

  it("body rows move by an even shift to another body row, as before", () => {
    expect(rules.rowShiftAllowed(2, body(0, 1))).toBe(true);
    expect(rules.rowShiftAllowed(4, body(0))).toBe(true);
    expect(rules.rowShiftAllowed(-2, body(4))).toBe(true);
  });

  it("near miss: an odd shift inside the body is still refused, because it would flip the stagger", () => {
    for (const shift of [1, -1, 3]) expect(rules.rowShiftAllowed(shift, body(2)), `shift ${shift}`).toBe(false);
  });

  it("body rows may not move into the Fringe rows", () => {
    expect(rules.rowShiftAllowed(6, body(0))).toBe(false); // row 6 is the first Fringe row
    expect(rules.rowShiftAllowed(4, body(2, 3))).toBe(false); // starts at row 6
    expect(rules.rowShiftAllowed(2, body(3, 4)), "near miss: starts at row 5, the last body row").toBe(true);
  });

  it("Fringe rows may not move into the body, but move freely inside the Fringe (they are straight, so no parity)", () => {
    expect(rules.rowShiftAllowed(-2, body(7))).toBe(false); // row 5 is the body
    expect(rules.rowShiftAllowed(-3, body(6))).toBe(false); // row 3
    expect(rules.rowShiftAllowed(-1, body(7)), "near miss: row 6 is still Fringe").toBe(true);
  });

  it("near miss: a Fringe row moves by any shift to another Fringe row", () => {
    expect(rulesOf(4, 9, 1, 3).rowShiftAllowed(1, body(6))).toBe(true); // 6 → 7, both Fringe
    expect(rulesOf(4, 9, 1, 3).rowShiftAllowed(-1, body(8))).toBe(true); // 8 → 7
    expect(rulesOf(4, 9, 1, 3).rowShiftAllowed(2, body(6, 7))).toBe(true); // starts at row 8
  });

  it("rows spanning the body and the Fringe are not moved at all", () => {
    for (const shift of [0, 2, -2, 1]) expect(rules.rowShiftAllowed(shift, body(5, 6)), `shift ${shift}`).toBe(false);
  });

  it("with no rows given, only the parity of the shift counts, as before", () => {
    expect(rules.rowShiftAllowed(2)).toBe(true);
    expect(rules.rowShiftAllowed(3)).toBe(false);
  });

  it("a brick design with no Fringe asks the parity only, rows given or not (near miss)", () => {
    const plain = rulesOf(4, 8, 1, 0);
    expect(plain.rowShiftAllowed(2, body(6, 7))).toBe(true); // the copy starts past the last row: nothing moves
    expect(plain.rowShiftAllowed(1, body(2))).toBe(false);
    expect(plain.rowShiftAllowed(4, body(0, 1))).toBe(true);
  });

  it("the Fringe is read as the rules read it: an out-of-range length is clamped so a body row stays", () => {
    const clamped = rulesOf(4, 4, 1, 9); // 3 Fringe rows (rows - 1), body row 0 only
    expect(clamped.rowShiftAllowed(2, body(0))).toBe(false); // row 2 is Fringe
    expect(clamped.rowShiftAllowed(1, body(1))).toBe(true); // Fringe to Fringe
  });
});
