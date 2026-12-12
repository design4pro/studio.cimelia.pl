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

/** Of an empty mask, which no Selection is: `top` and `bottom` -1, `left` `cols`, `right` -1. */
export function selectionBounds(selection: Selection, cols: number): Bounds {
  let top = -1;
  let bottom = -1;
  let left = cols;
  let right = -1;
  for (let i = 0; i < selection.length; i++) {
    if (!selection[i]) continue;
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (top < 0) top = r;
    bottom = r;
    if (c < left) left = c;
    if (c > right) right = c;
  }
  return { top, bottom, left, right };
}

/** The rows of a Selection made of whole rows with no gap, which is what row copy and Repeat work on; else (or for none, or an empty mask) null. */
export function selectedRows(selection: Selection | null, cols: number): RowRange | null {
  if (!selection) return null;
  const { top, bottom } = selectionBounds(selection, cols);
  if (top < 0) return null;
  for (let i = top * cols; i < (bottom + 1) * cols; i++) if (!selection[i]) return null;
  return { top, bottom };
}
