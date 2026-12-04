// Run-length drawing for beads too small to have a shape (plan bead-designer-phase-2b §3.15.5, B18/B19 faster
// redraw). Zoomed out, every bead is a flat block of one colour, so a row of same-coloured beads can be drawn as
// one rectangle instead of one image per bead. The rectangles cover exactly the same pixels, so the picture is
// identical. Pure (no DOM), so it is tested in workerd.

/** A bead whose short side is under this many device px is drawn as a flat block: a rounded shape that small is only blur. */
export const PLAIN_BLOCK_PX = 4;

export type BlockRuns = {
  /** Per painted value: flat `x, y, w, h` quads, one per run of same-value blocks joined along a row. */
  runs: Map<number, number[]>;
  /** Positions (into the input arrays) of the beads big enough for a sprite, in input order. */
  sprites: number[];
};

/** True when a `w` × `h` device-px bead is drawn as a flat block. */
export const isBlock = (w: number, h: number) => Math.min(w, h) < PLAIN_BLOCK_PX;

/**
 * Splits `count` cells, given in drawing order (row by row) with their device-px boxes and painted values, into
 * flat-block runs and sprite beads. A block joins the run of the cell just before it when both are blocks with the
 * same value on the same line (same `y` and `h`) and they touch edge to edge (the run's `x + w` is this `x`).
 * Anything else (a gap, an overlap, another row, a sprite in between) starts a new run, so runs never overlap.
 */
export function blockRuns(
  count: number,
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  w: ArrayLike<number>,
  h: ArrayLike<number>,
  value: ArrayLike<number>,
): BlockRuns {
  const runs = new Map<number, number[]>();
  const sprites: number[] = [];
  // The quad list holding the previous cell's run and the offset of that quad; null after a sprite.
  let open: number[] | null = null;
  let at = 0;
  let openValue = 0;
  for (let k = 0; k < count; k++) {
    const cw = w[k];
    const ch = h[k];
    if (!isBlock(cw, ch)) {
      sprites.push(k);
      open = null;
      continue;
    }
    const v = value[k];
    const cx = x[k];
    const cy = y[k];
    if (open && openValue === v && open[at + 1] === cy && open[at + 3] === ch && open[at] + open[at + 2] === cx) {
      open[at + 2] += cw;
      continue;
    }
    let list = runs.get(v);
    if (!list) {
      list = [];
      runs.set(v, list);
    }
    at = list.length;
    list.push(cx, cy, cw, ch);
    open = list;
    openValue = v;
  }
  return { runs, sprites };
}

/**
 * Below this many sprite beads in one draw, each bead is stamped on its own: the atlas only pays off when there are
 * thousands of small beads (a whole-grid change at fit, B18), and a short list (a settle slice, a zoomed-in view)
 * stays on the plain path.
 */
export const COLUMN_ATLAS_MIN = 2000;
/** A column run needs at least this many beads to be copied from the atlas. */
const COLUMN_RUN_MIN = 2;
/** Atlas columns per (value, width): peyote's even and odd columns sit half a bead apart, so they need one each. */
const LANES = 2;
/** The atlas never grows wider than this (device px); runs that would need more are stamped bead by bead. */
const ATLAS_MAX_WIDTH = 2048;

export type ColumnRuns = {
  /** Atlas size in device px (0 × 0 when no run goes through it). */
  width: number;
  height: number;
  /** Beads to stamp into the atlas: input position, then the atlas x and y of the bead's top-left corner. */
  stamps: number[];
  /** Runs to copy from the atlas: atlas x, atlas y, width, height, then the canvas x and y. */
  copies: number[];
  /** Input positions of the beads drawn on their own. */
  singles: number[];
};

type Lane = { ax: number; start: Int32Array; used: Uint8Array };

/**
 * Joins sprite beads down a column (same `x`, `w` and value, each starting where the one above ends) into runs, so
 * a run is drawn with one copy instead of one stamp per bead (plan beadbrush-parity-phase-3a §7, fix 1 for sprites).
 * Each run is copied from a column of an atlas that holds the same beads at the same heights: the atlas is
 * `height` tall, one row per canvas row from the topmost bead down, and has up to LANES columns per (value, `w`).
 * A bead already in a lane at the same atlas `y` and height is reused; a new one is stamped once. A run whose beads
 * clash with every lane (another bead height over the same rows) is drawn bead by bead, so every copied pixel is
 * the bead's own sprite pixel at the same place: the picture is identical. Pure (no DOM).
 *
 * `sprites` are input positions into the other arrays, in drawing order (row by row).
 */
export function columnRuns(
  sprites: ArrayLike<number>,
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  w: ArrayLike<number>,
  h: ArrayLike<number>,
  value: ArrayLike<number>,
): ColumnRuns {
  const n = sprites.length;
  const out: ColumnRuns = { width: 0, height: 0, stamps: [], copies: [], singles: [] };
  if (n === 0) return out;
  let top = Infinity;
  let bottom = -Infinity;
  for (let s = 0; s < n; s++) {
    const k = sprites[s];
    if (y[k] < top) top = y[k];
    if (y[k] + h[k] > bottom) bottom = y[k] + h[k];
  }
  const height = bottom - top;

  // Runs as linked lists of input positions: head, tail and length per run, `next` per bead.
  const next = new Int32Array(x.length).fill(-1);
  const heads: number[] = [];
  const tails: number[] = [];
  const lengths: number[] = [];
  const openAt = new Map<number, number>(); // column x → its last run
  for (let s = 0; s < n; s++) {
    const k = sprites[s];
    const r = openAt.get(x[k]);
    if (r !== undefined) {
      const t = tails[r];
      if (value[t] === value[k] && w[t] === w[k] && y[t] + h[t] === y[k]) {
        next[t] = k;
        tails[r] = k;
        lengths[r]++;
        continue;
      }
    }
    openAt.set(x[k], heads.length);
    heads.push(k);
    tails.push(k);
    lengths.push(1);
  }

  const lanes = new Map<number, Lane[]>();
  const fits = (lane: Lane, head: number) => {
    for (let k = head; k >= 0; k = next[k]) {
      const s = y[k] - top;
      if (lane.start[s] === h[k]) continue;
      for (let t = s; t < s + h[k]; t++) if (lane.used[t]) return false;
    }
    return true;
  };
  for (let r = 0; r < heads.length; r++) {
    const head = heads[r];
    if (lengths[r] < COLUMN_RUN_MIN) {
      out.singles.push(head);
      continue;
    }
    const bw = w[head];
    const key = (value[head] + 1) * 1e6 + bw;
    let list = lanes.get(key);
    if (!list) lanes.set(key, (list = []));
    let lane = list.find((l) => fits(l, head));
    if (!lane && list.length < LANES && out.width + bw <= ATLAS_MAX_WIDTH) {
      lane = { ax: out.width, start: new Int32Array(height), used: new Uint8Array(height) };
      list.push(lane);
      out.width += bw;
    }
    if (!lane) {
      for (let k = head; k >= 0; k = next[k]) out.singles.push(k);
      continue;
    }
    for (let k = head; k >= 0; k = next[k]) {
      const s = y[k] - top;
      if (lane.start[s] === h[k]) continue;
      lane.start[s] = h[k];
      lane.used.fill(1, s, s + h[k]);
      out.stamps.push(k, lane.ax, s);
    }
    const t = tails[r];
    out.copies.push(lane.ax, y[head] - top, bw, y[t] + h[t] - y[head], x[head], y[head]);
  }
  if (out.width > 0) out.height = height;
  return out;
}
