// Grid encoding for bead designs (plan bead-designer-phase-2 §3.2). Pure: the editor, the service
// and the schemas all use it.
//
// A grid is stored and sent as a plain string, one character per cell, row by row, top row first:
// `.` = empty, `0`–`9`, `A`–`Z`, `a`–`z` = palette index 0–61.

export const EMPTY = -1;
export const MAX_COLS = 150;
export const MAX_ROWS = 1000;
export const MAX_CELLS = 30_000;
export const MAX_COLORS = 62;

/** -1 empty, 0..61 palette index. */
export type Grid = { cols: number; rows: number; cells: Int8Array };

export const GRID_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const EMPTY_CHAR = 46; // "."

/** Char code → palette index, -1 for ".", -2 for anything outside the alphabet. */
const DECODE = (() => {
  const table = new Int8Array(128).fill(-2);
  table[EMPTY_CHAR] = EMPTY;
  for (let i = 0; i < GRID_ALPHABET.length; i++) table[GRID_ALPHABET.charCodeAt(i)] = i;
  return table;
})();
const ENCODE = Uint8Array.from(GRID_ALPHABET, (c) => c.charCodeAt(0));

/** True when the size is within the limits (whole numbers, 1–150 columns, 1–1000 rows, ≤ 30 000 cells). */
export function isValidSize(cols: number, rows: number): boolean {
  return (
    Number.isInteger(cols) &&
    Number.isInteger(rows) &&
    cols >= 1 &&
    cols <= MAX_COLS &&
    rows >= 1 &&
    rows <= MAX_ROWS &&
    cols * rows <= MAX_CELLS
  );
}

/** All empty. Throws RangeError outside the limits. */
export function createGrid(cols: number, rows: number): Grid {
  if (!isValidSize(cols, rows)) throw new RangeError(`Grid size ${cols} × ${rows} is outside the limits`);
  return { cols, rows, cells: new Int8Array(cols * rows).fill(EMPTY) };
}

/** The stored text of a grid with every cell empty. */
export const emptyGridText = (cols: number, rows: number) => ".".repeat(cols * rows);

export function encodeGrid(grid: Grid): string {
  const { cells } = grid;
  const bytes = new Uint8Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i];
    bytes[i] = v < 0 ? EMPTY_CHAR : ENCODE[v];
  }
  return new TextDecoder().decode(bytes);
}

/** Null when the string has the wrong length, a character outside the alphabet, or an index >= paletteSize. */
export function decodeGrid(text: string, cols: number, rows: number, paletteSize: number): Grid | null {
  if (!isValidSize(cols, rows) || text.length !== cols * rows) return null;
  const cells = new Int8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const v = code < 128 ? DECODE[code] : -2;
    if (v === -2 || v >= paletteSize) return null;
    cells[i] = v;
  }
  return { cols, rows, cells };
}

// Mask (plan §3.15.1): 6 cells per character. Cell i is bit i % 6 (bit 0 lowest) of character floor(i / 6),
// in the base64url alphabet (RFC 4648 §5), no padding. Length = ceil(cells / 6). Bits after the last cell
// must be 0, so each mask has exactly one encoding.

export const MASK_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Char code → 6-bit value, -1 for anything outside the alphabet. */
const MASK_DECODE = (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < MASK_ALPHABET.length; i++) table[MASK_ALPHABET.charCodeAt(i)] = i;
  return table;
})();
const MASK_ENCODE = Uint8Array.from(MASK_ALPHABET, (c) => c.charCodeAt(0));

/** Characters a mask of `cells` cells takes. */
export function maskLength(cells: number): number {
  return Math.ceil(cells / 6);
}

/** 6 cells per character; null for no mask or a mask with nothing locked. Any non-zero byte counts as locked. */
export function encodeMask(mask: Uint8Array | null): string | null {
  if (!mask || !mask.some((v) => v !== 0)) return null;
  const bytes = new Uint8Array(maskLength(mask.length));
  for (let k = 0; k < bytes.length; k++) {
    let v = 0;
    const base = k * 6;
    const end = Math.min(6, mask.length - base);
    for (let b = 0; b < end; b++) if (mask[base + b]) v |= 1 << b;
    bytes[k] = MASK_ENCODE[v];
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Reads a mask string. Null when it is not well formed: `cells` not a whole number ≥ 0, the wrong length,
 * a character outside the alphabet, or a bit set after the last cell. An all-zero mask is well formed.
 */
function readMask(text: string, cells: number): { mask: Uint8Array; any: boolean } | null {
  if (!Number.isInteger(cells) || cells < 0 || text.length !== maskLength(cells)) return null;
  const mask = new Uint8Array(cells);
  let any = false;
  for (let k = 0; k < text.length; k++) {
    const code = text.charCodeAt(k);
    const v = code < 128 ? MASK_DECODE[code] : -1;
    if (v < 0) return null;
    if (v === 0) continue;
    const base = k * 6;
    const end = Math.min(6, cells - base);
    if (v >> end !== 0) return null; // a bit after the last cell
    any = true;
    for (let b = 0; b < end; b++) if (v & (1 << b)) mask[base + b] = 1;
  }
  return { mask, any };
}

/** Null for null, an all-zero mask, or a string that is not a well-formed mask of `cells` cells (see readMask). */
export function decodeMask(text: string | null, cells: number): Uint8Array | null {
  if (text == null) return null;
  const read = readMask(text, cells);
  return read && read.any ? read.mask : null;
}

/** True for any well-formed mask of `cells` cells, all-zero included. The save schema uses it. */
export function isMaskText(text: string, cells: number): boolean {
  return typeof text === "string" && readMask(text, cells) !== null;
}

/** After removing palette entry k: cells with k become empty, cells above k move down by one. Returns a new grid. */
export function removeColorIndex(grid: Grid, k: number): Grid {
  const cells = new Int8Array(grid.cells.length);
  for (let i = 0; i < cells.length; i++) {
    const v = grid.cells[i];
    cells[i] = v === k ? EMPTY : v > k ? v - 1 : v;
  }
  return { cols: grid.cols, rows: grid.rows, cells };
}

/** Beads per palette index (indices at or above paletteSize are not counted). */
export function countColors(grid: Grid, paletteSize: number): number[] {
  const counts = new Array<number>(paletteSize).fill(0);
  const { cells } = grid;
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i];
    if (v >= 0 && v < paletteSize) counts[v]++;
  }
  return counts;
}

/** Rows or columns to add (positive) or remove (negative) at each edge. */
export type Edges = { top: number; bottom: number; left: number; right: number };

/** New size after `edges`, or a RangeError when an edge is not a whole number or the size is outside the limits. */
function resizedSize(cols: number, rows: number, edges: Edges): { cols: number; rows: number } {
  const { top, bottom, left, right } = edges;
  if (![top, bottom, left, right].every(Number.isInteger)) throw new RangeError("Resize edges must be whole numbers");
  const next = { cols: cols + left + right, rows: rows + top + bottom };
  if (!isValidSize(next.cols, next.rows)) throw new RangeError(`Grid size ${next.cols} × ${next.rows} is outside the limits`);
  return next;
}

/** Copies the kept part of a cols × rows array into a new one of the resized size; new cells get `fill`. */
function moveCells<T extends Int8Array | Uint8Array>(
  from: T,
  cols: number,
  rows: number,
  edges: Edges,
  make: (n: number) => T,
  fill: number,
): { cols: number; rows: number; cells: T } {
  const next = resizedSize(cols, rows, edges);
  const out = make(next.cols * next.rows);
  if (fill !== 0) out.fill(fill);
  // Old cell (c, r) moves to (c + left, r + top). Copy the overlap row by row.
  const c0 = Math.max(0, -edges.left);
  const c1 = Math.min(cols, next.cols - edges.left); // exclusive
  const r0 = Math.max(0, -edges.top);
  const r1 = Math.min(rows, next.rows - edges.top);
  if (c1 > c0)
    for (let r = r0; r < r1; r++) {
      const src = r * cols;
      out.set(from.subarray(src + c0, src + c1), (r + edges.top) * next.cols + c0 + edges.left);
    }
  return { cols: next.cols, rows: next.rows, cells: out };
}

/** New cells are empty. Throws RangeError when the result is outside the limits. Returns a new grid. */
export function resizeGrid(grid: Grid, edges: Edges): Grid {
  return moveCells(grid.cells, grid.cols, grid.rows, edges, (n) => new Int8Array(n), EMPTY);
}

/**
 * The same move for the mask; new cells are unlocked. A null mask stays null; any other mask gives a mask of
 * the new size (all zero if every locked cell was cut off). Throws RangeError like resizeGrid, and when the
 * mask is not cols × rows long.
 */
export function resizeMask(mask: Uint8Array | null, cols: number, rows: number, edges: Edges): Uint8Array | null {
  if (mask == null) {
    resizedSize(cols, rows, edges);
    return null;
  }
  if (mask.length !== cols * rows) throw new RangeError(`Mask length ${mask.length} is not ${cols} × ${rows}`);
  return moveCells(mask, cols, rows, edges, (n) => new Uint8Array(n), 0).cells;
}
