/**
 * 2- and 3-drop peyote geometry (spec #137, ticket #141; ADR 0010; beading claims D10 and D11, confirmed by the user
 * 2026-12-09). Pure module, written red first.
 *
 * A Stitch group is `drop` neighbouring beads of one grid row. The groups of a row alternate: group g = ⌊column ÷
 * drop⌋, and an odd group is drawn D/2 lower than an even one (D11), so a 1-drop peyote is the case drop = 1.
 * Expected values are literals worked out by hand from that picture, or brute force over the drawn boxes (a different
 * path from the rules code).
 *
 * Bead used throughout: H (beadW) 1.3 mm, D (beadH) 1.6 mm, so D/2 = 0.8. Cell i: column c = i % cols, row k = ⌊i / cols⌋.
 */
import { describe, expect, it } from "vitest";
import {
  mirrorHalfBeadOff,
  NEIGHBOUR_STRIDE,
  neighbourTable,
  stitchLayout,
  stitchRules,
  type ChartRow,
  type Corner,
} from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
type Box = { x: number; y: number; w: number; h: number };

const layout = (cols: number, rows: number, drop: number) => stitchLayout({ stitch: "peyote", cols, rows, drop, beadW: H, beadH: D });
const rulesOf = (cols: number, rows: number, drop: number) => stitchRules({ stitch: "peyote", cols, rows, drop });

function expectBox(b: Box, x: number, y: number, label = "") {
  expect(b.x, `${label} x`).toBeCloseTo(x, 9);
  expect(b.y, `${label} y`).toBeCloseTo(y, 9);
  expect(b.w, `${label} w`).toBeCloseTo(H, 9);
  expect(b.h, `${label} h`).toBeCloseTo(D, 9);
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
function shareEdge(a: Box, b: Box): boolean {
  const ySpan = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const xSpan = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const vertical = Math.abs(a.x + a.w - b.x) < EPS || Math.abs(b.x + b.w - a.x) < EPS;
  const horizontal = Math.abs(a.y + a.h - b.y) < EPS || Math.abs(b.y + b.h - a.y) < EPS;
  return (vertical && ySpan > EPS) || (horizontal && xSpan > EPS);
}

/** Every Drop count × parity of the number of Stitch groups in a row (groups = cols ÷ drop). */
const SIZES: { drop: number; cols: number; groups: "even" | "odd" }[] = [
  { drop: 2, cols: 4, groups: "even" },
  { drop: 2, cols: 6, groups: "odd" },
  { drop: 2, cols: 8, groups: "even" },
  { drop: 3, cols: 6, groups: "even" },
  { drop: 3, cols: 9, groups: "odd" },
];

describe("decision D11: boxes and size of N-drop peyote", () => {
  it("2-drop 4 × 2: columns 2 and 3 (the odd Stitch group) are drawn D/2 lower; height = rows·D + D/2", () => {
    const l = layout(4, 2, 2);
    expect(l).toMatchObject({ stitch: "peyote", kind: "grid", cols: 4, rows: 2 });
    expectBox(l.box(0), 0, 0, "c0 k0");
    expectBox(l.box(1), 1.3, 0, "c1 k0 (same group as c0)");
    expectBox(l.box(2), 2.6, 0.8, "c2 k0 (odd group)");
    expectBox(l.box(3), 3.9, 0.8, "c3 k0 (odd group)");
    expectBox(l.box(7), 3.9, 2.4, "c3 k1");
    expect(l.width).toBeCloseTo(5.2, 9);
    expect(l.height).toBeCloseTo(4.0, 9);
    expect(l.widthMm).toBeCloseTo(5.2, 9);
    expect(l.lengthMm).toBeCloseTo(4.0, 9);
  });

  it("3-drop 9 × 1 (three groups): groups 0 and 2 high, group 1 low; the last group is not offset", () => {
    const l = layout(9, 1, 3);
    expectBox(l.box(2), 2.6, 0, "c2 (group 0)");
    expectBox(l.box(3), 3.9, 0.8, "c3 (group 1)");
    expectBox(l.box(5), 6.5, 0.8, "c5 (group 1)");
    expectBox(l.box(6), 7.8, 0, "c6 (group 2)");
    expect(l.width).toBeCloseTo(11.7, 9);
    expect(l.height).toBeCloseTo(2.4, 9);
  });

  it("every box's size is H × D and no two beads overlap, for every Drop count and parity", () => {
    for (const { drop, cols } of SIZES) {
      const l = layout(cols, 3, drop);
      for (let i = 0; i < cols * 3; i++) {
        expect(l.box(i).w, `${drop}-drop ${cols} box ${i} w`).toBeCloseTo(H, 9);
        for (let j = i + 1; j < cols * 3; j++) {
          expect(overlaps(l.box(i), l.box(j).x, l.box(j).y, l.box(j).x + H, l.box(j).y + D), `${i} overlaps ${j}`).toBe(false);
        }
      }
    }
  });
});

describe("decision D11: a click paints the bead clicked and nothing in the notches (cellAt)", () => {
  for (const { drop, cols, groups } of SIZES) {
    it(`${drop}-drop ${cols} × 3 (${groups} groups): every bead centre, and 1e-6 mm inside each edge, gives that bead`, () => {
      const l = layout(cols, 3, drop);
      for (let i = 0; i < cols * 3; i++) {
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

  it("2-drop 4 × 2: the notch above the odd group is -1 in both of its columns; near miss: just below the notch is the top bead", () => {
    const l = layout(4, 2, 2);
    expect(l.cellAt(2.6 + 0.65, 0.4)).toBe(-1);
    expect(l.cellAt(3.9 + 0.65, 0.4)).toBe(-1);
    expect(l.cellAt(2.6 + 0.65, 0.8 + 1e-6)).toBe(2);
    expect(l.cellAt(3.9 + 0.65, 0.8 + 1e-6)).toBe(3);
    // near miss: the even group's columns have no notch there
    expect(l.cellAt(0.65, 0.4)).toBe(0);
    expect(l.cellAt(1.3 + 0.65, 0.4)).toBe(1);
  });

  it("2-drop 4 × 2: the gap below the even group is -1; near miss: the odd group reaches the bottom", () => {
    const l = layout(4, 2, 2);
    expect(l.cellAt(0.65, 3.2 + 0.4)).toBe(-1);
    expect(l.cellAt(1.3 + 0.65, 3.2 + 0.4)).toBe(-1);
    expect(l.cellAt(0.65, 3.2 - 1e-6)).toBe(4);
    expect(l.cellAt(2.6 + 0.65, 3.2 + 0.4)).toBe(6);
    expect(l.cellAt(3.9 + 0.65, 3.2 + 0.4)).toBe(7);
  });

  it("the group boundary falls between two columns: x just left of 2·H is column 1 (high), just right is column 2 (low)", () => {
    const l = layout(4, 2, 2);
    expect(l.cellAt(2.6 - 1e-6, 0.2)).toBe(1);
    expect(l.cellAt(2.6 + 1e-6, 0.2)).toBe(-1);
    expect(l.cellAt(2.6 + 1e-6, 0.9)).toBe(2);
  });

  it("points outside the drawing give -1", () => {
    const l = layout(6, 3, 3);
    expect(l.cellAt(-0.01, 0.5)).toBe(-1);
    expect(l.cellAt(0.5, -0.01)).toBe(-1);
    expect(l.cellAt(l.width + 0.01, 0.5)).toBe(-1);
    expect(l.cellAt(0.5, l.height + 0.01)).toBe(-1);
  });
});

describe("decision D11: cellsIn equals a brute-force overlap scan", () => {
  for (const { drop, cols } of SIZES) {
    it(`${drop}-drop ${cols} × 5: 40 fixed rectangles`, () => {
      const l = layout(cols, 5, drop);
      const rand = rng(cols * 1000 + drop * 10);
      for (let n = 0; n < 40; n++) {
        const x0 = -1 + rand() * (l.width + 2);
        const y0 = -1 + rand() * (l.height + 2);
        const x1 = x0 + rand() * (l.width / 2);
        const y1 = y0 + rand() * (l.height / 2);
        const want: number[] = [];
        for (let i = 0; i < cols * 5; i++) if (overlaps(l.box(i), x0, y0, x1, y1)) want.push(i);
        expect([...l.cellsIn(x0, y0, x1, y1)], `rect ${n}`).toEqual(want);
      }
    });
  }

  it("near miss: a rectangle that only touches the edge of a box does not include it", () => {
    // 2-drop 4 × 2: [0, 2.6) × [0, 1.6) is exactly boxes 0 and 1; boxes 2 and 3 (x from 2.6) only touch it.
    expect([...layout(4, 2, 2).cellsIn(0, 0, 2.6, 1.6)]).toEqual([0, 1]);
  });

  it("a rectangle covering the whole drawing lists every cell in index order", () => {
    const l = layout(9, 4, 3);
    expect([...l.cellsIn(-1, -1, l.width + 1, l.height + 1)]).toEqual(Array.from({ length: 36 }, (_, i) => i));
  });
});

describe("decision D11: neighbours are the beads whose boxes share an edge", () => {
  const neighbours = (cols: number, rows: number, drop: number, i: number): number[] => {
    const out: number[] = [];
    rulesOf(cols, rows, drop).forEachNeighbour(i, (j) => out.push(j));
    return out;
  };
  const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

  for (const { drop, cols, groups } of SIZES) {
    it(`${drop}-drop ${cols} × 4 (${groups} groups): neighbours equal brute force over the boxes, each once, symmetric`, () => {
      const l = layout(cols, 4, drop);
      const n = cols * 4;
      const sets: Set<number>[] = [];
      for (let i = 0; i < n; i++) {
        const got = neighbours(cols, 4, drop, i);
        expect(new Set(got).size, `cell ${i} visits a neighbour twice: ${got}`).toBe(got.length);
        const want: number[] = [];
        for (let j = 0; j < n; j++) if (j !== i && shareEdge(l.box(i), l.box(j))) want.push(j);
        expect(sorted(got), `cell ${i}`).toEqual(want);
        sets.push(new Set(got));
      }
      for (let i = 0; i < n; i++) for (const j of sets[i]) expect(sets[j].has(i), `${i} → ${j} but not back`).toBe(true);
    });

    it(`${drop}-drop ${cols} × 4: the neighbour table holds the callback's neighbours, in the same order, -1 for an empty slot`, () => {
      const table = neighbourTable({ stitch: "peyote", cols, rows: 4, drop });
      expect(table).not.toBeNull();
      for (let i = 0; i < cols * 4; i++) {
        const want = neighbours(cols, 4, drop, i);
        const slots = [...table!.subarray(i * NEIGHBOUR_STRIDE, (i + 1) * NEIGHBOUR_STRIDE)];
        expect(
          slots.filter((s) => s >= 0),
          `cell ${i}`,
        ).toEqual(want);
        expect(slots.length).toBe(NEIGHBOUR_STRIDE);
      }
    });
  }

  it("2-drop 4 × 3: cell 5 (c1 k1, high group) → {1, 4, 9, 6, 2}; near miss: 10 (c2 k2) touches nothing of it", () => {
    // c1 k1 is the right-hand bead of the even group. Up (1), down (9), left in the group (4), and across the group
    // boundary the odd group's beads at k1 and k0 (the even bead touches the row above): 6 and 2.
    const n5 = neighbours(4, 3, 2, 5);
    expect(sorted(n5)).toEqual([1, 2, 4, 6, 9]);
    expect(n5).not.toContain(10);
  });

  it("2-drop 4 × 3: cell 6 (c2 k1, low group) → {2, 10, 7, 5, 9}: the odd bead touches the beads of the group beside it at k1 and k2", () => {
    expect(sorted(neighbours(4, 3, 2, 6))).toEqual([2, 5, 7, 9, 10]);
  });

  it("the beads of one group touch only at the row, never the row above or below on the side (near miss: c0 k1 of a 2-drop does not touch c1 k0)", () => {
    expect(neighbours(4, 3, 2, 4)).not.toContain(1);
  });
});

describe("decision D10: valid Start corners follow the parity of cols ÷ Drop count", () => {
  it("an even number of Stitch groups: bottom-left first, then top-right; an odd number: top-left, then top-right", () => {
    for (const { drop, cols, groups } of SIZES) {
      expect(rulesOf(cols, 4, drop).startCorners, `${drop}-drop ${cols}`).toEqual(
        groups === "even" ? ["bottom-left", "top-right"] : ["top-left", "top-right"],
      );
    }
  });

  it("near miss: the parity is that of the groups, not of the columns (2-drop 6 has an even column count but odd groups)", () => {
    expect(rulesOf(6, 4, 2).startCorners).toEqual(["top-left", "top-right"]);
    expect(rulesOf(6, 4, 3).startCorners).toEqual(["bottom-left", "top-right"]);
    // and a corner of the other parity is a RangeError
    expect(() => rulesOf(6, 4, 2).chart("bottom-left")).toThrow(RangeError);
    expect(() => rulesOf(4, 4, 2).chart("top-left")).toThrow(RangeError);
    expect(() => rulesOf(9, 4, 3).chart("bottom-right")).toThrow(RangeError);
  });

  it("chartRowCount stays 2 × rows and the stitch can still auto-turn", () => {
    expect(rulesOf(6, 4, 2)).toMatchObject({ kind: "grid", chartRowCount: 8, canAutoTurn: true, cols: 6, rows: 4 });
  });
});

type Line = [rows: number[], dir: "ltr" | "rtl", cells: number[]];
const plain = (chart: ChartRow[]): Line[] => chart.map((r) => [[...r.rows], r.dir, [...r.cells]]);
const range = (a: number, b: number) =>
  a <= b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : Array.from({ length: a - b + 1 }, (_, i) => a - i);

describe("decision D10: the reading order keeps every cell exactly once", () => {
  const fixtures: [number, number, number, Corner, Line[]][] = [
    // drop, cols, rows, corner, lines. Cells of 2-drop 4 × 2: row 0 = 0..3, row 1 = 4..7; group 0 high, group 1 low.
    [
      2,
      4,
      2,
      "bottom-left",
      [
        [[1, 2], "ltr", [4, 5, 6, 7]],
        [[3], "rtl", [3, 2]],
        [[4], "ltr", [0, 1]],
      ],
    ],
    [
      2,
      4,
      2,
      "top-right",
      [
        [[1, 2], "rtl", [3, 2, 1, 0]],
        [[3], "ltr", [4, 5]],
        [[4], "rtl", [7, 6]],
      ],
    ],
    // 3-drop 6 × 2
    [
      3,
      6,
      2,
      "top-right",
      [
        [[1, 2], "rtl", [5, 4, 3, 2, 1, 0]],
        [[3], "ltr", [6, 7, 8]],
        [[4], "rtl", [11, 10, 9]],
      ],
    ],
    // 2-drop 6 × 2 (three groups: c0 c1 high, c2 c3 low, c4 c5 high), top-left. Row 0 = 0..5, row 1 = 6..11.
    // Levels: 0 = row 0 high groups, 1 = row 0 low group, 2 = row 1 high groups, 3 = row 1 low group.
    [
      2,
      6,
      2,
      "top-left",
      [
        [[1, 2], "ltr", [0, 1, 2, 3, 4, 5]],
        [[3], "rtl", [11, 10, 7, 6]],
        [[4], "ltr", [8, 9]],
      ],
    ],
  ];

  it("2-drop 4 × 2 from bottom-left", () => {
    expect(plain(rulesOf(4, 2, 2).chart("bottom-left"))).toEqual(fixtures[0][4]);
  });
  it("2-drop 4 × 2 from top-right", () => {
    expect(plain(rulesOf(4, 2, 2).chart("top-right"))).toEqual(fixtures[1][4]);
  });
  it("3-drop 6 × 2 from top-right", () => {
    expect(plain(rulesOf(6, 2, 3).chart("top-right"))).toEqual(fixtures[2][4]);
  });
  it("2-drop 6 × 2 (odd groups) from top-left: the lines alternate the groups of the odd and the even level", () => {
    expect(plain(rulesOf(6, 2, 2).chart("top-left"))).toEqual(fixtures[3][4]);
  });

  it("every Drop count × parity × valid corner, 1 to 5 rows: each cell once, rows run 1…2·rows, directions alternate after the first line", () => {
    for (const { drop, cols } of SIZES) {
      for (let rows = 1; rows <= 5; rows++) {
        const rules = rulesOf(cols, rows, drop);
        for (const corner of rules.startCorners) {
          const label = `${drop}-drop ${cols} × ${rows} ${corner}`;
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
          chart.forEach((r, n) => {
            if (n > 0) expect(r.dir, `${label} line ${n}`).not.toBe(chart[n - 1].dir);
          });
        }
      }
    }
  });

  it("each line after the first holds one level: its beads share a row of the grid and the same drawn height", () => {
    for (const { drop, cols } of SIZES) {
      const l = layout(cols, 4, drop);
      for (const corner of rulesOf(cols, 4, drop).startCorners) {
        const chart = rulesOf(cols, 4, drop).chart(corner);
        for (const line of chart.slice(1)) {
          const ys = new Set([...line.cells].map((i) => l.box(i).y.toFixed(6)));
          expect(ys.size, `${drop}-drop ${cols} ${corner} rows ${line.rows}`).toBe(1);
        }
      }
    }
  });
});

describe("decision D11: resize keeps the stagger", () => {
  const e = (p: Partial<{ top: number; bottom: number; left: number; right: number }>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...p });

  it("2-drop: the left edge moves in steps of 4 (2 × Drop count); near miss: 2, 1 and 3 are refused", () => {
    const r = rulesOf(8, 4, 2);
    expect(r.resizeAllowed(e({ left: 4 }))).toBe(true);
    expect(r.resizeAllowed(e({ left: -4 }))).toBe(true);
    expect(r.resizeAllowed(e({ left: 8 }))).toBe(true);
    for (const left of [2, -2, 1, -1, 3, 6]) expect(r.resizeAllowed(e({ left })), `left ${left}`).toBe(false);
  });

  it("2-drop: the right edge moves in steps of 2 (the Drop count); near miss: 1 and 3 are refused", () => {
    const r = rulesOf(8, 4, 2);
    for (const right of [2, -2, 4, -4]) expect(r.resizeAllowed(e({ right })), `right ${right}`).toBe(true);
    for (const right of [1, -1, 3, -3]) expect(r.resizeAllowed(e({ right })), `right ${right}`).toBe(false);
  });

  it("3-drop: left in steps of 6, right in steps of 3", () => {
    const r = rulesOf(12, 4, 3);
    for (const left of [6, -6, 12]) expect(r.resizeAllowed(e({ left })), `left ${left}`).toBe(true);
    for (const left of [3, -3, 1, 2, 4, 5]) expect(r.resizeAllowed(e({ left })), `left ${left}`).toBe(false);
    for (const right of [3, -3, 6]) expect(r.resizeAllowed(e({ right })), `right ${right}`).toBe(true);
    for (const right of [1, 2, -1, 4]) expect(r.resizeAllowed(e({ right })), `right ${right}`).toBe(false);
  });

  it("top and bottom move by any number of rows, at every Drop count", () => {
    for (const drop of [2, 3]) {
      const r = rulesOf(drop * 4, 4, drop);
      for (const p of [{ top: 1 }, { top: -1 }, { bottom: 3 }, { bottom: -1 }, { top: 1, bottom: 1 }]) {
        expect(r.resizeAllowed(e(p)), `${drop}-drop ${JSON.stringify(p)}`).toBe(true);
      }
    }
  });

  it("refused when the columns left would hold fewer than two Stitch groups; near miss: exactly two is allowed", () => {
    expect(rulesOf(6, 4, 2).resizeAllowed(e({ right: -2 }))).toBe(true); // 4 columns = two groups
    expect(rulesOf(6, 4, 2).resizeAllowed(e({ right: -4 }))).toBe(false); // 2 columns = one group
    expect(rulesOf(4, 4, 2).resizeAllowed(e({ left: -4 }))).toBe(false);
    expect(rulesOf(9, 4, 3).resizeAllowed(e({ right: -3 }))).toBe(true); // 6 columns
    expect(rulesOf(9, 4, 3).resizeAllowed(e({ right: -6 }))).toBe(false); // 3 columns
  });

  it("the column count stays a multiple of the Drop count after every allowed edge change", () => {
    for (const { drop, cols } of SIZES) {
      const r = rulesOf(cols, 4, drop);
      for (let left = -12; left <= 12; left++) {
        for (let right = -12; right <= 12; right++) {
          if (r.resizeAllowed(e({ left, right }))) expect((cols + left + right) % drop, `${drop}-drop ${cols} ${left}/${right}`).toBe(0);
        }
      }
    }
  });

  it("a resize keeps every bead's drawn height: the group parity of a surviving column does not change", () => {
    for (const { drop, cols } of SIZES) {
      const r = rulesOf(cols, 4, drop);
      for (let left = -12; left <= 12; left++) {
        if (!r.resizeAllowed(e({ left }))) continue;
        // Old column c becomes new column c + left (a negative left removes columns on the left).
        for (let c = Math.max(0, -left); c < cols; c++) {
          const before = Math.floor(c / drop) % 2;
          const after = Math.floor((c + left) / drop) % 2;
          expect(after, `${drop}-drop ${cols} left ${left} col ${c}`).toBe(before);
        }
      }
    }
  });
});

describe("decision D11: row shifts (paste and repeat) keep the stagger", () => {
  it("peyote moves whole rows without changing any column's height, at every Drop count: any shift is allowed", () => {
    for (const { drop, cols } of SIZES) {
      const r = rulesOf(cols, 10, drop);
      for (const s of [0, 1, -1, 2, 3]) expect(r.rowShiftAllowed(s), `${drop}-drop shift ${s}`).toBe(true);
    }
  });
});

describe("decision D11: mirrorHalfBeadOff for N-drop peyote", () => {
  const off = (cols: number, rows: number, drop: number, axis: "h" | "v") =>
    mirrorHalfBeadOff({ stitch: "peyote", cols, rows, drop, axis });

  it("left ↔ right is off with an even number of Stitch groups and exact with an odd number", () => {
    expect(off(4, 3, 2, "h")).toBe(true);
    expect(off(8, 3, 2, "h")).toBe(true);
    expect(off(6, 3, 3, "h")).toBe(true);
    expect(off(6, 3, 2, "h")).toBe(false); // three groups
    expect(off(9, 3, 3, "h")).toBe(false);
  });

  it("near miss: the column parity is not what decides (2-drop 6 has an even column count and is exact)", () => {
    expect(off(6, 3, 2, "h")).toBe(false);
    expect(off(6, 3, 1, "h")).toBe(true);
  });

  it("top ↔ bottom is always off", () => {
    for (const { drop, cols } of SIZES)
      for (const rows of [1, 2, 4, 5]) expect(off(cols, rows, drop, "v"), `${drop}-drop ${cols} × ${rows}`).toBe(true);
  });

  it("agrees with reflecting every drawn box", () => {
    for (const { drop, cols } of SIZES) {
      for (let rows = 1; rows <= 4; rows++) {
        const l = layout(cols, rows, drop);
        for (const axis of ["h", "v"] as const) {
          let wrong = false;
          for (let i = 0; i < cols * rows; i++) {
            const c = i % cols;
            const k = Math.floor(i / cols);
            const j = axis === "h" ? k * cols + (cols - 1 - c) : (rows - 1 - k) * cols + c;
            const a = l.box(i);
            const b = l.box(j);
            const rx = axis === "h" ? l.width - a.x - a.w : a.x;
            const ry = axis === "v" ? l.height - a.y - a.h : a.y;
            if (Math.abs(b.x - rx) > 1e-9 || Math.abs(b.y - ry) > 1e-9) wrong = true;
          }
          expect(off(cols, rows, drop, axis), `${drop}-drop ${cols} × ${rows} ${axis}`).toBe(wrong);
        }
      }
    }
  });
});
