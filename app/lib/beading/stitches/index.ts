// Stitch geometry and rules (plan beadbrush-parity-phase-3a §3.2, §3.3). Pure. The only file callers import.
//
// The stored grid is dense and rectangular for every stitch: cell i is column c = i % cols, grid row
// k = ⌊i / cols⌋ (k = 0 at the top). The stagger lives here only:
// - `stitchLayout`: where each cell is drawn, in mm (canvas, previews, sizes);
// - `stitchRules`: grid-only rules (neighbours, start corners, reading order, resize and row-shift rules),
//   which need no bead size, so the reducer and the server use them without geometry.
import type { DesignStitch } from "~/lib/domain";
import type { Edges } from "../grid";
import { brickLayout, brickNeighbourTable, brickRules } from "./brick";
import { loomLayout, loomRules } from "./loom";
import { peyoteLayout, peyoteNeighbourTable, peyoteRules } from "./peyote";
import { stringingLayout, stringingRules } from "./stringing";

export { DEFAULT_WRAP, STRINGING_LINE_GAP } from "./stringing";

export type BeadBox = { x: number; y: number; w: number; h: number };

export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export type ChartRow = {
  /** Row numbers this line covers, counted from the start corner: [3], or [1, 2] for peyote's first line; [] for a strand. */
  rows: readonly number[];
  /** Reading direction on the canvas as drawn (no rotation). */
  dir: "ltr" | "rtl";
  /** Cells in pick-up order. Empty cells are included. */
  cells: Int32Array;
};

export type StitchLayout = {
  stitch: DesignStitch;
  kind: "grid" | "strand";
  cols: number;
  rows: number;
  /** Whole drawing, in mm. */
  width: number;
  height: number;
  /** Finished beadwork in mm: along the work, and across it. */
  lengthMm: number;
  widthMm: number;
  /** Box of cell i, in mm. */
  box(i: number): BeadBox;
  /** Cell under the point (mm), or -1 (outside, between strand lines, in a peyote or brick notch). */
  cellAt(x: number, y: number): number;
  /**
   * Cells whose box overlaps the rectangle [x0, x1) × [y0, y1) in mm, in index order. A box that only
   * touches an edge does not count. Lets the canvas find its visible cells without visiting all 30 000.
   */
  cellsIn(x0: number, y0: number, x1: number, y1: number): Int32Array;
};

export type StitchRules = {
  stitch: DesignStitch;
  kind: "grid" | "strand";
  cols: number;
  rows: number;
  /** Rows as a beader counts them: peyote 2 × rows; loom and brick rows; stringing 1. */
  chartRowCount: number;
  /** True when Lines alternate direction (peyote, brick), so auto-turn has something to turn; loom and stringing read every Line the same way. */
  canAutoTurn: boolean;
  /** Valid start corners; [0] is the default. */
  startCorners: readonly Corner[];
  /** Pick-up order from `corner`; every cell exactly once. RangeError for a corner not in startCorners. */
  chart(corner: Corner): ChartRow[];
  /** Calls visit(j) once per cell whose bead touches bead i (shares an edge of positive length). */
  forEachNeighbour(i: number, visit: (j: number) => void): void;
  /** False when `edges` would flip the stagger or break the shape. Size limits stay in resizeGrid. */
  resizeAllowed(edges: Edges): boolean;
  /** False when moving whole rows by `shift` rows would flip the stagger (brick: odd shifts). Paste and repeat use it. */
  rowShiftAllowed(shift: number): boolean;
};

export function stitchLayout(input: {
  stitch: DesignStitch;
  cols: number;
  rows: number;
  /** H, the bead's length along the hole, in mm. */
  beadW: number;
  /** D, the bead's diameter, in mm. */
  beadH: number;
  /** Stringing only: beads per drawn line (view setting), default DEFAULT_WRAP. */
  wrap?: number;
}): StitchLayout {
  const { cols, rows, beadW, beadH } = input;
  switch (input.stitch) {
    case "stringing":
      return stringingLayout(cols, rows, beadW, beadH, input.wrap);
    case "peyote":
      return peyoteLayout(cols, rows, beadW, beadH);
    case "brick":
      return brickLayout(cols, rows, beadW, beadH);
    case "loom":
    default:
      return loomLayout(cols, rows, beadW, beadH);
  }
}

export function stitchRules(stitch: DesignStitch, cols: number, rows: number): StitchRules {
  switch (stitch) {
    case "stringing":
      return stringingRules(cols, rows);
    case "peyote":
      return peyoteRules(cols, rows);
    case "brick":
      return brickRules(cols, rows);
    case "loom":
    default:
      return loomRules(cols, rows);
  }
}

/** Slots per cell in a `neighbourTable`. */
export const NEIGHBOUR_STRIDE = 6;

/**
 * Peyote and brick: the cells whose bead touches each bead, as a table of `NEIGHBOUR_STRIDE` slots per cell
 * (cell i's slots start at i · NEIGHBOUR_STRIDE), in the order `forEachNeighbour` visits them, -1 for an empty
 * slot. Fill reads it instead of calling `forEachNeighbour` once per visited bead (plan 3a §7 "Performance",
 * P4). Null for loom and stringing, which keep their callback. Build once per (stitch, cols, rows) and reuse.
 */
export function neighbourTable(stitch: DesignStitch, cols: number, rows: number): Int32Array | null {
  if (stitch === "peyote") return peyoteNeighbourTable(cols, rows);
  if (stitch === "brick") return brickNeighbourTable(cols, rows);
  return null;
}

/**
 * True when the mirror copy on `axis` (`h` left ↔ right: column c ↔ cols − 1 − c; `v` top ↔ bottom: row k ↔
 * rows − 1 − k; see PaintOptions.symmetry) is drawn half a bead away from the true reflection of the painted bead,
 * because no bead sits at the exact mirror position. Mirror maps cells in grid space (plan 3a §3.5); the stagger
 * of §3.2 decides whether that copy lands where the reflection is:
 * - peyote (odd columns D/2 lower, drawing D/2 taller): `h` is off when `cols` is even (the copy lands in a
 *   column of the other parity); `v` is always off (the column keeps its parity, but reflecting the D/2-taller
 *   drawing swaps which columns sit high);
 * - brick (odd rows D/2 right, drawing D/2 wider from two rows up): `v` is off when `rows` is even; `h` is off
 *   whenever `rows` ≥ 2 (the row keeps its parity, but reflecting swaps which rows sit right);
 * - loom and stringing have no stagger: never.
 * The editor shows `designs.editor.mirrorOffsetHint` when this is true for a mirror axis that is on (G10).
 */
export function mirrorHalfBeadOff(stitch: DesignStitch, cols: number, rows: number, axis: "h" | "v"): boolean {
  switch (stitch) {
    case "peyote":
      return cols >= 2 && (axis === "v" || cols % 2 === 0);
    case "brick":
      return rows >= 2 && (axis === "h" || rows % 2 === 0);
    default:
      return false;
  }
}

/** Smallest column count: stringing 1 (and exactly 1), loom 1, peyote 2, brick 2. */
export function minCols(stitch: DesignStitch): number {
  return stitch === "peyote" || stitch === "brick" ? 2 : 1;
}
