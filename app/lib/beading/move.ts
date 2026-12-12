// Moving a Selection (spec #247, ADR 0016). Pure.
//
// A move takes the selected beads that are not Locked and leaves their cells empty. Selected empty cells are
// transparent: what is under them stays. The whole Selection stays inside the grid, and a bead never lands on a Locked
// cell, so a move never loses a bead of its own.
import { EMPTY, type Grid } from "./grid";
import type { Patch } from "./pattern";
import { describeSelection, type Selection } from "./selection";
import { moveRefusal, placementRefusal, type StitchInput } from "./stitches";

export type Shift = { rows: number; cols: number };

/** A Selection and, of its cells, the ones whose beads a move takes. */
export type Lift = { selection: Selection; beads: Uint8Array };

/** The cells of `within` that hold a bead a move may take; null for none. */
export function movableBeads(grid: Grid, within: Uint8Array, mask: Uint8Array | null): Uint8Array | null {
  const beads = within.map((v, i) => (v && grid.cells[i] !== EMPTY && !mask?.[i] ? 1 : 0));
  return beads.includes(1) ? beads : null;
}

/** The block of rows and columns holding a mask that is not all zero. */
const boundsOf = (mask: Uint8Array, cols: number) => describeSelection(mask, cols)!.bounds;

/** One allowed step in a direction (`rows` and `cols` each -1, 0 or 1): the shortest the stitch allows, or none. */
export function stepShift(input: StitchInput, beads: Uint8Array, direction: Shift): Shift {
  const rows = boundsOf(beads, input.cols);
  const along = (axis: keyof Shift, size: number) => {
    for (let n = 1; direction[axis] !== 0 && n < size; n++) {
      const shift = { rows: 0, cols: 0, [axis]: n * direction[axis] };
      if (!placementRefusal(input, rows, shift)) return shift[axis];
    }
    return 0;
  };
  return { rows: along("rows", input.rows), cols: along("cols", input.cols) };
}

/**
 * The shift a move asked for really makes: each way the farthest allowed one that is no farther than asked and keeps
 * the whole Selection inside the grid.
 */
export function allowedShift(input: StitchInput, lift: Lift, asked: Shift): Shift {
  const { top, bottom, left, right } = boundsOf(lift.selection, input.cols);
  const rows = boundsOf(lift.beads, input.cols);
  const along = (axis: keyof Shift, min: number, max: number) => {
    let n = Math.min(Math.max(asked[axis], min), max);
    while (n !== 0 && moveRefusal(input, rows, { rows: 0, cols: 0, [axis]: n })) n -= Math.sign(n);
    return n;
  };
  return { rows: along("rows", -top, input.rows - 1 - bottom), cols: along("cols", -left, input.cols - 1 - right) };
}

/** A cell mask shifted by a shift that keeps it inside the grid. */
function shifted(mask: Uint8Array, cols: number, shift: Shift): Uint8Array {
  const by = shift.rows * cols + shift.cols;
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) if (mask[i]) out[i + by] = 1;
  return out;
}

/**
 * The change that moves a Lift by an `allowedShift`, and the Lift where it arrives; null when a bead would land on a
 * Locked cell.
 */
export function moveLift(grid: Grid, lift: Lift, mask: Uint8Array | null, shift: Shift): { patch: Patch; lift: Lift } | null {
  const to: Lift = { selection: shifted(lift.selection, grid.cols, shift), beads: shifted(lift.beads, grid.cols, shift) };
  if (mask && to.beads.some((v, i) => v && mask[i])) return null;
  const by = shift.rows * grid.cols + shift.cols;
  const index: number[] = [];
  const before: number[] = [];
  const after: number[] = [];
  grid.cells.forEach((old, i) => {
    const next = to.beads[i] ? grid.cells[i - by] : lift.beads[i] ? EMPTY : old;
    if (next === old) return;
    index.push(i);
    before.push(old);
    after.push(next);
  });
  return { patch: { index: Int32Array.from(index), before: Int8Array.from(before), after: Int8Array.from(after) }, lift: to };
}
