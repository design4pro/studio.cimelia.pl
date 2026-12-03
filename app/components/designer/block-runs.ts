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
