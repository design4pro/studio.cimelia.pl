// Stitch geometry and rules (plan beadbrush-parity-phase-3a §3.2, §3.3). Pure. The only file callers import.
// Every function takes one input object (`StitchInput`: stitch, cols, rows, optional drop and fringeRows), never
// positional numbers (spec #137).
//
// The stored grid is dense and rectangular for every stitch: cell i is column c = i % cols, grid row
// k = ⌊i / cols⌋ (k = 0 at the top). The stagger lives here only:
// - `stitchLayout`: where each cell is drawn, in mm (canvas, previews, sizes);
// - `stitchRules`: grid-only rules (neighbours, start corners, reading order, resize and row-shift rules),
//   which need no bead size, so the reducer and the server use them without geometry.
import type { DesignStitch } from "~/lib/domain";
import type { Edges } from "../grid";
import { brickLayout, brickNeighbourTable, brickRules } from "./brick";
import { dropOf } from "./columns";
import { fringeRowsOf } from "./fringe";
import { loomLayout, loomRules } from "./loom";
import { peyoteLayout, peyoteNeighbourTable, peyoteRules } from "./peyote";
import { stringingLayout, stringingRules } from "./stringing";

export { DEFAULT_WRAP, STRINGING_LINE_GAP } from "./stringing";

export type BeadBox = { x: number; y: number; w: number; h: number };

export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/**
 * How the first Lines of a peyote or brick design are worked (spec #137, claim D13): peyote "Rows 1–2" together
 * (`rows-1-2`, today's start) or a starter strip (`starter-strip`: Row 1, then Row 2 on its own); brick a ladder
 * (`ladder`, today's start) or a two-row start (`two-row`: rows 1 and 2 as one Line). Loom and stringing have none.
 */
export type StartMethod = "rows-1-2" | "starter-strip" | "ladder" | "two-row";

/** The way a row is read along the canvas as drawn: across it, left to right or right to left. */
export type RowDir = "ltr" | "rtl";

export type ChartRow = {
  /** Row numbers this line covers, counted from the start corner: [3], or [1, 2] for peyote's first line; [] for a strand. */
  rows: readonly number[];
  /** Reading direction on the canvas as drawn (no rotation). A Fringe strand runs "down". */
  dir: RowDir | "down";
  /**
   * Set on a Fringe strand (brick, ADR 0010, D14): its 1-based number, the strands counted from the Start corner's side.
   * The word chart labels it "Strand n" and Bead Mode leaves it out of auto-turn. Absent on every other Line.
   */
  strand?: number;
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
  /** Brick with Fringe: the number of Fringe strands (one per column); 0 for no Fringe and for every other stitch. `chartRowCount` counts the body's rows only. */
  fringeStrands: number;
  /** True when Lines alternate direction (peyote, brick), so auto-turn has something to turn; loom and stringing read every Line the same way. */
  canAutoTurn: boolean;
  /** Valid start corners; [0] is the default. */
  startCorners: readonly Corner[];
  /** Valid start methods; [0] is the default (today's start). Empty for loom and stringing, which have none. */
  startMethods: readonly StartMethod[];
  /**
   * Pick-up order from `corner`, worked as `method`; every cell exactly once. An absent `method` is `startMethods[0]`,
   * so a caller that passes none reads as before. RangeError for a corner not in startCorners or a method not in startMethods.
   */
  chart(corner: Corner, method?: StartMethod): ChartRow[];
  /** Calls visit(j) once per cell whose bead touches bead i (shares an edge of positive length). */
  forEachNeighbour(i: number, visit: (j: number) => void): void;
  /** False when `edges` would flip the stagger or break the shape. Size limits stay in resizeGrid. */
  resizeAllowed(edges: Edges): boolean;
  /**
   * False when moving whole rows by `shift` rows would flip the stagger (brick: odd shifts). Paste and repeat use it.
   * Given the rows that move (`rows`, both included, 0-based), a brick design with Fringe also refuses a move that takes
   * body rows into the Fringe or Fringe rows into the body, or rows of both; the Fringe is straight, so inside it any shift
   * is fine. Rows moved past the last row are cut off by the caller, which reads the body's end from `chartRowCount`.
   */
  rowShiftAllowed(shift: number, rows?: { top: number; bottom: number }): boolean;
};

/**
 * What every geometry function takes (spec #137): the stitch and the grid size, plus the Drop count and the number
 * of Fringe rows. An absent `drop` is 1 and an absent `fringeRows` is 0; this step reads only those values, and
 * loom and stringing will always ignore both.
 */
export type StitchInput = {
  stitch: DesignStitch;
  cols: number;
  rows: number;
  /** Beads picked up together in peyote and brick (1 to 3). Default 1. */
  drop?: number;
  /** Rows at the bottom of a brick design read as Fringe strands. Default 0. */
  fringeRows?: number;
};

export type StitchLayoutInput = StitchInput & {
  /** H, the bead's length along the hole, in mm. */
  beadW: number;
  /** D, the bead's diameter, in mm. */
  beadH: number;
  /** Stringing only: beads per drawn line (view setting), default DEFAULT_WRAP. */
  wrap?: number;
};

export function stitchLayout(input: StitchLayoutInput): StitchLayout {
  switch (input.stitch) {
    case "stringing":
      return stringingLayout(input);
    case "peyote":
      return peyoteLayout(input);
    case "brick":
      return brickLayout(input);
    case "loom":
    default:
      return loomLayout(input);
  }
}

export function stitchRules(input: StitchInput): StitchRules {
  switch (input.stitch) {
    case "stringing":
      return stringingRules(input);
    case "peyote":
      return peyoteRules(input);
    case "brick":
      return brickRules(input);
    case "loom":
    default:
      return loomRules(input);
  }
}

/** Slots per cell in a `neighbourTable`. */
export const NEIGHBOUR_STRIDE = 6;

/**
 * Peyote and brick: the cells whose bead touches each bead, as a table of `NEIGHBOUR_STRIDE` slots per cell
 * (cell i's slots start at i · NEIGHBOUR_STRIDE), in the order `forEachNeighbour` visits them, -1 for an empty
 * slot. Fill reads it instead of calling `forEachNeighbour` once per visited bead (plan 3a §7 "Performance",
 * P4). Null for loom and stringing, which keep their callback. Build once per input and reuse.
 */
export function neighbourTable(input: StitchInput): Int32Array | null {
  if (input.stitch === "peyote") return peyoteNeighbourTable(input);
  if (input.stitch === "brick") return brickNeighbourTable(input);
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
 * `input.axis` is the mirror axis. The editor shows `designs.editor.mirrorOffsetHint` when this is true for a mirror axis that is on (G10).
 */
export function mirrorHalfBeadOff(input: StitchInput & { axis: "h" | "v" }): boolean {
  const { cols, rows, axis } = input;
  switch (input.stitch) {
    case "peyote": {
      // A Stitch group is `drop` columns: left ↔ right swaps group g with groups − 1 − g, so the copy lands in a
      // group of the other parity when the number of groups is even (D11).
      const drop = dropOf(input.stitch, input.drop);
      return cols >= 2 * drop && (axis === "v" || (cols / drop) % 2 === 0);
    }
    case "brick": {
      // A Fringe hangs straight under the body's bottom row (D14): `h` is off when the body has an offset row (two rows or
      // more, as for the body alone), and `v` always, because the copy of a body bead lands in a strand.
      const fringe = fringeRowsOf(input);
      const body = rows - fringe;
      if (fringe > 0 && axis === "v") return true;
      return body >= 2 && (axis === "h" || rows % 2 === 0);
    }
    default:
      return false;
  }
}

/**
 * True when a flip within `bounds`, the block around the selected cells, is half a bead (brick N-drop: half a Stitch
 * group) away from the true reflection: `mirrorHalfBeadOff`, for cells anywhere in the grid. Only the selected cells
 * count. Peyote staggers Stitch groups of columns, brick staggers body rows (its Fringe hangs straight under the bottom
 * one).
 */
export function staggeredHalfBeadOff(
  input: StitchInput,
  selection: Uint8Array,
  bounds: { top: number; bottom: number; left: number; right: number },
  axis: "h" | "v",
): boolean {
  if (input.stitch !== "peyote" && input.stitch !== "brick") return false;
  const peyote = input.stitch === "peyote";
  const drop = dropOf(input.stitch, input.drop);
  const body = input.rows - fringeRowsOf(input);
  // A lane is what the stagger shifts: a column in peyote, a row in brick.
  const shifted = (lane: number) => (peyote ? Math.floor(lane / drop) : Math.min(lane, body - 1)) % 2;
  const lanes = new Set<number>();
  selection.forEach((v, i) => {
    if (v) lanes.add(peyote ? i % input.cols : Math.floor(i / input.cols));
  });
  const selected = [...lanes];
  // A flip that moves the lanes themselves: each must land on one shifted as far as its own.
  if (axis === (peyote ? "h" : "v")) {
    const span = peyote ? bounds.left + bounds.right : bounds.top + bounds.bottom;
    return selected.some((lane) => shifted(lane) !== shifted(span - lane));
  }
  // A flip along the lanes swaps which of two differently shifted ones sits high (peyote) or right (brick).
  return selected.some((lane) => shifted(lane) !== shifted(selected[0]));
}

export { colsProblems, dropOf, hasDropCount, MAX_DROP, minCols } from "./columns";
export { fringeAfterResize, fringeGapStrands, fringeProblem, fringeRowsOf, readCells } from "./fringe";
export { stitchGroup } from "./group";
export { moveRefusal, placementRefusal, placementSteps, type PlacementRefusal } from "./placement";
