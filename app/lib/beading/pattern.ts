// Painting (plan bead-designer-phase-2 §3.4, §3.15.2). Every tool is one call; the editor never changes
// cells any other way. Pure.
//
// Every op returns a patch with each cell once, leaves out cells already at the new value, never changes a
// locked cell (`options.mask`), and never mutates its input. Mirror (`options.symmetry`) applies to pencil,
// eraser, line, rect and ellipse only.
import { EMPTY, MAX_COLORS, type Grid } from "./grid";

export type Patch = { index: Int32Array; before: Int8Array; after: Int8Array };

export type ToolOp =
  | { tool: "pencil"; cells: number[]; color: number } // cells along the drag, in order
  | { tool: "eraser"; cells: number[] }
  | { tool: "fill"; at: number; color: number } // color may be EMPTY
  | { tool: "line" | "rect" | "ellipse"; from: number; to: number; color: number; filled?: boolean }
  | { tool: "gradient"; from: number; to: number; colors: [number, number] }
  // `until`: the row where the copy stops (exclusive), default the grid's last row; a brick design's body ends before its Fringe
  | { tool: "paste"; at: number; block: Grid; until?: number; transparent?: boolean } // at = the block's top-left cell; transparent: empty block cells are skipped
  | { tool: "repeat"; block: { top: number; bottom: number }; times: number; until?: number };

export type PaintOptions = {
  /** Locked cells (non-zero) are never changed. */
  mask?: Uint8Array | null;
  /**
   * Mirror, named by the direction the copy moves: `h` left ↔ right (column c ↔ cols − 1 − c), `v` top ↔
   * bottom (row r ↔ rows − 1 − r); both give 4 copies. On a strand (cols = 1) `h` adds nothing and `v` maps
   * bead i ↔ n − 1 − i. Pencil, eraser, line, rect and ellipse only.
   */
  symmetry?: { h: boolean; v: boolean };
  /**
   * Fill only: the cells whose bead touches bead i (`stitchRules(...).forEachNeighbour`, plan
   * beadbrush-parity-phase-3a §3.5). Unset: up, down, left and right in the grid.
   */
  neighbours?: (i: number, visit: (j: number) => void) => void;
  /**
   * Fill only, and used instead of `neighbours` when set: the same neighbours as a precomputed table
   * (`neighbourTable(...)` from the stitches module: `stride` slots per cell, -1 for none), so fill makes no
   * call per visited bead (plan 3a §7 "Performance", P4).
   */
  neighbourTable?: { table: Int32Array; stride: number };
};

export const EMPTY_PATCH: Patch = { index: new Int32Array(0), before: new Int8Array(0), after: new Int8Array(0) };

const isPaletteIndex = (c: number) => Number.isInteger(c) && c >= 0 && c < MAX_COLORS;
const isCell = (grid: Grid, i: number) => Number.isInteger(i) && i >= 0 && i < grid.cells.length;

/**
 * Collects a patch: each cell once (the first value given wins), locked cells and cells already at the value
 * left out. `bulk` tracks seen cells in a typed array (one-shot tools over many cells) instead of a Set.
 */
export function patchBuilder(grid: Grid, mask: Uint8Array | null, bulk: boolean) {
  const { cells } = grid;
  const seenArr = bulk ? new Uint8Array(cells.length) : null;
  const seenSet = bulk ? null : new Set<number>();
  const index: number[] = [];
  const before: number[] = [];
  const after: number[] = [];
  return {
    add(i: number, value: number) {
      if (seenArr) {
        if (seenArr[i]) return;
        seenArr[i] = 1;
      } else {
        if (seenSet!.has(i)) return;
        seenSet!.add(i);
      }
      if (cells[i] === value || (mask && mask[i])) return;
      index.push(i);
      before.push(cells[i]);
      after.push(value);
    },
    done(): Patch {
      if (index.length === 0) return EMPTY_PATCH;
      return { index: Int32Array.from(index), before: Int8Array.from(before), after: Int8Array.from(after) };
    },
  };
}

/** Cell i and its mirror copies (1, 2 or 4 cells; duplicates possible on a centre line). */
function mirrored(grid: Grid, i: number, symmetry: { h: boolean; v: boolean } | undefined): number[] {
  if (!symmetry || (!symmetry.h && !symmetry.v)) return [i];
  const { cols, rows } = grid;
  const c = i % cols;
  const r = Math.floor(i / cols);
  const mc = cols - 1 - c;
  const mr = rows - 1 - r;
  const out = [i];
  if (symmetry.h) out.push(r * cols + mc);
  if (symmetry.v) out.push(mr * cols + c);
  if (symmetry.h && symmetry.v) out.push(mr * cols + mc);
  return out;
}

/** The two cells as corners of a box: column and row ranges, both ends included. */
function corners(cols: number, from: number, to: number) {
  const ca = from % cols;
  const cb = to % cols;
  const ra = Math.floor(from / cols);
  const rb = Math.floor(to / cols);
  return { c0: Math.min(ca, cb), c1: Math.max(ca, cb), r0: Math.min(ra, rb), r1: Math.max(ra, rb) };
}

/** Rect cells: the border of the box, or every cell when `filled`. */
function rectCells(cols: number, from: number, to: number, filled: boolean): number[] {
  const { c0, c1, r0, r1 } = corners(cols, from, to);
  const out: number[] = [];
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) if (filled || r === r0 || r === r1 || c === c0 || c === c1) out.push(r * cols + c);
  return out;
}

/**
 * Ellipse cells inside the box. A cell is inside when its centre is inside the ellipse that touches the box's
 * outer edges: with W × H the box size in cells and ex = 2·(c − c0) + 1 − W, ey = 2·(r − r0) + 1 − H (twice
 * the centre's offset from the box centre), inside ⇔ ex²·H² + ey²·W² ≤ W²·H² (whole numbers, exact). The
 * outline is the inside cells with an up, down, left or right neighbour outside; `filled` keeps every inside
 * cell. A 1-wide or 1-tall box gives every cell in it.
 */
function ellipseCells(cols: number, from: number, to: number, filled: boolean): number[] {
  const { c0, c1, r0, r1 } = corners(cols, from, to);
  const W = c1 - c0 + 1;
  const H = r1 - r0 + 1;
  const WH = W * W * H * H;
  const inside = (c: number, r: number) => {
    if (c < c0 || c > c1 || r < r0 || r > r1) return false;
    const ex = 2 * (c - c0) + 1 - W;
    const ey = 2 * (r - r0) + 1 - H;
    return ex * ex * H * H + ey * ey * W * W <= WH;
  };
  const out: number[] = [];
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      if (!inside(c, r)) continue;
      if (filled || !inside(c - 1, r) || !inside(c + 1, r) || !inside(c, r - 1) || !inside(c, r + 1)) out.push(r * cols + c);
    }
  return out;
}

/** 4 × 4 Bayer matrix: a cell at (c, r) gets the second colour when share > (BAYER[r % 4][c % 4] + 0.5) / 16. */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** Pencil, eraser, line, rect and ellipse: one value over a list of cells, with mirror copies. */
function paintCells(grid: Grid, list: number[], value: number, options: PaintOptions, bulk: boolean): Patch {
  const patch = patchBuilder(grid, options.mask ?? null, bulk);
  for (const i of list) {
    if (!isCell(grid, i)) continue;
    for (const j of mirrored(grid, i, options.symmetry)) patch.add(j, value);
  }
  return patch.done();
}

/**
 * Flood fill from `at`: every cell joined to it through up, down, left or right steps (or through
 * `neighbourTable` or `neighbours` when given) with the same value (empty counts as a value). Locked cells are walls. Queue in an
 * Int32Array, no recursion.
 */
function fill(
  grid: Grid,
  at: number,
  color: number,
  mask: Uint8Array | null,
  neighbours: PaintOptions["neighbours"],
  neighbourTable?: PaintOptions["neighbourTable"],
): Patch {
  const { cols, cells } = grid;
  const n = cells.length;
  const from = cells[at];
  if (from === color || (mask && mask[at])) return EMPTY_PATCH;
  const queued = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  queue[tail++] = at;
  queued[at] = 1;
  const visit = (j: number) => {
    if (queued[j] || cells[j] !== from || (mask && mask[j])) return;
    queued[j] = 1;
    queue[tail++] = j;
  };
  if (neighbourTable) {
    // Same visits in the same order as `neighbours`, with no call per cell.
    const { table, stride } = neighbourTable;
    while (head < tail) {
      const base = queue[head++] * stride;
      for (let s = base, end = base + stride; s < end; s++) {
        const j = table[s];
        if (j < 0 || queued[j] || cells[j] !== from || (mask && mask[j])) continue;
        queued[j] = 1;
        queue[tail++] = j;
      }
    }
  } else if (neighbours) {
    while (head < tail) neighbours(queue[head++], visit);
  } else {
    while (head < tail) {
      const i = queue[head++];
      const c = i % cols;
      if (c > 0) visit(i - 1);
      if (c < cols - 1) visit(i + 1);
      if (i >= cols) visit(i - cols);
      if (i + cols < n) visit(i + cols);
    }
  }
  // Every queued cell holds `from` (≠ color) and is unlocked, so each is in the patch once.
  const index = queue.slice(0, tail);
  return { index, before: new Int8Array(tail).fill(from), after: new Int8Array(tail).fill(color) };
}

/**
 * Every row from the `from` row to the `to` row, full width. The share of colour B rises from 0 on the first
 * row to 1 on the last; a 4 × 4 Bayer pattern (on the grid's own row and column) picks which cells get it.
 * A single row is all colour A.
 */
function gradient(grid: Grid, from: number, to: number, a: number, b: number, mask: Uint8Array | null): Patch {
  const { cols } = grid;
  const ra = Math.floor(from / cols);
  const rb = Math.floor(to / cols);
  const steps = Math.abs(rb - ra);
  const dir = rb >= ra ? 1 : -1;
  const patch = patchBuilder(grid, mask, true);
  for (let k = 0; k <= steps; k++) {
    const r = ra + k * dir;
    const share = steps === 0 ? 0 : k / steps;
    const bayer = BAYER[r % 4];
    for (let c = 0; c < cols; c++) patch.add(r * cols + c, share > (bayer[c % 4] + 0.5) / 16 ? b : a);
  }
  return patch.done();
}

/** The block with its top-left corner at `at`; parts past the right or bottom edge are cut off. */
function paste(grid: Grid, at: number, block: Grid, mask: Uint8Array | null, until: number, transparent: boolean): Patch {
  const { cols } = grid;
  const ac = at % cols;
  const ar = Math.floor(at / cols);
  const w = Math.min(block.cols, cols - ac);
  const h = Math.min(block.rows, until - ar);
  const patch = patchBuilder(grid, mask, true);
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      const v = block.cells[r * block.cols + c];
      if ((v === EMPTY && !transparent) || isPaletteIndex(v)) patch.add((ar + r) * cols + ac + c, v);
    }
  return patch.done();
}

/** Rows top–bottom copied below themselves `times` times, read from the grid before the op; cut off at row `until` (the last row). */
function repeat(grid: Grid, top: number, bottom: number, times: number, mask: Uint8Array | null, until: number): Patch {
  const { cols, cells } = grid;
  const h = bottom - top + 1;
  const patch = patchBuilder(grid, mask, true);
  for (let k = 1; k <= times; k++) {
    const start = top + k * h;
    if (start >= until) break;
    for (let s = 0; s < h && start + s < until; s++) {
      const src = (top + s) * cols;
      const dst = (start + s) * cols;
      for (let c = 0; c < cols; c++) patch.add(dst + c, cells[src + c]);
    }
  }
  return patch.done();
}

/** The row a paste or repeat stops at (exclusive): `until` when it is a row of the grid, else the grid's rows. */
const stopRow = (grid: Grid, until: number | undefined) =>
  until !== undefined && Number.isInteger(until) && until >= 0 && until <= grid.rows ? until : grid.rows;

/** The cells this op changes, as a patch. Cells already at the target value are left out. Never mutates `grid`. */
export function applyTool(grid: Grid, op: ToolOp, options: PaintOptions = {}): Patch {
  const mask = options.mask ?? null;
  switch (op.tool) {
    case "pencil":
      if (!isPaletteIndex(op.color)) return EMPTY_PATCH;
      return paintCells(grid, op.cells, op.color, options, false);
    case "eraser":
      return paintCells(grid, op.cells, EMPTY, options, false);
    case "fill":
      if (!isCell(grid, op.at) || !(op.color === EMPTY || isPaletteIndex(op.color))) return EMPTY_PATCH;
      return fill(grid, op.at, op.color, mask, options.neighbours, options.neighbourTable);
    case "line":
    case "rect":
    case "ellipse": {
      if (!isPaletteIndex(op.color) || !isCell(grid, op.from) || !isCell(grid, op.to)) return EMPTY_PATCH;
      const filled = op.filled === true;
      const list =
        op.tool === "line"
          ? cellsBetween(grid.cols, op.from, op.to)
          : op.tool === "rect"
            ? rectCells(grid.cols, op.from, op.to, filled)
            : ellipseCells(grid.cols, op.from, op.to, filled);
      return paintCells(grid, list, op.color, options, true);
    }
    case "gradient": {
      const [a, b] = op.colors;
      if (!isPaletteIndex(a) || !isPaletteIndex(b) || !isCell(grid, op.from) || !isCell(grid, op.to)) return EMPTY_PATCH;
      return gradient(grid, op.from, op.to, a, b, mask);
    }
    case "paste":
      if (!isCell(grid, op.at) || !op.block || op.block.cells.length !== op.block.cols * op.block.rows) return EMPTY_PATCH;
      return paste(grid, op.at, op.block, mask, stopRow(grid, op.until), !!op.transparent);
    case "repeat": {
      const { top, bottom } = op.block;
      if (!Number.isInteger(top) || !Number.isInteger(bottom) || top < 0 || bottom < top || bottom >= grid.rows) return EMPTY_PATCH;
      if (!Number.isInteger(op.times) || op.times < 1) return EMPTY_PATCH;
      return repeat(grid, top, bottom, op.times, mask, stopRow(grid, op.until));
    }
  }
}

/** Palette index of the cell, or EMPTY (also for a cell outside the grid). */
export function eyedropper(grid: Grid, at: number): number {
  return isCell(grid, at) ? grid.cells[at] : EMPTY;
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
