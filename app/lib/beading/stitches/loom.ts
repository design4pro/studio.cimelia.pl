// Loom (plan beadbrush-parity-phase-3a §3.2, §3.3; moved from layout.ts, unchanged). Pure.
// Holes across the bracelet: cell width = H, cell height = D. Row 0 at the top.
import type { Edges } from "../grid";
import type { ChartRow, Corner, StitchInput, StitchLayout, StitchLayoutInput, StitchRules } from "./index";
import { checkCorner, checkMethod, firstDir, isTop, overlapRange, rowCells } from "./shared";

const CORNERS: readonly Corner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

export function loomLayout({ cols, rows, beadW, beadH }: StitchLayoutInput): StitchLayout {
  const width = cols * beadW;
  const height = rows * beadH;
  return {
    stitch: "loom",
    kind: "grid",
    cols,
    rows,
    width,
    height,
    lengthMm: height,
    widthMm: width,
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

export function loomRules({ cols, rows }: StitchInput): StitchRules {
  const n = cols * rows;
  return {
    stitch: "loom",
    kind: "grid",
    cols,
    rows,
    chartRowCount: rows,
    fringeStrands: 0,
    canAutoTurn: false,
    startCorners: CORNERS,
    startMethods: [],
    // D4: every row is picked up from the same side.
    chart(corner, method) {
      checkCorner(corner, CORNERS, "loom");
      checkMethod(method, [], "loom");
      const top = isTop(corner);
      const dir = firstDir(corner);
      const out: ChartRow[] = [];
      for (let p = 1; p <= rows; p++) out.push({ rows: [p], dir, cells: rowCells(cols, top ? p - 1 : rows - p, dir) });
      return out;
    },
    forEachNeighbour(i, visit) {
      if (!(Number.isInteger(i) && i >= 0 && i < n)) return;
      const c = i % cols;
      if (c > 0) visit(i - 1);
      if (c < cols - 1) visit(i + 1);
      if (i >= cols) visit(i - cols);
      if (i + cols < n) visit(i + cols);
    },
    resizeAllowed: (_edges: Edges) => true,
    rowShiftAllowed: () => true,
  };
}
