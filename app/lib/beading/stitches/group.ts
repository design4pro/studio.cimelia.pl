// The Stitch group of a bead (spec #137, ticket #144; ADR 0010). Pure. Bead Mode steps one bead at a time; the chart
// marks the beads picked up together with the current one, so it asks the stitch geometry which they are.
//
// A Stitch group is `drop` neighbouring beads of one grid row, group g = ⌊column ÷ drop⌋, in peyote and in brick (the
// stagger only decides where a group is drawn, never which beads form it). A bead of a brick Fringe strand, loom and
// stringing, and every bead of a 1-drop design stands alone.
import { dropOf } from "./columns";
import { fringeRowsOf } from "./fringe";
import type { StitchInput } from "./index";

/**
 * The cells of the Stitch group of `cell`, in grid order: the bead itself and the beads picked up with it. `cell` alone
 * for a bead that has no group; empty for a cell outside the grid.
 */
export function stitchGroup(input: StitchInput, cell: number): Int32Array {
  const { stitch, cols, rows } = input;
  if (!Number.isInteger(cell) || cell < 0 || cell >= cols * rows) return new Int32Array(0);
  const drop = dropOf(stitch, input.drop);
  const k = Math.floor(cell / cols);
  // The clamped count, so the rows read as Fringe here are the rows `brickRules` reads as Fringe.
  const inFringe = k >= rows - fringeRowsOf(input);
  if (drop <= 1 || inFringe) return Int32Array.of(cell);
  const first = Math.floor((cell % cols) / drop) * drop;
  const last = Math.min(first + drop, cols);
  return Int32Array.from({ length: last - first }, (_, j) => k * cols + first + j);
}
