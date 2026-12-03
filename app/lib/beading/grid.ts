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

/** "0"/"1" per cell; null for no mask or an all-zero mask. */
export function encodeMask(mask: Uint8Array | null): string | null {
  if (!mask || !mask.some((v) => v !== 0)) return null;
  let out = "";
  for (let i = 0; i < mask.length; i++) out += mask[i] ? "1" : "0";
  return out;
}

/** Null for no mask, an all-zero mask, or a string that is not `cells` characters of "0"/"1". */
export function decodeMask(text: string | null, cells: number): Uint8Array | null {
  if (text == null || text.length !== cells) return null;
  const mask = new Uint8Array(cells);
  let any = false;
  for (let i = 0; i < cells; i++) {
    const c = text.charCodeAt(i);
    if (c === 49) {
      mask[i] = 1;
      any = true;
    } else if (c !== 48) return null;
  }
  return any ? mask : null;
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
