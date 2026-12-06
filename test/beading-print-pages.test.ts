/**
 * Print pages (spec #42, ticket #45; seam B, pure module): how a chart is split into page-sized blocks.
 *
 * Expected values are literals worked by hand from the page budget, never read back from the module:
 * - A4 is 210 × 297 mm, Letter 215.9 × 279.4 mm; every page has 12 mm margins, an 8 mm header, a 6 mm column
 *   ruler above each block and an 8 mm row-number gutter beside it.
 *   The chart box is therefore A4 178 × 259 mm and Letter 183.9 × 241.4 mm.
 * - The chart is fitted to that width: cellMm = box width · (chart width / drawing width).
 * - Bead used throughout: H (beadW, along the hole) 1.3 mm, D (beadH, diameter) 1.6 mm, as in beading-stitches.test.ts.
 *
 * Spec decisions covered (#42 Q20 and "The print-pages module"): fit to page width, split by rows only, no
 * landscape; blocks keep the half-bead stagger by drawing rows at their original index; strand lines for
 * stringing; legibility floor.
 */
import { describe, expect, it } from "vitest";
import { chartPages, type PrintPaper } from "~/lib/beading/print-pages";
import { stitchLayout } from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
type Stitch = "loom" | "peyote" | "brick" | "stringing";

const layout = (stitch: Stitch, cols: number, rows: number, wrap?: number) =>
  stitchLayout({ stitch, cols, rows, beadW: H, beadH: D, wrap });

/** Chart box per paper, in mm (see the header). */
const CHART_BOX: Record<PrintPaper, { w: number; h: number }> = {
  a4: { w: 178, h: 259 },
  letter: { w: 183.9, h: 241.4 },
};

/** Units paginated: grid rows, or drawn lines for a strand. */
const unitsOf = (stitch: Stitch, cols: number, rows: number, wrap = 40) =>
  stitch === "stringing" ? Math.ceil((cols * rows) / Math.max(1, Math.min(wrap, cols * rows))) : rows;

/**
 * Height in mm that units first..last take on paper, found by drawing their boxes (a different path from the
 * module's formula): lowest edge minus highest edge, times the print scale.
 */
function blockHeightMm(l: ReturnType<typeof layout>, cellMm: number, first: number, last: number, perUnit: number): number {
  const scale = cellMm / l.box(0).w;
  const n = l.cols * l.rows;
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = first * perUnit; i <= Math.min(n - 1, (last + 1) * perUnit - 1); i++) {
    const b = l.box(i);
    top = Math.min(top, b.y);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return (bottom - top) * scale;
}

describe("chartPages: rows once, in order", () => {
  const cases: [Stitch, number, number, number?][] = [
    ["loom", 10, 120],
    ["peyote", 12, 30],
    ["peyote", 7, 1],
    ["brick", 8, 40],
    ["loom", 30, 1000],
    ["peyote", 30, 1000],
    ["brick", 30, 1000],
    ["stringing", 1, 100, 10],
    ["stringing", 1, 1200],
  ];
  for (const paper of ["a4", "letter"] as const) {
    for (const [stitch, cols, rows, wrap] of cases) {
      it(`${stitch} ${cols} × ${rows} on ${paper}: every row exactly once, in order`, () => {
        const { pages } = chartPages({ layout: layout(stitch, cols, rows, wrap), paper });
        const units = unitsOf(stitch, cols, rows, wrap);
        expect(pages[0].firstRow).toBe(0);
        for (let p = 0; p < pages.length; p++) {
          expect(pages[p].lastRow, `page ${p} is not empty`).toBeGreaterThanOrEqual(pages[p].firstRow);
          if (p > 0) expect(pages[p].firstRow, `page ${p} starts where page ${p - 1} ended`).toBe(pages[p - 1].lastRow + 1);
        }
        expect(pages[pages.length - 1].lastRow).toBe(units - 1);
      });
    }
  }
});

describe("chartPages: no block taller than the printable area", () => {
  const cases: [Stitch, number, number, number?][] = [
    ["loom", 10, 120],
    ["peyote", 12, 30],
    ["brick", 8, 40],
    ["loom", 150, 200],
    ["loom", 30, 1000],
    ["stringing", 1, 100, 10],
  ];
  for (const paper of ["a4", "letter"] as const) {
    for (const [stitch, cols, rows, wrap] of cases) {
      it(`${stitch} ${cols} × ${rows} on ${paper}: every block fits the chart box and is as full as it can be`, () => {
        const l = layout(stitch, cols, rows, wrap);
        const { cellMm, pages } = chartPages({ layout: l, paper });
        const perUnit = stitch === "stringing" ? Math.min(wrap ?? 40, cols * rows) : cols;
        const units = unitsOf(stitch, cols, rows, wrap);
        pages.forEach((page, p) => {
          const height = blockHeightMm(l, cellMm, page.firstRow, page.lastRow, perUnit);
          expect(height, `page ${p} height`).toBeLessThanOrEqual(CHART_BOX[paper].h + 1e-6);
          if (page.lastRow < units - 1) {
            // One more row would not fit, so no page is left half empty.
            const taller = blockHeightMm(l, cellMm, page.firstRow, page.lastRow + 1, perUnit);
            expect(taller, `page ${p} plus one row`).toBeGreaterThan(CHART_BOX[paper].h);
          }
        });
      });
    }
  }

  it("a bead so tall that one row is nearly a page still gets one row per page, never a taller block", () => {
    // 1 column of 2 × 100 mm beads: the fit to width alone would draw each row 8900 mm tall.
    const l = stitchLayout({ stitch: "loom", cols: 1, rows: 5, beadW: 2, beadH: 100 });
    const { cellMm, pages } = chartPages({ layout: l, paper: "a4" });
    expect(pages).toEqual([0, 1, 2, 3, 4].map((r) => ({ firstRow: r, lastRow: r })));
    expect(cellMm).toBeCloseTo(5.18, 9); // 2 mm wide beads at 259 / 100 = 2.59 × life size
  });
});

describe("chartPages: A4 and Letter", () => {
  it("a tall loom 10 × 120 needs 11 pages on A4 and 12 on Letter", () => {
    // A4: cell 17.8 × 21.907 mm, 11 rows per page. Letter: cell 18.39 × 22.634 mm, 10 rows per page.
    expect(chartPages({ layout: layout("loom", 10, 120), paper: "a4" }).pages).toHaveLength(11);
    expect(chartPages({ layout: layout("loom", 10, 120), paper: "letter" }).pages).toHaveLength(12);
  });

  it("fits the chart to the page width: cellMm is the chart box width over the columns", () => {
    expect(chartPages({ layout: layout("loom", 10, 120), paper: "a4" }).cellMm).toBeCloseTo(17.8, 9);
    expect(chartPages({ layout: layout("loom", 10, 120), paper: "letter" }).cellMm).toBeCloseTo(18.39, 9);
  });

  it("splits by rows only: 150 columns stay on one page at 178 / 150 mm a cell, no column split", () => {
    const { cellMm, pages } = chartPages({ layout: layout("loom", 150, 200), paper: "a4" });
    expect(cellMm).toBeCloseTo(178 / 150, 9);
    // Row height 1.1867 · 1.6 / 1.3 = 1.4605 mm → 177 rows per page.
    expect(pages).toEqual([
      { firstRow: 0, lastRow: 176 },
      { firstRow: 177, lastRow: 199 },
    ]);
  });
});

describe("chartPages: 1 000 rows", () => {
  it("the longest design (30 × 1000, 30 000 cells) is 29 pages of at most 35 rows on A4", () => {
    // Cell 5.933 × 7.303 mm: 35 rows = 255.6 mm fit, 36 do not.
    const { pages } = chartPages({ layout: layout("loom", 30, 1000), paper: "a4" });
    expect(pages).toHaveLength(29);
    expect(pages[0]).toEqual({ firstRow: 0, lastRow: 34 });
    expect(pages[28]).toEqual({ firstRow: 980, lastRow: 999 });
  });

  it("never makes more pages than rows, however tall the bead", () => {
    const l = stitchLayout({ stitch: "loom", cols: 1, rows: 1000, beadW: 2, beadH: 100 });
    expect(chartPages({ layout: l, paper: "letter" }).pages).toHaveLength(1000);
  });
});

describe("chartPages: half-bead stagger", () => {
  it("a peyote block keeps room for the lowered odd columns: 12 × 30 is 13 rows a page, not 14", () => {
    // Cell 11.41 mm wide, rows 18.256 mm: 13 rows + the D/2 drop = 246.4 mm fit; 14 rows + drop = 264.7 mm do not.
    // Without the drop 14 rows (255.6 mm) would fit, which is what this case tells apart.
    const { pages } = chartPages({ layout: layout("peyote", 12, 30), paper: "a4" });
    expect(pages).toEqual([
      { firstRow: 0, lastRow: 12 },
      { firstRow: 13, lastRow: 25 },
      { firstRow: 26, lastRow: 29 },
    ]);
  });

  it("a peyote block that starts on an odd row is numbered by its original row", () => {
    const { pages } = chartPages({ layout: layout("peyote", 12, 30), paper: "a4" });
    expect(pages[1].firstRow % 2).toBe(1);
  });

  it("a brick block that starts on an odd row is numbered by its original row, so its offset is kept", () => {
    // Brick 8 × 40: cell 20.94 mm wide, rows 17.015 mm → 15 rows a page, so page 2 starts on row 15 (odd).
    const l = layout("brick", 8, 40);
    const { pages } = chartPages({ layout: l, paper: "a4" });
    expect(pages).toEqual([
      { firstRow: 0, lastRow: 14 },
      { firstRow: 15, lastRow: 29 },
      { firstRow: 30, lastRow: 39 },
    ]);
    // The row drawn at the top of page 2 is half a bead right, by its original index.
    expect(l.box(pages[1].firstRow * 8).x).toBeCloseTo(D / 2, 9);
  });

  it("a brick chart is fitted with its half-bead offset inside the page width", () => {
    // Drawing is 8 · 1.6 + 0.8 = 13.6 mm wide; fitted to 178 mm the cell (1.6 mm) is 20.94 mm.
    expect(chartPages({ layout: layout("brick", 8, 40), paper: "a4" }).cellMm).toBeCloseTo((1.6 * 178) / 13.6, 9);
  });
});

describe("chartPages: stringing", () => {
  it("paginates a strand by drawn lines: 100 beads in lines of 10 are 10 lines, 7 to a page", () => {
    // Line pitch 1.6 · 1.6 = 2.56 mm; at 13.69 × life size 7 lines = 6 · 35.05 + 21.9 = 232.2 mm fit, 8 = 267.3 do not.
    const { pages } = chartPages({ layout: layout("stringing", 1, 100, 10), paper: "a4" });
    expect(pages).toEqual([
      { firstRow: 0, lastRow: 6 },
      { firstRow: 7, lastRow: 9 },
    ]);
  });

  it("a strand that fits one page is one block of its lines", () => {
    // 400 beads in the default lines of 40 = 10 lines of 4.45 mm cells.
    const { cellMm, pages } = chartPages({ layout: layout("stringing", 1, 400), paper: "a4" });
    expect(cellMm).toBeCloseTo(4.45, 9);
    expect(pages).toEqual([{ firstRow: 0, lastRow: 9 }]);
  });
});

describe("chartPages: legibility floor", () => {
  it("a chart of the largest width (150 columns) is not raised to the floor: the fit wins", () => {
    expect(chartPages({ layout: layout("loom", 150, 10), paper: "a4" }).cellMm).toBeCloseTo(1.18667, 4);
  });

  it("a chart wider than any design (400 columns) is raised to the 1 mm floor, not printed as dust", () => {
    expect(chartPages({ layout: layout("loom", 400, 2), paper: "a4" }).cellMm).toBe(1);
  });

  it("the floor starts at the 1 mm line: 177 columns keep their 1.0056 mm fit, 179 are raised to 1 mm", () => {
    expect(chartPages({ layout: layout("loom", 177, 2), paper: "a4" }).cellMm).toBeCloseTo(178 / 177, 9);
    expect(chartPages({ layout: layout("loom", 179, 2), paper: "a4" }).cellMm).toBe(1);
  });
});
