// Helpers shared by the stitch modules (plan beadbrush-parity-phase-3a §3.2). Pure.
import type { ChartRow, Corner, StartMethod } from "./index";

/** Guards float noise at shared edges: a box only touching the rectangle's edge is left out. */
export const EPS = 1e-7;

/** Indices k ≥ 0 of intervals [k·pitch, k·pitch + size) that overlap [a, b). Empty when last < first. */
export function overlapRange(a: number, b: number, pitch: number, size: number, count: number): [number, number] {
  const first = Math.max(0, Math.floor((a + EPS - size) / pitch) + 1);
  const last = Math.min(count - 1, Math.ceil((b - EPS) / pitch) - 1);
  return [first, last];
}

/** Number of whole numbers in [first, last]; 0 when the range is empty. */
export const rangeLength = ([first, last]: [number, number]) => Math.max(0, last - first + 1);

export const isTop = (corner: Corner) => corner === "top-left" || corner === "top-right";
/** Reading direction of the first line from this corner: left corners read →, right corners ←. */
export const firstDir = (corner: Corner): ChartRow["dir"] => (corner === "top-left" || corner === "bottom-left" ? "ltr" : "rtl");
export const flip = (dir: ChartRow["dir"]): ChartRow["dir"] => (dir === "ltr" ? "rtl" : "ltr");

/** RangeError unless `corner` is one of `allowed`. */
export function checkCorner(corner: Corner, allowed: readonly Corner[], stitch: string): void {
  if (!allowed.includes(corner)) throw new RangeError(`${corner} is not a start corner for this ${stitch} design`);
}

/** RangeError unless `method` is absent (the stitch's default start) or one of `allowed`. */
export function checkMethod(method: StartMethod | undefined, allowed: readonly StartMethod[], stitch: string): void {
  if (method !== undefined && !allowed.includes(method)) throw new RangeError(`${method} is not a start method for a ${stitch} design`);
}

/** Cells of grid row k in reading order; `step` 2 with `from` 0 or 1 picks every other column. */
export function rowCells(cols: number, k: number, dir: ChartRow["dir"], from = 0, step = 1): Int32Array {
  const n = from < cols ? Math.floor((cols - 1 - from) / step) + 1 : 0;
  const out = new Int32Array(n);
  for (let j = 0; j < n; j++) {
    const c = from + j * step;
    out[dir === "ltr" ? j : n - 1 - j] = k * cols + c;
  }
  return out;
}
