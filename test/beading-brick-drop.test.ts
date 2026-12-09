/**
 * 2- and 3-drop brick geometry (spec #137, ticket #142; ADR 0010; beading claims D10 and D12, confirmed by the user
 * 2026-12-09). Pure module, written red first.
 *
 * A Stitch group is `drop` neighbouring beads of one grid row. Every other row (the odd grid rows) is drawn half a
 * Stitch group, drop·D/2, to the right (D12), so a 1-drop brick is the case drop = 1. A brick bead is D wide across
 * the work and H tall along it, and a brick row is one bead tall at every Drop count.
 * Expected values are literals worked out by hand from that picture, or brute force over the drawn boxes (a different
 * path from the rules code).
 *
 * Bead used throughout: H (beadW) 1.3 mm, D (beadH) 1.6 mm. Cell i: column c = i % cols, row k = ⌊i / cols⌋.
 */
import { describe, expect, it } from "vitest";
import { mirrorHalfBeadOff, NEIGHBOUR_STRIDE, neighbourTable, stitchLayout, stitchRules, type ChartRow } from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
type Box = { x: number; y: number; w: number; h: number };

const layout = (cols: number, rows: number, drop: number) => stitchLayout({ stitch: "brick", cols, rows, drop, beadW: H, beadH: D });
const rulesOf = (cols: number, rows: number, drop: number) => stitchRules({ stitch: "brick", cols, rows, drop });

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

/** Every Drop count × parity of the number of Stitch groups in a row (groups = cols ÷ drop). */
const SIZES: { drop: number; cols: number; groups: "even" | "odd" }[] = [
  { drop: 1, cols: 4, groups: "even" },
  { drop: 1, cols: 5, groups: "odd" },
  { drop: 2, cols: 4, groups: "even" },
  { drop: 2, cols: 6, groups: "odd" },
  { drop: 3, cols: 6, groups: "even" },
  { drop: 3, cols: 9, groups: "odd" },
];

describe("decision D12: boxes and size of N-drop brick", () => {
  it("2-drop 4 × 3: the odd row is drawn one bead (drop·D/2 = 1.6 mm) right; width = cols·D + 1.6, height = rows·H", () => {
    const l = layout(4, 3, 2);
    expect(l).toMatchObject({ stitch: "brick", kind: "grid", cols: 4, rows: 3 });
    expectBox(l.box(0), 0, 0, "c0 k0");
    expectBox(l.box(3), 4.8, 0, "c3 k0");
    expectBox(l.box(4), 1.6, 1.3, "c0 k1 (odd row)");
    expectBox(l.box(7), 6.4, 1.3, "c3 k1 (odd row)");
    expectBox(l.box(8), 0, 2.6, "c0 k2 (even row again)");
    expect(l.width).toBeCloseTo(8.0, 9);
    expect(l.height).toBeCloseTo(3.9, 9);
    expect(l.widthMm).toBeCloseTo(8.0, 9);
    expect(l.lengthMm).toBeCloseTo(3.9, 9);
  });

  it("3-drop 6 × 2: the odd row is drawn 1.5 beads (2.4 mm) right; width = cols·D + 2.4", () => {
    const l = layout(6, 2, 3);
    expectBox(l.box(5), 8.0, 0, "c5 k0");
    expectBox(l.box(6), 2.4, 1.3, "c0 k1");
    expectBox(l.box(11), 10.4, 1.3, "c5 k1");
    expect(l.width).toBeCloseTo(12.0, 9);
    expect(l.height).toBeCloseTo(2.6, 9);
  });

  it("1-drop 4 × 2 is still half a bead (0.8 mm): the case drop = 1 of the same rule", () => {
    const l = layout(4, 2, 1);
    expectBox(l.box(4), 0.8, 1.3, "c0 k1");
    expect(l.width).toBeCloseTo(7.2, 9);
  });

  it("near miss: a brick of one row has no odd row, so no offset is added to the width at any Drop count", () => {
    expect(layout(6, 1, 3).width).toBeCloseTo(9.6, 9);
    expect(layout(4, 1, 2).width).toBeCloseTo(6.4, 9);
  });

  it("every box is D × H and no two beads overlap, for every Drop count and parity", () => {
    for (const { drop, cols } of SIZES) {
      const l = layout(cols, 4, drop);
      for (let i = 0; i < cols * 4; i++) {
        expect(l.box(i).w, `${drop}-drop ${cols} box ${i} w`).toBeCloseTo(D, 9);
        expect(l.box(i).h, `${drop}-drop ${cols} box ${i} h`).toBeCloseTo(H, 9);
        for (let j = i + 1; j < cols * 4; j++) {
          expect(
            overlaps(l.box(i), l.box(j).x, l.box(j).y, l.box(j).x + D, l.box(j).y + H),
            `${drop}-drop ${cols}: ${i} overlaps ${j}`,
          ).toBe(false);
        }
      }
    }
  });

  it("an absent Drop count draws as 1-drop", () => {
    const one = stitchLayout({ stitch: "brick", cols: 4, rows: 2, beadW: H, beadH: D });
    expect(one.box(4).x).toBeCloseTo(0.8, 9);
    expect(one.width).toBeCloseTo(7.2, 9);
  });
});

describe("decision D12: a click paints the bead clicked and nothing in the notches (cellAt)", () => {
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

  it("2-drop 4 × 2: the notch left of the odd row (x < 1.6) is -1; near miss: just right of it is the row's first bead", () => {
    const l = layout(4, 2, 2);
    expect(l.cellAt(0.8, 1.3 + 0.65)).toBe(-1);
    expect(l.cellAt(1.6 - 1e-6, 1.3 + 0.65)).toBe(-1);
    expect(l.cellAt(1.6 + 1e-6, 1.3 + 0.65)).toBe(4);
    // near miss: the even row above has a bead at the same x
    expect(l.cellAt(0.8, 0.65)).toBe(0);
  });

  it("3-drop 6 × 2: the notch is 2.4 mm wide; near miss: 2.4 mm in is the first bead", () => {
    const l = layout(6, 2, 3);
    expect(l.cellAt(2.4 - 1e-6, 1.3 + 0.65)).toBe(-1);
    expect(l.cellAt(1.2, 1.3 + 0.65)).toBe(-1);
    expect(l.cellAt(2.4 + 1e-6, 1.3 + 0.65)).toBe(6);
  });

  it("2-drop 4 × 2: the gap right of the even row (x ≥ 6.4) is -1; near miss: the odd row reaches there", () => {
    const l = layout(4, 2, 2);
    expect(l.cellAt(6.4 + 1e-6, 0.65)).toBe(-1);
    expect(l.cellAt(7.9, 0.65)).toBe(-1);
    expect(l.cellAt(6.4 - 1e-6, 0.65)).toBe(3);
    expect(l.cellAt(7.9, 1.3 + 0.65)).toBe(7);
  });

  it("the boundary between two rows belongs to the lower row: y = H is row 1", () => {
    const l = layout(4, 2, 2);
    expect(l.cellAt(2.0, 1.3 - 1e-6)).toBe(1);
    expect(l.cellAt(2.0, 1.3 + 1e-6)).toBe(4);
  });

  it("points outside the drawing give -1", () => {
    const l = layout(6, 3, 3);
    expect(l.cellAt(-0.01, 0.5)).toBe(-1);
    expect(l.cellAt(0.5, -0.01)).toBe(-1);
    expect(l.cellAt(l.width + 0.01, 0.5)).toBe(-1);
    expect(l.cellAt(0.5, l.height + 0.01)).toBe(-1);
  });
});

describe("decision D12: cellsIn equals a brute-force overlap scan", () => {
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
    // 2-drop 4 × 2: [0, 1.6) × [1.3, 2.6) is the notch of row 1 (its first bead starts at x = 1.6) and so empty;
    // [0, 1.6) × [0, 1.3) is exactly bead 0.
    expect([...layout(4, 2, 2).cellsIn(0, 1.3, 1.6, 2.6)]).toEqual([]);
    expect([...layout(4, 2, 2).cellsIn(0, 0, 1.6, 1.3)]).toEqual([0]);
  });

  it("a rectangle covering the whole drawing lists every cell in index order", () => {
    const l = layout(9, 4, 3);
    expect([...l.cellsIn(-1, -1, l.width + 1, l.height + 1)]).toEqual(Array.from({ length: 36 }, (_, i) => i));
  });
});

function shareEdge(a: Box, b: Box): boolean {
  const ySpan = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const xSpan = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const vertical = Math.abs(a.x + a.w - b.x) < EPS || Math.abs(b.x + b.w - a.x) < EPS;
  const horizontal = Math.abs(a.y + a.h - b.y) < EPS || Math.abs(b.y + b.h - a.y) < EPS;
  return (vertical && ySpan > EPS) || (horizontal && xSpan > EPS);
}

describe("decision D12: neighbours are the beads whose boxes share an edge", () => {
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
      const table = neighbourTable({ stitch: "brick", cols, rows: 4, drop });
      expect(table).not.toBeNull();
      expect(table!.length).toBe(cols * 4 * NEIGHBOUR_STRIDE);
      for (let i = 0; i < cols * 4; i++) {
        const want = neighbours(cols, 4, drop, i);
        const slots = [...table!.subarray(i * NEIGHBOUR_STRIDE, (i + 1) * NEIGHBOUR_STRIDE)];
        expect(
          slots.filter((s) => s >= 0),
          `cell ${i}`,
        ).toEqual(want);
      }
    });
  }

  it("2-drop 4 × 3: the offset is a whole bead, so a bead touches one bead above and one below: cell 5 (c1 k1) → {2, 4, 6, 10}", () => {
    // Row 1 is drawn one bead right, so c1 k1 spans x 3.2–4.8: exactly under c2 k0 (cell 2) and over c2 k2 (cell 10).
    expect(sorted(neighbours(4, 3, 2, 5))).toEqual([2, 4, 6, 10]);
    // near miss: c1 k0 and c1 k2 (cells 1 and 9) only share a corner point with it
    expect(neighbours(4, 3, 2, 5)).not.toContain(1);
    expect(neighbours(4, 3, 2, 5)).not.toContain(9);
  });

  it("3-drop 6 × 3: cell 7 (c1 k1, offset 1.5 beads) → {2, 3, 6, 8, 14, 15}: two beads above and two below", () => {
    // c1 k1 spans x 4.0–5.6 (2.4 + 1.6). Row 0: c2 (3.2–4.8) and c3 (4.8–6.4) overlap it; row 2 the same (cells 14, 15).
    expect(sorted(neighbours(6, 3, 3, 7))).toEqual([2, 3, 6, 8, 14, 15]);
    // near miss: c4 of the row above (6.4–8.0) does not touch
    expect(neighbours(6, 3, 3, 7)).not.toContain(4);
  });

  it("an end bead of an offset row has fewer neighbours: 3-drop 6 × 2, cell 11 (last of row 1) hangs past row 0 and touches only cell 10", () => {
    expect(sorted(neighbours(6, 2, 3, 11))).toEqual([10]);
    // cell 10 (c4 k1, x 8.8–10.4) reaches under c5 k0 (8.0–9.6)
    expect(sorted(neighbours(6, 2, 3, 10))).toEqual([5, 9, 11]);
    // the first bead of the offset row sits under c1 and c2
    expect(sorted(neighbours(6, 2, 3, 6))).toEqual([1, 2, 7]);
  });

  it("1-drop keeps today's neighbours: cell 5 of brick 4 × 3 → {1, 2, 4, 6, 9, 10}", () => {
    expect(sorted(neighbours(4, 3, 1, 5))).toEqual([1, 2, 4, 6, 9, 10]);
  });
});

type Line = [rows: number[], dir: "ltr" | "rtl", cells: number[]];
const plain = (chart: ChartRow[]): Line[] => chart.map((r) => [[...r.rows], r.dir, [...r.cells]]);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe("decision D10: valid Start corners of N-drop brick", () => {
  it("every Drop count and parity of the Stitch groups offers all four corners, bottom-left first (D3 holds at every Drop count)", () => {
    for (const { drop, cols } of SIZES) {
      expect(rulesOf(cols, 4, drop).startCorners, `${drop}-drop ${cols}`).toEqual(["bottom-left", "bottom-right", "top-left", "top-right"]);
    }
  });

  it("near miss: unlike peyote, no corner is refused for an odd number of Stitch groups (brick 3-drop 9 reads from bottom-right)", () => {
    expect(() => rulesOf(9, 4, 3).chart("bottom-right")).not.toThrow();
    expect(() => rulesOf(6, 4, 2).chart("top-left")).not.toThrow();
  });

  it("rows are counted as the beader counts them (one per grid row), and the stitch can auto-turn", () => {
    expect(rulesOf(6, 4, 2)).toMatchObject({ kind: "grid", chartRowCount: 4, canAutoTurn: true, cols: 6, rows: 4 });
  });

  it("the Start methods are the brick ones at every Drop count, the ladder first", () => {
    expect(rulesOf(6, 4, 3).startMethods).toEqual(["ladder", "two-row"]);
  });
});

describe("decision D10: the reading order of N-drop brick keeps every cell exactly once", () => {
  it("2-drop 4 × 3 from bottom-left, ladder: rows run bottom to top, turning each row; runs count beads", () => {
    expect(plain(rulesOf(4, 3, 2).chart("bottom-left"))).toEqual([
      [[1], "ltr", [8, 9, 10, 11]],
      [[2], "rtl", [7, 6, 5, 4]],
      [[3], "ltr", [0, 1, 2, 3]],
    ]);
  });

  it("2-drop 4 × 3 from bottom-left, two-row start: rows 1 and 2 as one Line, a Stitch group of each in turn", () => {
    expect(plain(rulesOf(4, 3, 2).chart("bottom-left", "two-row"))).toEqual([
      [[1, 2], "ltr", [8, 9, 4, 5, 10, 11, 6, 7]],
      [[3], "rtl", [3, 2, 1, 0]],
    ]);
  });

  it("2-drop 4 × 3 from top-right, two-row start: groups run right to left, each group's beads too", () => {
    expect(plain(rulesOf(4, 3, 2).chart("top-right", "two-row"))).toEqual([
      [[1, 2], "rtl", [3, 2, 7, 6, 1, 0, 5, 4]],
      [[3], "ltr", [8, 9, 10, 11]],
    ]);
  });

  it("3-drop 6 × 2 from bottom-left, two-row start: three beads of row 1, three of row 2, and again", () => {
    expect(plain(rulesOf(6, 2, 3).chart("bottom-left", "two-row"))).toEqual([[[1, 2], "ltr", [6, 7, 8, 0, 1, 2, 9, 10, 11, 3, 4, 5]]]);
  });

  it("every Drop count × parity × corner × Start method, 1 to 5 rows: each cell once, one Line per row (two for the pair start)", () => {
    for (const { drop, cols } of SIZES) {
      for (let rows = 1; rows <= 5; rows++) {
        const rules = rulesOf(cols, rows, drop);
        for (const corner of rules.startCorners) {
          for (const method of rules.startMethods) {
            const label = `${drop}-drop ${cols} × ${rows} ${corner} ${method}`;
            const chart = rules.chart(corner, method);
            expect(
              chart.flatMap((r) => [...r.cells]).sort((a, b) => a - b),
              label,
            ).toEqual(range(0, cols * rows - 1));
            expect(
              chart.flatMap((r) => [...r.rows]),
              label,
            ).toEqual(range(1, rows));
            for (const r of chart) {
              if (r.rows.length === 1) expect(r.cells.length, `${label} row ${r.rows}`).toBe(cols);
            }
          }
        }
      }
    }
  });

  it("each single-row Line holds one grid row, and in a two-row Line every run of Drop count beads lies in one grid row", () => {
    for (const { drop, cols } of SIZES) {
      for (const method of ["ladder", "two-row"] as const) {
        const chart = rulesOf(cols, 4, drop).chart("top-left", method);
        for (const line of chart) {
          const cells = [...line.cells];
          for (let g = 0; g < cells.length; g += drop) {
            const rowsOfGroup = new Set(cells.slice(g, g + drop).map((i) => Math.floor(i / cols)));
            expect(rowsOfGroup.size, `${drop}-drop ${cols} ${method} rows ${line.rows} group at ${g}`).toBe(1);
          }
        }
      }
    }
  });

  it("a corner or method the stitch does not have is a RangeError at every Drop count", () => {
    expect(() => rulesOf(6, 4, 2).chart("bottom-left", "starter-strip")).toThrow(RangeError);
    expect(() => rulesOf(6, 4, 3).chart("bottom-left", "rows-1-2")).toThrow(RangeError);
  });
});

describe("every cell exactly once per Start corner × Start method × Drop count, peyote and brick (the box left open on #145)", () => {
  it("peyote and brick, Drop count 1 to 3, two Stitch groups up to five, rows 1…5", () => {
    for (const stitch of ["peyote", "brick"] as const) {
      for (let drop = 1; drop <= 3; drop++) {
        for (let groups = 2; groups <= 5; groups++) {
          const cols = groups * drop;
          for (let rows = 1; rows <= 5; rows++) {
            const rules = stitchRules({ stitch, cols, rows, drop });
            for (const corner of rules.startCorners) {
              for (const method of rules.startMethods) {
                const label = `${stitch} ${drop}-drop ${cols} × ${rows} ${corner} ${method}`;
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
    }
  });
});

describe("decision D12: resize keeps the stagger", () => {
  const e = (p: Partial<{ top: number; bottom: number; left: number; right: number }>) => ({ top: 0, bottom: 0, left: 0, right: 0, ...p });

  it("2-drop: the left and right edges move in steps of 2 (the Drop count); near miss: 1 and 3 are refused", () => {
    const r = rulesOf(8, 4, 2);
    for (const edge of ["left", "right"] as const) {
      for (const n of [2, -2, 4, -4]) expect(r.resizeAllowed(e({ [edge]: n })), `${edge} ${n}`).toBe(true);
      for (const n of [1, -1, 3, -3]) expect(r.resizeAllowed(e({ [edge]: n })), `${edge} ${n}`).toBe(false);
    }
  });

  it("3-drop: the left and right edges move in steps of 3; near miss: 1, 2, 4 and 5 are refused", () => {
    const r = rulesOf(12, 4, 3);
    for (const edge of ["left", "right"] as const) {
      for (const n of [3, -3, 6]) expect(r.resizeAllowed(e({ [edge]: n })), `${edge} ${n}`).toBe(true);
      for (const n of [1, 2, 4, 5, -1, -2]) expect(r.resizeAllowed(e({ [edge]: n })), `${edge} ${n}`).toBe(false);
    }
  });

  it("1-drop keeps today's steps: one column on either side", () => {
    const r = rulesOf(6, 4, 1);
    expect(r.resizeAllowed(e({ left: 1 }))).toBe(true);
    expect(r.resizeAllowed(e({ right: -1 }))).toBe(true);
  });

  it("the top edge moves in pairs of rows at every Drop count; near miss: one row is refused; the bottom edge moves by any number", () => {
    for (const drop of [1, 2, 3]) {
      const r = rulesOf(drop * 4, 4, drop);
      for (const top of [2, -2, 4]) expect(r.resizeAllowed(e({ top })), `${drop}-drop top ${top}`).toBe(true);
      for (const top of [1, -1, 3]) expect(r.resizeAllowed(e({ top })), `${drop}-drop top ${top}`).toBe(false);
      for (const bottom of [1, -1, 3, 2]) expect(r.resizeAllowed(e({ bottom })), `${drop}-drop bottom ${bottom}`).toBe(true);
    }
  });

  it("refused when the columns left would hold fewer than two Stitch groups; near miss: exactly two is allowed", () => {
    expect(rulesOf(6, 4, 2).resizeAllowed(e({ right: -2 }))).toBe(true); // 4 columns = two groups
    expect(rulesOf(6, 4, 2).resizeAllowed(e({ right: -4 }))).toBe(false); // 2 columns = one group
    expect(rulesOf(4, 4, 2).resizeAllowed(e({ left: -2 }))).toBe(false);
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

  it("a resize keeps the stagger: no allowed change moves a surviving bead against the beads of the row above or below", () => {
    // Beads keep their neighbours' relative offset when the column shift is a whole number of Stitch groups and the
    // row shift is even: compare the drawn offset of an odd row with an even one before and after.
    for (const { drop, cols } of SIZES) {
      const r = rulesOf(cols, 6, drop);
      for (let left = -12; left <= 12; left++) {
        for (let top = -4; top <= 4; top++) {
          if (!r.resizeAllowed(e({ left, top }))) continue;
          const newCols = cols + left;
          const rows = 6 + top;
          if (newCols < 2 * drop || rows < 2) continue;
          const before = layout(cols, 6, drop);
          const after = layout(newCols, rows, drop);
          // Old bead (c = max(0, -left), k = max(0, -top)) is new bead (c + left, k + top).
          const c = Math.max(0, -left);
          const k = Math.max(0, -top);
          const oldOdd = k % 2 === 1;
          const newOdd = (k + top) % 2 === 1;
          expect(newOdd, `${drop}-drop ${cols} left ${left} top ${top}: row parity`).toBe(oldOdd);
          const dx = after.box((k + top) * newCols + c + left).x - before.box(k * cols + c).x;
          expect(dx, `${drop}-drop ${cols} left ${left} top ${top}: x shift`).toBeCloseTo(left * D, 9);
        }
      }
    }
  });
});

describe("decision D12: row shifts (paste and repeat) keep the stagger", () => {
  it("only an even number of rows is allowed, at every Drop count; near miss: odd shifts are refused", () => {
    for (const { drop, cols } of SIZES) {
      const r = rulesOf(cols, 10, drop);
      for (const s of [0, 2, -2, 4]) expect(r.rowShiftAllowed(s), `${drop}-drop shift ${s}`).toBe(true);
      for (const s of [1, -1, 3]) expect(r.rowShiftAllowed(s), `${drop}-drop shift ${s}`).toBe(false);
    }
  });
});

describe("decision D12: mirrorHalfBeadOff for N-drop brick", () => {
  const off = (cols: number, rows: number, drop: number, axis: "h" | "v") => mirrorHalfBeadOff({ stitch: "brick", cols, rows, drop, axis });

  it("left ↔ right is off once there are two rows (the odd row hangs drop·D/2 out), exact for one row", () => {
    for (const { drop, cols } of SIZES) {
      expect(off(cols, 2, drop, "h"), `${drop}-drop ${cols} × 2`).toBe(true);
      expect(off(cols, 3, drop, "h"), `${drop}-drop ${cols} × 3`).toBe(true);
      expect(off(cols, 1, drop, "h"), `${drop}-drop ${cols} × 1`).toBe(false);
    }
  });

  it("top ↔ bottom is off with an even number of rows and exact with an odd number", () => {
    for (const { drop, cols } of SIZES) {
      expect(off(cols, 4, drop, "v"), `${drop}-drop ${cols} × 4`).toBe(true);
      expect(off(cols, 3, drop, "v"), `${drop}-drop ${cols} × 3`).toBe(false);
      expect(off(cols, 5, drop, "v"), `${drop}-drop ${cols} × 5`).toBe(false);
    }
  });

  it("agrees with reflecting every drawn box", () => {
    for (const { drop, cols } of SIZES) {
      for (let rows = 1; rows <= 5; rows++) {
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
