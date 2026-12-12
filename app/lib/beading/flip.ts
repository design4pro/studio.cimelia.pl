// Flip a Selection (issue #252, spec #247, ADR 0016). Pure. Like Mirror, a flip maps cells in grid space.
import { EMPTY, type Grid } from "./grid";
import { patchBuilder, type Patch } from "./pattern";
import { describeSelection, type Selection } from "./selection";
import { fringeRowsOf, staggeredHalfBeadOff, type PlacementRefusal, type StitchInput } from "./stitches";

/** Named by the direction the beads move, as Mirror is: `h` left ↔ right, `v` top ↔ bottom. */
export type FlipAxis = "h" | "v";

/**
 * Why the flip is refused, or what it does. `halfBeadOff`: no cell sits at the true reflection, so the beads land half a
 * bead off it (`staggeredHalfBeadOff`).
 */
export type Flip = { refusal: PlacementRefusal } | { selection: Selection; patch: Patch; halfBeadOff: boolean };

/**
 * Flips the Selection, and its beads within its bounds. Only beads move: a selected empty cell leaves what it lands on.
 * A bead that would land on a Locked cell or on a bead outside the Selection stays put.
 * Only top ↔ bottom can be refused: a brick's body beads and Fringe beads never move into each other (ADR 0016).
 */
export function flip(input: StitchInput, grid: Grid, selection: Selection, mask: Uint8Array | null, axis: FlipAxis): Flip {
  const { cols, cells } = grid;
  const { bounds } = describeSelection(selection, cols)!;
  const { top, bottom, left, right } = bounds;
  const mirrored = (i: number) =>
    axis === "h" ? i - (i % cols) + left + right - (i % cols) : (top + bottom - Math.floor(i / cols)) * cols + (i % cols);

  const flipped = new Uint8Array(selection.length);
  const moving: number[] = [];
  selection.forEach((v, i) => {
    if (!v) return;
    const to = mirrored(i);
    flipped[to] = 1;
    if (cells[i] === EMPTY || mask?.[i] || mask?.[to] || (!selection[to] && cells[to] !== EMPTY)) return;
    moving.push(i);
  });

  const fringe = fringeRowsOf(input);
  const inFringe = (i: number) => Math.floor(i / cols) >= grid.rows - fringe;
  if (axis === "v" && fringe > 0 && moving.some((i) => inFringe(i) !== inFringe(mirrored(i)))) return { refusal: "fringe" };

  // Every destination first, so a cell that is left and landed on keeps the bead that lands (the first value wins).
  const patch = patchBuilder(grid, mask, true);
  for (const i of moving) patch.add(mirrored(i), cells[i]);
  for (const i of moving) patch.add(i, EMPTY);
  return { selection: flipped, patch: patch.done(), halfBeadOff: staggeredHalfBeadOff(input, selection, bounds, axis) };
}
