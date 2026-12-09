// The editor's Ruler and Centre guides (issue #151): view helpers drawn over the grid, never part of the Design. Pure, so
// the canvas only draws what this returns and the maths is tested in workerd. Positions are device px on the visible
// canvas, snapped the way `cellRect` snaps bead edges, so a line sits exactly on the edge between two beads.
import { GUIDE_WAYS, stepFor } from "~/lib/beading/print-chart";
import type { StitchLayout } from "~/lib/beading/stitches";
import { backingSize, cellRect, snap, visibleRectMm, type View } from "./canvas-view";

/** Grid lines are drawn only when a bead's short side is at least this many CSS px; smaller, they would be all line. */
export const GRID_LINES_MIN_PX = 6;

/** The Ruler's bands, in CSS px: the top one holds the column numbers, the left one the row numbers. */
export const RULER_TOP_PX = 16;
export const RULER_LEFT_PX = 24;
/** Room a column number (up to three digits) and a row number need along their axis, in CSS px. */
const COLUMN_LABEL_PX = 26;
const ROW_LABEL_PX = 14;

/**
 * The middle of `count` beads along one axis, in beads from the start edge. An odd count has a middle bead and the line
 * runs through its axis (`bead` is its index); an even count has none, and the line falls on the edge between the two
 * middle beads (`bead` is null). No beads (or a count that is not a whole number) give no line.
 */
export type CentreLine = { at: number; bead: number | null };

export function centreLine(count: number): CentreLine | null {
  if (!Number.isInteger(count) || count < 1) return null;
  return { at: count / 2, bead: count % 2 === 1 ? (count - 1) / 2 : null };
}

export type GridLines = {
  /** x of each vertical line between beads, in device px; empty when beads are too small for lines, or the stitch has none. */
  columns: number[];
  /** y of each horizontal line between beads. */
  rows: number[];
  /** The centre lines' x and y, or null where the stitch has no straight line that way. Shown even when beads are small. */
  centre: { x: number | null; y: number | null };
  /** The drawing's edges: vertical lines run from `top` to `bottom`, horizontal ones from `left` to `right`. */
  extent: { left: number; top: number; right: number; bottom: number };
};

/** The indices from `first` to `last` (both included) that can show on an axis `lo` to `hi` mm long, with one to spare. */
function visibleRange(pitchMm: number, loMm: number, hiMm: number, first: number, last: number): [number, number] {
  if (!(pitchMm > 0)) return [first, first - 1];
  return [Math.max(first, Math.floor(loMm / pitchMm) - 1), Math.min(last, Math.ceil(hiMm / pitchMm) + 1)];
}

/** What the Ruler and the Grid lines both start from at one view; null for a strand or a grid with no beads. */
function gridFrame(layout: StitchLayout, view: View) {
  if (layout.kind !== "grid" || layout.cols < 1 || layout.rows < 1) return null;
  const { cols, rows } = layout;
  const first = layout.box(0);
  return {
    cols,
    rows,
    size: backingSize(view),
    visible: visibleRectMm(view),
    first,
    /** Distance between two grid rows in mm (peyote: one grid row is two chart rows, so this is the pair's pitch). */
    rowPitch: rows > 1 ? layout.box(cols).y - first.y : first.h,
  };
}

/**
 * True when a point on the page is under one of the Ruler's bands, so the bead there is hidden. `origin` is the page
 * position of the frame's top-left corner inside its border. The bands are the first `RULER_LEFT_PX` px from the left
 * and the first `RULER_TOP_PX` px from the top; the pixel just past either is on the beads.
 */
export function underRulerBand(clientX: number, clientY: number, origin: { left: number; top: number }): boolean {
  return clientX - origin.left < RULER_LEFT_PX || clientY - origin.top < RULER_TOP_PX;
}

/** A Ruler number: `label` counts from 1; `at` is the bead's centre along the axis, in device px. */
export type RulerMark = { label: number; at: number };
export type RulerMarks = { columns: RulerMark[]; rows: RulerMark[] };

/**
 * The Ruler's numbers at this view, or null for a strand. Counts as the Colour chart on the Print page does: columns
 * from 1 at the left (the first row's beads, so brick's offset rows only shift them), rows from 1 at the top (a peyote
 * grid row is one number). A number goes on every Nth bead, the first step from the Print page's list that leaves room,
 * and only on beads whose centre is on the canvas.
 */
export function rulerMarks(layout: StitchLayout, view: View): RulerMarks | null {
  const g = gridFrame(layout, view);
  if (!g) return null;
  const { cols, rows, size, first, rowPitch } = g;
  const { x0, y0, x1, y1 } = g.visible;

  const columns: RulerMark[] = [];
  const colStep = stepFor(first.w * view.pxPerMm, COLUMN_LABEL_PX);
  const [c0, c1] = visibleRange(first.w, x0, x1, 0, cols - 1);
  for (let c = c0; c <= c1; c++) {
    if ((c + 1) % colStep !== 0) continue;
    const r = cellRect(layout, view, c);
    const at = r.x + r.w / 2;
    if (at >= 0 && at < size.width) columns.push({ label: c + 1, at });
  }
  const rowMarks: RulerMark[] = [];
  const rowStep = stepFor(rowPitch * view.pxPerMm, ROW_LABEL_PX);
  const [k0, k1] = visibleRange(rowPitch, y0, y1, 0, rows - 1);
  for (let k = k0; k <= k1; k++) {
    if ((k + 1) % rowStep !== 0) continue;
    const r = cellRect(layout, view, k * cols);
    const at = r.y + r.h / 2;
    if (at >= 0 && at < size.height) rowMarks.push({ label: k + 1, at });
  }
  return { columns, rows: rowMarks };
}

/**
 * The Grid lines and Centre guides of a grid layout at this view, or null for a strand. Lines go only where the beads
 * line up straight, as the every-tenth guides do: loom both ways, peyote vertical, brick horizontal. A line between two
 * beads is the shared edge; with an odd count the centre goes through the middle bead's axis, with an even count it
 * is the edge between the two middle beads.
 */
export function gridLines(layout: StitchLayout, view: View): GridLines | null {
  const g = gridFrame(layout, view);
  if (!g) return null;
  const { cols, rows, size, first, rowPitch } = g;
  const { x0, y0, x1, y1 } = g.visible;
  const ways = GUIDE_WAYS[layout.stitch];
  const lines = Math.min(first.w, first.h) * view.pxPerMm >= GRID_LINES_MIN_PX;

  const columns: number[] = [];
  if (ways.columns && lines) {
    const [from, to] = visibleRange(first.w, x0, x1, 1, cols - 1);
    for (let k = from; k <= to; k++) {
      const x = cellRect(layout, view, k).x;
      if (x >= 0 && x < size.width) columns.push(x);
    }
  }
  const rowLines: number[] = [];
  if (ways.rows && lines) {
    const [from, to] = visibleRange(rowPitch, y0, y1, 1, rows - 1);
    for (let r = from; r <= to; r++) {
      const y = cellRect(layout, view, r * cols).y;
      if (y >= 0 && y < size.height) rowLines.push(y);
    }
  }

  // The centre: the edge before bead `at` (even), or the middle of bead `bead` (odd).
  const colCentre = ways.columns ? centreLine(cols) : null;
  const rowCentre = ways.rows ? centreLine(rows) : null;
  let cx: number | null = null;
  if (colCentre) {
    const r = cellRect(layout, view, colCentre.bead ?? colCentre.at);
    cx = colCentre.bead == null ? r.x : r.x + Math.floor(r.w / 2);
  }
  let cy: number | null = null;
  if (rowCentre) {
    const r = cellRect(layout, view, (rowCentre.bead ?? rowCentre.at) * cols);
    cy = rowCentre.bead == null ? r.y : r.y + Math.floor(r.h / 2);
  }

  return {
    columns,
    rows: rowLines,
    centre: { x: cx, y: cy },
    extent: {
      left: snap(0, view.pxPerMm, view.scrollLeft, view.dpr),
      top: snap(0, view.pxPerMm, view.scrollTop, view.dpr),
      right: snap(layout.width, view.pxPerMm, view.scrollLeft, view.dpr),
      bottom: snap(layout.height, view.pxPerMm, view.scrollTop, view.dpr),
    },
  };
}
