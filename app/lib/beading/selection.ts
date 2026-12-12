// A Selection (ADR 0016): the set of grid cells picked in the editor, one byte per cell (1 = selected), like the
// Locked cells. Never all zero: no Selection is null. Selecting changes no bead, and the Selection is not saved.

export type Selection = Uint8Array;

/** Whole grid rows, both included. */
export type RowRange = { top: number; bottom: number };

/** The smallest block of rows and columns holding a Selection, all four included. */
export type Bounds = { top: number; bottom: number; left: number; right: number };

/** The rectangle of cells with `a` and `b` as opposite corners. */
export function rectSelection(cols: number, rows: number, a: number, b: number): Selection {
  const [ar, ac, br, bc] = [Math.floor(a / cols), a % cols, Math.floor(b / cols), b % cols];
  const out = new Uint8Array(cols * rows);
  for (let r = Math.min(ar, br); r <= Math.max(ar, br); r++) out.fill(1, r * cols + Math.min(ac, bc), r * cols + Math.max(ac, bc) + 1);
  return out;
}

/** Every cell of the rows `top` to `bottom`, in either order. */
export function rowsSelection(cols: number, rows: number, top: number, bottom: number): Selection {
  return rectSelection(cols, rows, top * cols, bottom * cols + cols - 1);
}

/** The same cells of the same grid. */
export function sameSelection(a: Selection, b: Selection): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Every cell that shows the Palette entry `color`; none for an empty cell, which shows no entry. */
export function colorSelection(cells: Int8Array, color: number): Selection | null {
  return color < 0 ? null : someOf(Uint8Array.from(cells, (v) => (v === color ? 1 : 0)));
}

/** How a gesture with the select tool changes the Selection it started from. */
export type SelectOp = "replace" | "add" | "subtract";

/** `picked` alone, added to `base` or taken out of it. */
export function combineSelection(base: Selection | null, picked: Selection | null, op: SelectOp): Selection | null {
  if (op === "replace") return picked;
  if (!picked) return base;
  if (!base) return op === "add" ? picked : null;
  return someOf(base.map((v, i) => (op === "add" ? v | picked[i] : v & ~picked[i])));
}

/** The cells of a grid of `length` cells that are not in the Selection. */
export function invertSelection(selection: Selection | null, length: number): Selection | null {
  return someOf(selection ? selection.map((v) => v ^ 1) : new Uint8Array(length).fill(1));
}

/** The mask, or null when nothing is in it: a Selection is never all zero. */
function someOf(mask: Uint8Array): Selection | null {
  return mask.some((v) => v !== 0) ? mask : null;
}

export type SelectionDescription = {
  /** The smallest block of rows and columns holding the Selection. */
  bounds: Bounds;
  /** Its rows when it is whole rows with no gap, which is what row copy and Repeat work on; else null. */
  rows: RowRange | null;
  /** Every cell of `bounds` is selected. */
  rectangle: boolean;
  /** How many cells are selected. */
  count: number;
};

/** What a Selection of a grid `cols` wide is; null for none (or an empty mask, which no Selection is). */
export function describeSelection(selection: Selection | null, cols: number): SelectionDescription | null {
  if (!selection) return null;
  let top = -1;
  let bottom = -1;
  let left = cols;
  let right = -1;
  let count = 0;
  for (let i = 0; i < selection.length; i++) {
    if (!selection[i]) continue;
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (top < 0) top = r;
    bottom = r;
    if (c < left) left = c;
    if (c > right) right = c;
    count++;
  }
  if (!count) return null;
  const rectangle = count === (bottom - top + 1) * (right - left + 1);
  const wholeRows = rectangle && left === 0 && right === cols - 1;
  return { bounds: { top, bottom, left, right }, rows: wholeRows ? { top, bottom } : null, rectangle, count };
}
