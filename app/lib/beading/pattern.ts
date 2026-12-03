// Painting (plan bead-designer-phase-2 §3.4). Every tool is one call; the editor never changes cells any
// other way. Pure. 2b adds tools to `ToolOp` (fill, line, rect, ellipse, gradient, paste, repeat, eyedropper)
// and symmetry to `PaintOptions`; the interface stays the same.
import { EMPTY, MAX_COLORS, type Grid } from "./grid";

export type Patch = { index: Int32Array; before: Int8Array; after: Int8Array };

export type ToolOp =
  | { tool: "pencil"; cells: number[]; color: number } // cells along the drag, in order
  | { tool: "eraser"; cells: number[] };

export type PaintOptions = {
  /** Locked cells (1) are never changed. */
  mask?: Uint8Array | null;
};

export const EMPTY_PATCH: Patch = { index: new Int32Array(0), before: new Int8Array(0), after: new Int8Array(0) };

/** The cells this op changes, as a patch. Cells already at the target value are left out. Never mutates `grid`. */
export function applyTool(grid: Grid, op: ToolOp, options: PaintOptions = {}): Patch {
  const target = op.tool === "pencil" ? op.color : EMPTY;
  if (op.tool === "pencil" && !(Number.isInteger(target) && target >= 0 && target < MAX_COLORS)) return EMPTY_PATCH;
  const { cells } = grid;
  const mask = options.mask ?? null;
  const index: number[] = [];
  const before: number[] = [];
  const seen = new Set<number>();
  for (const i of op.cells) {
    if (!Number.isInteger(i) || i < 0 || i >= cells.length || seen.has(i)) continue;
    seen.add(i);
    if (cells[i] === target || (mask && mask[i])) continue;
    index.push(i);
    before.push(cells[i]);
  }
  if (index.length === 0) return EMPTY_PATCH;
  return { index: Int32Array.from(index), before: Int8Array.from(before), after: new Int8Array(index.length).fill(target) };
}

/** A new grid with the patch applied forward (after values) or back (before values). */
export function applyPatch(grid: Grid, patch: Patch, direction: "forward" | "back"): Grid {
  if (patch.index.length === 0) return grid;
  const cells = grid.cells.slice();
  const values = direction === "forward" ? patch.after : patch.before;
  for (let k = 0; k < patch.index.length; k++) cells[patch.index[k]] = values[k];
  return { cols: grid.cols, rows: grid.rows, cells };
}

/** Two patches of one stroke as one (b's cells were not in a, or are applied after it). */
export function concatPatches(a: Patch, b: Patch): Patch {
  if (b.index.length === 0) return a;
  if (a.index.length === 0) return b;
  const join = <T extends Int32Array | Int8Array>(x: T, y: T, make: (n: number) => T): T => {
    const out = make(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  return {
    index: join(a.index, b.index, (n) => new Int32Array(n)),
    before: join(a.before, b.before, (n) => new Int8Array(n)),
    after: join(a.after, b.after, (n) => new Int8Array(n)),
  };
}

/**
 * Cells between two cells in a straight line (Bresenham on cols/rows), both ends included. Used to fill
 * gaps in a fast drag. With cols = 1 (a stringing strand) this is every bead between the two, in order.
 */
export function cellsBetween(cols: number, from: number, to: number): number[] {
  let x0 = from % cols;
  let y0 = Math.floor(from / cols);
  const x1 = to % cols;
  const y1 = Math.floor(to / cols);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  const out: number[] = [];
  for (;;) {
    out.push(y0 * cols + x0);
    if (x0 === x1 && y0 === y1) return out;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}
