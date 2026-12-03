// Where each cell of a design sits, in mm (plan bead-designer-phase-2 §3.3). Pure. The editor canvas,
// the previews and later the tracker and print all use it; Phase 3 adds peyote and brick offsets
// behind the same interface.

export type BeadBox = { x: number; y: number; w: number; h: number };

export type StitchLayout = {
  /** Whole drawing, in mm. */
  width: number;
  height: number;
  /** Box of cell i, in mm. */
  box(i: number): BeadBox;
  /** Cell under the point (mm), or -1. */
  cellAt(x: number, y: number): number;
  /**
   * Cells whose box overlaps the rectangle [x0, x1) × [y0, y1) in mm, in index order. A box that only
   * touches an edge does not count. Lets the canvas find its visible cells without visiting all 30 000.
   */
  cellsIn(x0: number, y0: number, x1: number, y1: number): Int32Array;
};

/** Stringing: the gap between two drawn lines of beads, as a share of the bead height (D). */
export const STRINGING_LINE_GAP = 0.6;
/** Stringing: beads per drawn line when the caller does not say. */
export const DEFAULT_WRAP = 40;

/** Guards float noise at shared edges: a box only touching the rectangle's edge is left out. */
const EPS = 1e-7;

/** Indices k ≥ 0 of intervals [k·pitch, k·pitch + size) that overlap [a, b). */
function overlapRange(a: number, b: number, pitch: number, size: number, count: number): [number, number] {
  const first = Math.max(0, Math.floor((a + EPS - size) / pitch) + 1);
  const last = Math.min(count - 1, Math.ceil((b - EPS) / pitch) - 1);
  return [first, last];
}

export function stitchLayout(input: {
  stitch: "loom" | "stringing";
  cols: number;
  rows: number;
  /** mm across the row (loom: H, the length along the hole). */
  beadW: number;
  /** mm along the work (loom: D). */
  beadH: number;
  /** Stringing only: beads per drawn line (view setting), default 40. */
  wrap?: number;
}): StitchLayout {
  const { cols, rows, beadW, beadH } = input;

  if (input.stitch === "stringing") {
    // One strand, drawn left to right in lines of `wrap` beads, like text. Cell order follows the strand.
    const n = cols * rows;
    const wrap = Math.max(1, Math.min(Math.floor(input.wrap ?? DEFAULT_WRAP), n));
    const lines = Math.ceil(n / wrap);
    const pitch = beadH * (1 + STRINGING_LINE_GAP);
    return {
      width: wrap * beadW,
      height: lines > 0 ? (lines - 1) * pitch + beadH : 0,
      box: (i) => ({ x: (i % wrap) * beadW, y: Math.floor(i / wrap) * pitch, w: beadW, h: beadH }),
      cellAt(x, y) {
        if (!(x >= 0 && y >= 0)) return -1;
        const line = Math.floor(y / pitch);
        if (y - line * pitch >= beadH) return -1; // in the gap between lines
        const col = Math.floor(x / beadW);
        if (col >= wrap) return -1;
        const i = line * wrap + col;
        return i < n ? i : -1;
      },
      cellsIn(x0, y0, x1, y1) {
        const [c0, c1] = overlapRange(x0, x1, beadW, beadW, wrap);
        const [l0, l1] = overlapRange(y0, y1, pitch, beadH, lines);
        const out: number[] = [];
        for (let l = l0; l <= l1; l++)
          for (let c = c0; c <= c1; c++) {
            const i = l * wrap + c;
            if (i < n) out.push(i);
          }
        return Int32Array.from(out);
      },
    };
  }

  // Loom: holes across the bracelet. Cell width = H, cell height = D. Row 0 at the top.
  return {
    width: cols * beadW,
    height: rows * beadH,
    box: (i) => ({ x: (i % cols) * beadW, y: Math.floor(i / cols) * beadH, w: beadW, h: beadH }),
    cellAt(x, y) {
      if (!(x >= 0 && y >= 0)) return -1;
      const c = Math.floor(x / beadW);
      const r = Math.floor(y / beadH);
      return c >= cols || r >= rows ? -1 : r * cols + c;
    },
    cellsIn(x0, y0, x1, y1) {
      const [c0, c1] = overlapRange(x0, x1, beadW, beadW, cols);
      const [r0, r1] = overlapRange(y0, y1, beadH, beadH, rows);
      if (c1 < c0 || r1 < r0) return new Int32Array(0);
      const out = new Int32Array((c1 - c0 + 1) * (r1 - r0 + 1));
      let k = 0;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out[k++] = r * cols + c;
      return out;
    },
  };
}
