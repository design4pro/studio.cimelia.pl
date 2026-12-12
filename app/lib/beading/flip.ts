// Flip a Selection (issue #252, spec #247, ADR 0016). Pure. Like Mirror, a flip maps cells in grid space.
import { EMPTY, type Grid } from "./grid";
import { EMPTY_PATCH, type Patch } from "./pattern";
import { describeSelection, type Selection } from "./selection";
import { dropOf, fringeRowsOf, type PlacementRefusal, type StitchInput } from "./stitches";

/** Named by the direction the beads move, as Mirror is: `h` left ↔ right, `v` top ↔ bottom. */
export type FlipAxis = "h" | "v";

/** Where each cell of the block holding the Selection lands, and the selected beads that move. */
function moves(grid: Grid, selection: Selection, mask: Uint8Array | null, axis: FlipAxis) {
  const { cols, cells } = grid;
  const { top, bottom, left, right } = describeSelection(selection, cols)!.bounds;
  const mirrored = (i: number) =>
    axis === "h" ? i - (i % cols) + left + right - (i % cols) : (top + bottom - Math.floor(i / cols)) * cols + (i % cols);
  const moving: number[] = [];
  selection.forEach((v, i) => {
    if (v && cells[i] !== EMPTY && !mask?.[i] && !mask?.[mirrored(i)]) moving.push(i);
  });
  return { mirrored, moving };
}

/**
 * The flipped Selection, and the change that flips its beads within the Selection's bounds. Only beads move: a selected
 * empty cell leaves what it lands on. A Locked cell never changes, so a bead that would land on one stays put.
 */
export function flipCells(
  grid: Grid,
  selection: Selection,
  mask: Uint8Array | null,
  axis: FlipAxis,
): { selection: Selection; patch: Patch } {
  const { cells } = grid;
  const { mirrored, moving } = moves(grid, selection, mask, axis);
  const flipped = new Uint8Array(selection.length);
  selection.forEach((v, i) => {
    if (v) flipped[mirrored(i)] = 1;
  });
  // All are taken before any is placed: a destination is often another bead's source.
  const next = cells.slice();
  for (const i of moving) next[i] = EMPTY;
  for (const i of moving) next[mirrored(i)] = cells[i];

  const index: number[] = [];
  next.forEach((v, i) => {
    if (v !== cells[i]) index.push(i);
  });
  const patch = index.length
    ? { index: Int32Array.from(index), before: Int8Array.from(index, (i) => cells[i]), after: Int8Array.from(index, (i) => next[i]) }
    : EMPTY_PATCH;
  return { selection: flipped, patch };
}

/**
 * Why the flip is refused, or null. Only top ↔ bottom can be: a brick's body beads and Fringe beads never move into
 * each other (ADR 0016). The stagger does not refuse a flip; it only puts beads half a bead off (`flipOffset`).
 */
export function flipRefusal(
  input: StitchInput,
  grid: Grid,
  selection: Selection,
  mask: Uint8Array | null,
  axis: FlipAxis,
): PlacementRefusal | null {
  const fringe = fringeRowsOf(input);
  if (axis === "h" || fringe === 0) return null;
  const inFringe = (i: number) => Math.floor(i / grid.cols) >= grid.rows - fringe;
  const { mirrored, moving } = moves(grid, selection, mask, axis);
  return moving.some((i) => inFringe(i) !== inFringe(mirrored(i))) ? "fringe" : null;
}

/**
 * True when a flip within the Selection's bounds is half a bead (brick N-drop: half a Stitch group) away from the true
 * reflection, because no cell sits at the exact mirrored position: `mirrorHalfBeadOff`, for a block anywhere in the grid.
 * Peyote staggers Stitch groups of columns, brick staggers body rows (its Fringe hangs straight under the bottom one).
 */
export function flipOffset(input: StitchInput, selection: Selection, axis: FlipAxis): boolean {
  const { top, bottom, left, right } = describeSelection(selection, input.cols)!.bounds;
  const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (input.stitch === "peyote") {
    const drop = dropOf(input.stitch, input.drop);
    const lower = (c: number) => Math.floor(c / drop) % 2;
    // Top ↔ bottom keeps the column, but swaps which of two groups sits high.
    if (axis === "v") return Math.floor(left / drop) !== Math.floor(right / drop);
    return span(left, right).some((c) => lower(c) !== lower(left + right - c));
  }
  if (input.stitch === "brick") {
    const body = input.rows - fringeRowsOf(input);
    const shifted = (r: number) => Math.min(r, body - 1) % 2;
    // Left ↔ right keeps the row, but swaps which of two differently shifted rows sits right.
    if (axis === "h") return span(top, bottom).some((r) => shifted(r) !== shifted(top));
    return span(top, bottom).some((r) => shifted(r) !== shifted(top + bottom - r));
  }
  return false;
}
