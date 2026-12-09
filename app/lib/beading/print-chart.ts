// Print chart (spec #42, ticket #49): what each page block of the Colour chart and the Symbol chart draws. Pure.
//
// `chartPages` says which rows go on which page; this module turns that and the stitch layout into millimetres per
// block: where each bead box sits, the column ruler's ticks and the row numbers. Every position is drawn from the
// layout's own box, so a brick or peyote block that starts on an odd row keeps its half-bead offset, and a strand's
// lines are the strand's own. The renderer only draws what is here; it adds no geometry of its own.
import { chartPages } from "./print-pages";
import type { Paper } from "./print-sections";
import type { StitchLayout } from "./stitches";

/** A bead box's top left, in mm from the top left of the block's drawing. The box is `cellMm` wide and `cellHeightMm` tall. */
export type ChartCell = { index: number; x: number; y: number };
/** A ruler number: `label` counts from 1; `x` is the column's centre in mm. */
export type RulerTick = { label: number; x: number };
/** A row number: `label` counts from 1 at the top of the chart (a strand: the number of the line's first bead); `y` is the row's centre in mm. */
export type RowTick = { label: number; y: number };

/**
 * Heavier guide lines after every tenth column and/or row, to count a long run at a glance: `columns` are x and `rows`
 * are y, in mm from the top left of the block's drawing. Only lines inside the block: its own edge is the outline.
 */
export type ChartGuides = { columns: number[]; rows: number[] };

export type ChartBlock = {
  /** Rows (a strand: lines) on this page, inclusive and 0-based, as `chartPages` gives them. */
  firstRow: number;
  lastRow: number;
  /** Height of the drawing in mm. */
  heightMm: number;
  cells: ChartCell[];
  columns: RulerTick[];
  rows: RowTick[];
  guides: ChartGuides;
};

export type PrintChart = {
  /** Printed size of one bead box, in mm. */
  cellMm: number;
  cellHeightMm: number;
  /** Width of the drawing in mm, the same on every block. */
  widthMm: number;
  blocks: ChartBlock[];
};

/** Room a ruler number needs along the ruler (up to three digits), and a row number needs down the gutter, in mm. */
const COLUMN_LABEL_MM = 3.6;
const ROW_LABEL_MM = 2.4;
/** Labels go on every Nth column or row; the first step that leaves room. */
const STEPS = [1, 2, 5, 10, 20, 50, 100] as const;

/** A guide line goes after every Nth column or row. */
const GUIDE_EVERY = 10;
/**
 * Which ways a stitch has guide lines. Loom is a plain grid: both. Peyote's odd columns hang half a bead lower, so a line
 * across the rows would cut beads: columns only. Brick's odd rows are offset half a bead, so a line down the columns
 * would cut beads: rows only. A strand has no columns or rows to count.
 */
export const GUIDE_WAYS = {
  loom: { columns: true, rows: true },
  peyote: { columns: true, rows: false },
  brick: { columns: false, rows: true },
  stringing: { columns: false, rows: false },
} as const;

/** The editor's Ruler numbers the same way (`~/lib/designer/canvas-guides`), so the step rule is shared. */
export const stepFor = (spacingMm: number, needMm: number) => STEPS.find((s) => s * spacingMm >= needMm) ?? STEPS[STEPS.length - 1];

export function printChart(input: { layout: StitchLayout; paper: Paper }): PrintChart {
  const { layout, paper } = input;
  const { cellMm, pages } = chartPages({ layout, paper });
  const n = layout.cols * layout.rows;
  const first = n > 0 ? layout.box(0) : null;
  if (!first || pages.length === 0) return { cellMm, cellHeightMm: 0, widthMm: 0, blocks: [] };

  const scale = cellMm / first.w;
  const strand = layout.kind === "strand";
  // Cells per row, or per drawn line for a strand (the drawing's width over the bead width), as `chartPages` counts them.
  const perUnit = strand ? Math.max(1, Math.round(layout.width / first.w)) : layout.cols;
  const units = Math.ceil(n / perUnit);
  const pitchMm = (units > 1 ? layout.box(perUnit).y - first.y : first.h) * scale;

  const columnStep = stepFor(cellMm, COLUMN_LABEL_MM);
  const rowStep = stepFor(pitchMm, ROW_LABEL_MM);
  // The ruler counts the first row's beads: every row has the same columns, and brick's offset rows only shift them.
  const columnCentre = (c: number) => (layout.box(c).x + layout.box(c).w / 2) * scale;
  const columns: RulerTick[] = [];
  for (let c = 0; c < perUnit; c++) if (columnStep === 1 || (c + 1) % columnStep === 0) columns.push({ label: c + 1, x: columnCentre(c) });

  const ways = GUIDE_WAYS[layout.stitch];
  // The column guides are the same on every block: a line after the box of the first row's tenth, twentieth ... column.
  const guideColumns: number[] = [];
  if (ways.columns) {
    for (let c = GUIDE_EVERY - 1; c < perUnit - 1; c += GUIDE_EVERY) guideColumns.push((layout.box(c).x + layout.box(c).w) * scale);
  }

  const blocks = pages.map(({ firstRow, lastRow }): ChartBlock => {
    const startCell = firstRow * perUnit;
    const endCell = Math.min(n, (lastRow + 1) * perUnit);
    // The block's top is its first row's top edge: for peyote the even columns' (the odd ones hang half a bead lower).
    let top = Infinity;
    for (let i = startCell; i < Math.min(endCell, startCell + perUnit); i++) top = Math.min(top, layout.box(i).y);
    let bottom = -Infinity;
    const cells: ChartCell[] = [];
    for (let i = startCell; i < endCell; i++) {
      const b = layout.box(i);
      bottom = Math.max(bottom, b.y + b.h);
      cells.push({ index: i, x: b.x * scale, y: (b.y - top) * scale });
    }

    const rowTick = (u: number): RowTick => {
      const b = layout.box(u * perUnit);
      return { label: strand ? u * perUnit + 1 : u + 1, y: (b.y - top + b.h / 2) * scale };
    };
    // Every rowStep-th row is numbered, counted from the top of the chart, not from the page.
    const rows: RowTick[] = [];
    for (let u = firstRow; u <= lastRow; u++) if (rowStep === 1 || (u + 1) % rowStep === 0) rows.push(rowTick(u));
    // A block always carries a number: its first row too, unless the next number is too close to read both.
    if (rows.length === 0 || (rows[0].label !== rowTick(firstRow).label && rows[0].y - rowTick(firstRow).y >= ROW_LABEL_MM)) {
      rows.unshift(rowTick(firstRow));
    }
    // Row guides go under every tenth row of the whole chart that has another row below it on this page.
    const guideRows: number[] = [];
    if (ways.rows) {
      for (let u = firstRow; u < lastRow; u++) {
        if ((u + 1) % GUIDE_EVERY === 0) guideRows.push((layout.box(u * perUnit).y + layout.box(u * perUnit).h - top) * scale);
      }
    }
    return {
      firstRow,
      lastRow,
      heightMm: (bottom - top) * scale,
      cells,
      columns,
      rows,
      guides: { columns: guideColumns, rows: guideRows },
    };
  });
  return { cellMm, cellHeightMm: first.h * scale, widthMm: layout.width * scale, blocks };
}
