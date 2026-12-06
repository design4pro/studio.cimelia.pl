// Print pages: how a chart is split into page-sized blocks (spec #42, "The print-pages module"). Pure.
//
// The chart is fitted to the page width (bead boxes capped at 8 mm) and split by rows only: no column split, no landscape (Q20).
// A block is drawn by the rows' original indices, so a brick or peyote block that starts on an odd row keeps
// its half-bead offset; the module only says which rows go on which page.
import type { StitchLayout } from "./stitches";

export type PrintPaper = "a4" | "letter";

/** `firstRow` and `lastRow` are inclusive, 0-based, in the chart's own row numbers. A strand counts its drawn lines. */
export type PrintPage = { firstRow: number; lastRow: number };

export type ChartPages = {
  /** Printed width of one bead box (the stitch layout's box width) in mm. Print scale = cellMm / layout.box(0).w. */
  cellMm: number;
  pages: PrintPage[];
};

/** What the Print page needs to lay out around the chart blocks, in mm. One source for `@page` and the page CSS. */
export type PrintMetrics = {
  paperWidthMm: number;
  paperHeightMm: number;
  marginMm: number;
  /** Running header at the top of every page. */
  headerMm: number;
  /** Column ruler above every block. */
  rulerMm: number;
  /** Row-number gutter beside every block. */
  rowNumbersMm: number;
  /** The box a block's drawing may fill: paper less margins, header, ruler and row numbers. */
  chartWidthMm: number;
  chartHeightMm: number;
  /** A bead box is never printed smaller or larger than this. A chart narrower than the chart box is centred by the page. */
  minCellMm: number;
  maxCellMm: number;
};

const PAPER_MM: Record<PrintPaper, { w: number; h: number }> = {
  a4: { w: 210, h: 297 },
  letter: { w: 215.9, h: 279.4 },
};
const MARGIN_MM = 12;
const HEADER_MM = 8;
const RULER_MM = 6;
const ROW_NUMBERS_MM = 8;
/** Smallest printed bead box. Only a chart wider than the largest design (150 columns, about 1.19 mm) reaches it. */
const MIN_CELL_MM = 1;
/** Largest printed bead box: a 2-column chart is not blown up to the page width (accepted 2026-12-06). */
const MAX_CELL_MM = 8;
/** Float noise on a block that fills the page to the last hundredth of a micron. */
const EPS = 1e-9;

export function printMetrics(paper: PrintPaper): PrintMetrics {
  const { w, h } = PAPER_MM[paper];
  return {
    paperWidthMm: w,
    paperHeightMm: h,
    marginMm: MARGIN_MM,
    headerMm: HEADER_MM,
    rulerMm: RULER_MM,
    rowNumbersMm: ROW_NUMBERS_MM,
    chartWidthMm: w - 2 * MARGIN_MM - ROW_NUMBERS_MM,
    chartHeightMm: h - 2 * MARGIN_MM - HEADER_MM - RULER_MM,
    minCellMm: MIN_CELL_MM,
    maxCellMm: MAX_CELL_MM,
  };
}

export function chartPages(input: { layout: StitchLayout; paper: PrintPaper }): ChartPages {
  const { layout, paper } = input;
  const { chartWidthMm, chartHeightMm } = printMetrics(paper);
  const n = layout.cols * layout.rows;
  const first = n > 0 ? layout.box(0) : null;
  if (!first || !(layout.width > 0) || !(first.w > 0)) return { cellMm: MIN_CELL_MM, pages: [] };

  // Units paginated: grid rows, or the drawn lines of a strand (beads per line = drawing width / bead width).
  const perUnit = layout.kind === "strand" ? Math.max(1, Math.round(layout.width / first.w)) : layout.cols;
  const units = Math.ceil(n / perUnit);
  // Drawing height of m units is m · pitch + extra: extra is peyote's D/2 drop below the last row, and a
  // strand's last line has no gap below it (extra < 0).
  const pitch = units > 1 ? layout.box(perUnit).y - first.y : first.h;
  const extra = layout.height - units * pitch;

  // Fit to the page width, but no bead box larger than the ceiling and none smaller than the legibility floor,
  // and never so large that one unit is taller than the page (a block must fit the page, so the height cap wins).
  const fit = Math.max(Math.min(chartWidthMm / layout.width, MAX_CELL_MM / first.w), MIN_CELL_MM / first.w);
  const scale = Math.min(fit, chartHeightMm / (pitch + extra));

  const perPage = Math.max(1, Math.floor((chartHeightMm / scale - extra) / pitch + EPS));
  const pages: PrintPage[] = [];
  for (let firstRow = 0; firstRow < units; firstRow += perPage) {
    pages.push({ firstRow, lastRow: Math.min(units, firstRow + perPage) - 1 });
  }
  return { cellMm: first.w * scale, pages };
}
