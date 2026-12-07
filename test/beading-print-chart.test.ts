/**
 * Print chart (spec #42, ticket #49; seam B, pure module): what each page block of the Colour chart and the Symbol
 * chart draws. The module turns `chartPages` (which rows go on which page) and the stitch layout (where each bead sits)
 * into millimetres per block: every cell's position, the column ruler's ticks and the row numbers.
 *
 * Expected values are literals worked by hand from the page budget, never read back from the module:
 * - Bead used throughout: H (beadW, along the hole) 1.3 mm, D (beadH, diameter) 1.6 mm, as in beading-print-pages.test.ts.
 * - A4 chart box 178 × 259 mm; the chart is fitted to 178 mm but a bead box is never printed above 8 mm.
 * - Print scale = printed bead width / layout bead width.
 *
 * Spec stories covered (#42): 33 (peyote and brick keep their half-bead offset in every block), 34 (column ruler and
 * row numbers on every page block), 35 (every row printed exactly once, in order), 36 (fitted to the page width),
 * 46 (loom, peyote, brick and stringing), 47 (1 000 rows stay bounded). Q20 (split by rows only).
 */
import { describe, expect, it } from "vitest";
import { chartPages } from "~/lib/beading/print-pages";
import type { Paper } from "~/lib/beading/print-sections";
import { printChart } from "~/lib/beading/print-chart";
import { stitchLayout } from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
type Stitch = "loom" | "peyote" | "brick" | "stringing";

const layout = (stitch: Stitch, cols: number, rows: number, wrap?: number) =>
  stitchLayout({ stitch, cols, rows, beadW: H, beadH: D, wrap });

const chart = (stitch: Stitch, cols: number, rows: number, paper: Paper = "a4", wrap?: number) =>
  printChart({ layout: layout(stitch, cols, rows, wrap), paper });

describe("printChart: pages", () => {
  const cases: [Stitch, number, number, number?][] = [
    ["loom", 10, 130],
    ["peyote", 24, 60],
    ["brick", 24, 100],
    ["stringing", 1, 400, 10],
    ["loom", 30, 1000],
  ];
  for (const paper of ["a4", "letter"] as const) {
    for (const [stitch, cols, rows, wrap] of cases) {
      it(`story 35: ${stitch} ${cols} × ${rows} on ${paper}: one block per chartPages page, every cell once, in order`, () => {
        const l = layout(stitch, cols, rows, wrap);
        const { blocks } = printChart({ layout: l, paper });
        expect(blocks.map((b) => ({ firstRow: b.firstRow, lastRow: b.lastRow }))).toEqual(chartPages({ layout: l, paper }).pages);
        const seen = blocks.flatMap((b) => b.cells.map((c) => c.index));
        expect(seen).toEqual(Array.from({ length: cols * rows }, (_, i) => i));
      });
    }
  }
});

describe("printChart: loom", () => {
  // 10 × 130 on A4: bead box 8 × 9.846 mm (the 8 mm cap, 1.6 · 8 / 1.3), 26 rows a page, 5 pages.
  const { cellMm, cellHeightMm, widthMm, blocks } = chart("loom", 10, 130);

  it("story 36: the drawing is as wide as the bead boxes across, 10 × 8 mm, and every block is as wide", () => {
    expect(cellMm).toBeCloseTo(8, 9);
    expect(cellHeightMm).toBeCloseTo(9.846154, 5);
    expect(widthMm).toBeCloseTo(80, 9);
  });

  it("places a block's cells from its own top left: block 1 starts at row 26 and its cell 270 is one row down", () => {
    const b = blocks[1];
    expect(b.firstRow).toBe(26);
    const at = (i: number) => b.cells.find((c) => c.index === i);
    expect(at(260)).toEqual({ index: 260, x: 0, y: 0 });
    expect(at(269)?.x).toBeCloseTo(72, 9);
    expect(at(270)?.x).toBeCloseTo(0, 9);
    expect(at(270)?.y).toBeCloseTo(9.846154, 5);
    expect(at(519)?.y).toBeCloseTo(25 * 9.846154, 4);
  });

  it("story 34: the block's height is its rows, 26 × 9.846 mm", () => {
    expect(blocks[1].heightMm).toBeCloseTo(256, 3);
  });

  it("story 34: the column ruler repeats on every block, one number per column at the column's centre", () => {
    for (const b of blocks) {
      expect(b.columns.map((c) => c.label)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(b.columns[0].x).toBeCloseTo(4, 9);
      expect(b.columns[9].x).toBeCloseTo(76, 9);
    }
  });

  it("story 34: row numbers count rows from the top of the chart (not from the page), at each row's centre", () => {
    expect(blocks[0].rows.map((r) => r.label)).toEqual(Array.from({ length: 26 }, (_, k) => k + 1));
    expect(blocks[1].rows.map((r) => r.label)).toEqual(Array.from({ length: 26 }, (_, k) => k + 27));
    expect(blocks[1].rows[0].y).toBeCloseTo(4.923077, 5);
    expect(blocks[1].rows[1].y).toBeCloseTo(9.846154 + 4.923077, 5);
  });
});

describe("printChart: ruler and row numbers thin out when the beads are small", () => {
  // 150 × 200 on A4: bead box 1.1867 × 1.4605 mm. A label needs about 3.6 mm along the ruler and 2.4 mm down the gutter.
  const { blocks } = chart("loom", 150, 200);

  it("story 34: the ruler numbers every 5th column (5, 10 ... 150), on every block", () => {
    for (const b of blocks) {
      expect(b.columns.map((c) => c.label)).toEqual(Array.from({ length: 30 }, (_, k) => (k + 1) * 5));
    }
    // Column 5 is centred 4.5 columns across: 4.5 · 1.186667 mm.
    expect(blocks[0].columns[0].x).toBeCloseTo(5.34, 3);
  });

  it("story 34: row numbers go every 2nd row, and a block's rows are all numbered from where it starts", () => {
    expect(blocks).toHaveLength(2);
    expect(blocks[0].rows.map((r) => r.label)).toEqual(Array.from({ length: 88 }, (_, k) => (k + 1) * 2));
    expect(blocks[1].rows.map((r) => r.label)).toEqual(Array.from({ length: 12 }, (_, k) => 178 + k * 2));
  });

  it("story 34: a block always shows a row number, even a lone last row that is not on the step", () => {
    // 177 rows fit a page, so 355 rows are 177 + 177 + 1: the last block is row 355 alone, an odd number.
    const { blocks: three } = chart("loom", 150, 355);
    expect(three.map((b) => [b.firstRow, b.lastRow])).toEqual([
      [0, 176],
      [177, 353],
      [354, 354],
    ]);
    expect(three[2].rows.map((r) => r.label)).toEqual([355]);
  });

  it("story 34: no two row numbers sit closer than 2.4 mm, and none are outside the block", () => {
    for (const b of blocks) {
      for (let i = 0; i < b.rows.length; i++) {
        expect(b.rows[i].y).toBeGreaterThan(0);
        expect(b.rows[i].y).toBeLessThan(b.heightMm);
        if (i > 0) expect(b.rows[i].y - b.rows[i - 1].y).toBeGreaterThanOrEqual(2.4);
      }
    }
  });
});

describe("printChart: peyote", () => {
  // 24 × 60 on A4: width 31.2 mm fitted to 178 mm → scale 5.705128, bead box 7.4167 × 9.1282 mm.
  // 27 rows a page (259 / 5.705128 = 45.4 mm of drawing, less D/2 for the drop, over D = 1.6): pages 0–26, 27–53, 54–59.
  const { cellMm, blocks } = chart("peyote", 24, 60);

  it("story 36: the bead box is the page width over the columns, 178 / 24 mm", () => {
    expect(cellMm).toBeCloseTo(7.416667, 5);
    expect(blocks.map((b) => [b.firstRow, b.lastRow])).toEqual([
      [0, 26],
      [27, 53],
      [54, 59],
    ]);
  });

  it("story 33: odd columns sit half a bead lower in every block, also in a block that starts on an odd row", () => {
    const b = blocks[1]; // starts at row 27
    const at = (i: number) => b.cells.find((c) => c.index === i);
    expect(at(27 * 24)).toMatchObject({ x: 0 });
    expect(at(27 * 24)?.y).toBeCloseTo(0, 9);
    expect(at(27 * 24 + 1)?.x).toBeCloseTo(7.416667, 5);
    expect(at(27 * 24 + 1)?.y).toBeCloseTo(4.564103, 5); // D/2 · 5.705128
    expect(at(28 * 24 + 1)?.y).toBeCloseTo(9.128205 + 4.564103, 5);
  });

  it("story 34: the block is its rows plus the half-bead drop under the last one", () => {
    expect(blocks[0].heightMm).toBeCloseTo(27 * 9.128205 + 4.564103, 4);
    expect(blocks[0].heightMm).toBeLessThanOrEqual(259);
  });

  it("story 34: row numbers sit at the even columns' row centres, and the ruler at the column centres", () => {
    expect(blocks[1].rows[0]).toEqual({ label: 28, y: expect.closeTo(4.564103, 5) });
    expect(blocks[1].columns[0].x).toBeCloseTo(3.708333, 5);
  });
});

describe("printChart: brick", () => {
  // 24 × 100 on A4: a brick bead is D = 1.6 wide and H = 1.3 tall, odd rows half a bead right. Width 24 · 1.6 + 0.8 =
  // 39.2 mm → scale 4.540816, bead box 7.2653 × 5.9031 mm; 43 rows a page: 0–42, 43–85, 86–99.
  const { cellMm, blocks } = chart("brick", 24, 100);

  it("story 36: fitted to the page, the drawing includes the half bead of the offset rows", () => {
    expect(cellMm).toBeCloseTo(7.265306, 5);
    expect(blocks.map((b) => [b.firstRow, b.lastRow])).toEqual([
      [0, 42],
      [43, 85],
      [86, 99],
    ]);
  });

  it("story 33: a block that starts on an odd row keeps that row half a bead to the right", () => {
    const at = (b: (typeof blocks)[number], i: number) => b.cells.find((c) => c.index === i);
    // Block 1 starts on row 43 (odd): it is offset, and its next row (44) is not.
    expect(at(blocks[1], 43 * 24)?.x).toBeCloseTo(3.632653, 5);
    expect(at(blocks[1], 44 * 24)?.x).toBeCloseTo(0, 9);
    // Block 2 starts on row 86 (even) and block 0 on row 0: no offset on their first rows, an offset on their second.
    expect(at(blocks[2], 86 * 24)?.x).toBeCloseTo(0, 9);
    expect(at(blocks[2], 87 * 24)?.x).toBeCloseTo(3.632653, 5);
    expect(at(blocks[0], 0)?.x).toBeCloseTo(0, 9);
  });

  it("story 34: the ruler counts columns on the even rows' centres, whatever the row a block starts on", () => {
    expect(blocks[1].columns[0].x).toBeCloseTo(3.632653, 5); // half of a 7.265 mm bead
    expect(blocks[1].columns[0].x).toBe(blocks[0].columns[0].x);
  });
});

describe("printChart: stringing", () => {
  // A strand of 400 beads in lines of 10: width 13 mm → capped at 8 mm a bead (scale 6.153846), line pitch 2.56 mm ·
  // 6.1538 = 15.754 mm; 16 lines a page: lines 0–15, 16–31, 32–39.
  const { blocks } = chart("stringing", 1, 400, "a4", 10);

  it("story 46: paginates by lines; each block holds its lines' beads from the strand's own order", () => {
    expect(blocks.map((b) => [b.firstRow, b.lastRow])).toEqual([
      [0, 15],
      [16, 31],
      [32, 39],
    ]);
    const b = blocks[1];
    expect(b.cells[0].index).toBe(160);
    expect(b.cells[0]).toMatchObject({ x: 0 });
    expect(b.cells[0].y).toBeCloseTo(0, 9);
    expect(b.cells.find((c) => c.index === 169)?.x).toBeCloseTo(72, 9);
    expect(b.cells.find((c) => c.index === 170)?.y).toBeCloseTo(15.753846, 5);
  });

  it("story 34: the ruler counts the beads in a line and the gutter the number of the line's first bead", () => {
    const b = blocks[1];
    expect(b.columns.map((c) => c.label)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(b.rows.slice(0, 3).map((r) => r.label)).toEqual([161, 171, 181]);
  });
});

describe("printChart: ten-bead guide lines", () => {
  // A heavier line after every tenth column and/or row, counted from the left and top of the whole chart (not of the
  // page), drawn only inside a block: the block's own edge is the outline. Loom: both ways; peyote: columns only (its
  // odd columns hang half a bead, so a line across rows would cut beads); brick: rows only (its odd rows are offset,
  // so a line down the columns would cut beads); a strand has none.
  const near = (got: number[], want: number[]) => {
    expect(got).toHaveLength(want.length);
    for (const [i, w] of want.entries()) expect(got[i]).toBeCloseTo(w, 4);
  };

  it("loom: a line after columns 10 and 20 of 24 (bead box 178 / 24 mm wide)", () => {
    near(chart("loom", 24, 60).blocks[0].guides.columns, [74.166667, 148.333333]);
  });

  it("loom: a line after rows 10 and 20 on page 1, and 30, 40, 50 on page 2 from that page's own top (bead box 9.846 mm tall, 26 rows a page)", () => {
    const { blocks } = chart("loom", 10, 130);
    near(blocks[0].guides.rows, [98.461538, 196.923077]);
    near(blocks[1].guides.rows, [39.384615, 137.846154, 236.307692]);
  });

  it("near miss: the tenth row is not a guide when it is the last of its block, the block's edge is", () => {
    expect(chart("loom", 10, 10).blocks[0].guides.rows).toEqual([]);
    near(chart("loom", 10, 11).blocks[0].guides.rows, [98.461538]);
  });

  it("near miss: a 10-column chart has no column guide, an 11-column one has one", () => {
    expect(chart("loom", 10, 20).blocks[0].guides.columns).toEqual([]);
    expect(chart("loom", 11, 20).blocks[0].guides.columns).toHaveLength(1);
  });

  it("peyote: column guides only", () => {
    const b = chart("peyote", 24, 60).blocks[0];
    near(b.guides.columns, [74.166667, 148.333333]);
    expect(b.guides.rows).toEqual([]);
  });

  it("brick: row guides only, counted from the top of the chart on every page", () => {
    const { blocks } = chart("brick", 24, 100);
    expect(blocks[0].guides.columns).toEqual([]);
    near(blocks[0].guides.rows, [59.030612, 118.061224, 177.091837, 236.122449]);
    near(blocks[1].guides.rows, [41.321429, 100.352041, 159.382653, 218.413265]);
    near(blocks[2].guides.rows, [23.612245]);
  });

  it("stringing: no guide lines", () => {
    expect(chart("stringing", 1, 400, "a4", 10).blocks[0].guides).toEqual({ columns: [], rows: [] });
  });
});

describe("printChart: bounded", () => {
  it("story 47: 1 000 rows of a 30-column loom stay on a bounded number of pages with every cell once", () => {
    const { blocks } = chart("loom", 30, 1000);
    expect(blocks.length).toBeLessThanOrEqual(50);
    expect(blocks.reduce((n, b) => n + b.cells.length, 0)).toBe(30_000);
  });

  it("an empty chart has no blocks", () => {
    expect(printChart({ layout: stitchLayout({ stitch: "loom", cols: 0, rows: 0, beadW: H, beadH: D }), paper: "a4" }).blocks).toEqual([]);
  });
});
