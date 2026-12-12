// What Cut and Copy take from a Selection, and what Paste puts back (spec #247, ADR 0016). Pure.
//
// Copied whole rows keep the row paste they always had: they overwrite, empty cells included. Every other clipboard is
// transparent: a cell that was not selected, or held no bead, or was Locked in a cut, leaves what it is pasted over.
import { EMPTY, type Grid } from "./grid";
import { applyTool, EMPTY_PATCH, type Patch } from "./pattern";
import { describeSelection, type Selection } from "./selection";
import { fringeRowsOf, placementRefusal, stitchRules, type PlacementRefusal, type StitchInput } from "./stitches";

export type Clipboard = Grid & {
  /** Where the block's top-left cell was, for the stagger of a paste. */
  fromRow: number;
  fromCol: number;
  /** Full-width rows: they paste from the first column. */
  wholeRows: boolean;
  /** Empty cells of the block leave what is under them. */
  transparent: boolean;
};

export type Cell = { row: number; col: number };

/** The block around the Selection, holding only selected beads and, for a cut, none that is Locked. */
function take(grid: Grid, selection: Selection, locked: Uint8Array | null): Clipboard {
  const { bounds, rows: wholeRowRange } = describeSelection(selection, grid.cols)!;
  const { top, bottom, left, right } = bounds;
  const cols = right - left + 1;
  const rows = bottom - top + 1;
  const cells = new Int8Array(cols * rows).fill(EMPTY);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = (top + r) * grid.cols + left + c;
      if (selection[i] && !locked?.[i]) cells[r * cols + c] = grid.cells[i];
    }
  return { cols, rows, cells, fromRow: top, fromCol: left, wholeRows: wholeRowRange !== null, transparent: true };
}

const holdsBead = (clip: Clipboard) => clip.cells.some((v) => v !== EMPTY);

/** Null for a Selection with nothing to copy (copied rows may be empty: pasting them empties rows). */
export function copyCells(grid: Grid, selection: Selection): Clipboard | null {
  const clip = take(grid, selection, null);
  if (clip.wholeRows) return { ...clip, transparent: false };
  return holdsBead(clip) ? clip : null;
}

/** The clipboard and the change that takes its beads off the grid; null when there is no bead to take. */
export function cutCells(grid: Grid, selection: Selection, mask: Uint8Array | null): { clipboard: Clipboard; patch: Patch } | null {
  const clipboard = take(grid, selection, mask);
  if (!holdsBead(clipboard)) return null;
  const cells: number[] = [];
  selection.forEach((v, i) => {
    if (v) cells.push(i);
  });
  return { clipboard, patch: applyTool(grid, { tool: "eraser", cells }, { mask }) };
}

/** The first and last source row holding a bead. */
function beadRows(clip: Clipboard): { top: number; bottom: number } {
  let last = clip.cells.length - 1;
  while (last > 0 && clip.cells[last] === EMPTY) last--;
  const first = clip.cells.findIndex((v) => v !== EMPTY);
  return { top: clip.fromRow + Math.floor(first / clip.cols), bottom: clip.fromRow + Math.floor(last / clip.cols) };
}

/** Where the block's top-left cell lands for a paste asked at `at`. */
const landing = (clip: Clipboard, at: Cell): Cell => (clip.wholeRows ? { row: at.row, col: 0 } : at);

/** Why the clipboard may not be pasted at `at`, or null. */
export function clipboardRefusal(input: StitchInput, clip: Clipboard, at: Cell): PlacementRefusal | null {
  const to = landing(clip, at);
  const shift = { rows: to.row - clip.fromRow, cols: to.col - clip.fromCol };
  if (clip.transparent) return placementRefusal(input, beadRows(clip), shift);
  // Copied rows keep the row rule of the stitch, which counts every copied row, empty ones too.
  const rules = stitchRules(input);
  if (rules.rowShiftAllowed(shift.rows, { top: clip.fromRow, bottom: clip.fromRow + clip.rows - 1 })) return null;
  return rules.rowShiftAllowed(shift.rows) ? "fringe" : "stagger";
}

/** The change a paste makes; empty when `clipboardRefusal` refuses it. Cells past an edge are cut off. */
export function pastePatch(input: StitchInput, grid: Grid, clip: Clipboard, at: Cell, mask: Uint8Array | null): Patch {
  if (clipboardRefusal(input, clip, at)) return EMPTY_PATCH;
  const to = landing(clip, at);
  const body = grid.rows - fringeRowsOf(input);
  // A block whose beads are all body beads stops where the Fringe starts; rows pasted into the body do too.
  const bodyOnly = clip.transparent ? beadRows(clip).bottom < body : to.row < body;
  return applyTool(
    grid,
    { tool: "paste", at: to.row * grid.cols + to.col, block: clip, until: bodyOnly ? body : grid.rows, transparent: clip.transparent },
    { mask },
  );
}
