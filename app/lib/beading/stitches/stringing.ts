// Stringing (plan beadbrush-parity-phase-3a §3.2, §3.3; moved from layout.ts, unchanged). Pure.
// One strand, drawn left to right in lines of `wrap` beads, like text. Cell order follows the strand.
import type { StitchInput, StitchLayout, StitchLayoutInput, StitchRules } from "./index";
import { checkCorner, checkMethod, overlapRange } from "./shared";

/** Stringing: the gap between two drawn lines of beads, as a share of the bead height (D). */
export const STRINGING_LINE_GAP = 0.6;
/** Stringing: beads per drawn line when the caller does not say. */
export const DEFAULT_WRAP = 40;

export function stringingLayout({ cols, rows, beadW, beadH, wrap: wrapIn }: StitchLayoutInput): StitchLayout {
  const n = cols * rows;
  const wrap = Math.max(1, Math.min(Math.floor(wrapIn ?? DEFAULT_WRAP), n));
  const lines = Math.ceil(n / wrap);
  const pitch = beadH * (1 + STRINGING_LINE_GAP);
  return {
    stitch: "stringing",
    kind: "strand",
    cols,
    rows,
    width: wrap * beadW,
    height: lines > 0 ? (lines - 1) * pitch + beadH : 0,
    lengthMm: n * beadW,
    widthMm: beadH,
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

export function stringingRules({ cols, rows }: StitchInput): StitchRules {
  const n = cols * rows;
  const corners = ["top-left"] as const;
  return {
    stitch: "stringing",
    kind: "strand",
    cols,
    rows,
    chartRowCount: 1,
    fringeStrands: 0,
    canAutoTurn: false,
    startCorners: corners,
    startMethods: [],
    chart(corner, method) {
      checkCorner(corner, corners, "stringing");
      checkMethod(method, [], "stringing");
      const cells = new Int32Array(Math.max(0, n));
      for (let i = 0; i < cells.length; i++) cells[i] = i;
      return [{ rows: [], dir: "ltr", cells }];
    },
    forEachNeighbour(i, visit) {
      if (!(Number.isInteger(i) && i >= 0 && i < n)) return;
      if (i > 0) visit(i - 1);
      if (i < n - 1) visit(i + 1);
    },
    // A strand has one column: only its ends can grow or shrink (moved from editor-state).
    resizeAllowed: (edges) => edges.left === 0 && edges.right === 0,
    rowShiftAllowed: () => true,
  };
}
