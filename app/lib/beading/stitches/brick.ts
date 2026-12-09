// Brick stitch, 1-drop, ladder start (plan beadbrush-parity-phase-3a §3.2, §3.3). Pure.
// Holes run along the work, so a bead box is D wide and H tall; odd rows are drawn half a bead right.
import { minCols } from "./columns";
import type { ChartRow, Corner, StartMethod, StitchInput, StitchLayout, StitchLayoutInput, StitchRules } from "./index";
import { checkCorner, checkMethod, firstDir, flip, isTop, overlapRange, rangeLength, rowCells } from "./shared";

/** D3: any corner; [0] (bottom-left) is the default. */
const CORNERS: readonly Corner[] = ["bottom-left", "bottom-right", "top-left", "top-right"];
/** D13: the ladder (default) or a two-row start. Both use any corner. */
const METHODS: readonly StartMethod[] = ["ladder", "two-row"];

/** Cells of grid rows `a` and `b` in pairs, column by column in `dir`: a's bead, then b's bead beside it. */
function zip(cols: number, a: number, b: number, dir: ChartRow["dir"]): Int32Array {
  const first = rowCells(cols, a, dir);
  const second = rowCells(cols, b, dir);
  const out = new Int32Array(2 * cols);
  for (let j = 0; j < cols; j++) {
    out[2 * j] = first[j];
    out[2 * j + 1] = second[j];
  }
  return out;
}

/** `beadW` is H (along the hole), `beadH` is D (diameter), as in DesignBeadGeometry; brick swaps them. */
export function brickLayout({ cols, rows, beadW, beadH }: StitchLayoutInput): StitchLayout {
  const w = beadH; // D across the work
  const h = beadW; // H along the work
  const half = w / 2;
  const width = cols * w + (rows >= 2 ? half : 0);
  const height = rows * h;
  const offset = (k: number) => (k % 2 === 1 ? half : 0);
  return {
    stitch: "brick",
    kind: "grid",
    cols,
    rows,
    width,
    height,
    lengthMm: height,
    widthMm: width,
    box(i) {
      const k = Math.floor(i / cols);
      return { x: (i % cols) * w + offset(k), y: k * h, w, h };
    },
    cellAt(x, y) {
      if (!(x >= 0 && y >= 0)) return -1;
      const k = Math.floor(y / h);
      if (k >= rows) return -1;
      const xx = x - offset(k);
      if (xx < 0) return -1; // the notch beside an offset row
      const c = Math.floor(xx / w);
      return c >= cols ? -1 : k * cols + c;
    },
    cellsIn(x0, y0, x1, y1) {
      const [r0, r1] = overlapRange(y0, y1, h, h, rows);
      if (r1 < r0) return new Int32Array(0);
      // Two column ranges: one for even rows, one for the odd (offset) rows.
      const even = overlapRange(x0, x1, w, w, cols);
      const odd = overlapRange(x0 - half, x1 - half, w, w, cols);
      const oddRows = Math.floor((r1 + 1) / 2) - Math.floor(r0 / 2);
      const evenRows = r1 - r0 + 1 - oddRows;
      const out = new Int32Array(evenRows * rangeLength(even) + oddRows * rangeLength(odd));
      let n = 0;
      for (let k = r0; k <= r1; k++) {
        const [c0, c1] = k % 2 === 1 ? odd : even;
        for (let c = c0; c <= c1; c++) out[n++] = k * cols + c;
      }
      return out;
    },
  };
}

export function brickRules(input: StitchInput): StitchRules {
  const { cols, rows } = input;
  const n = cols * rows;
  const at = (c: number, k: number) => (c >= 0 && c < cols && k >= 0 && k < rows ? k * cols + c : -1);
  return {
    stitch: "brick",
    kind: "grid",
    cols,
    rows,
    chartRowCount: rows,
    canAutoTurn: true,
    startCorners: CORNERS,
    startMethods: METHODS,
    // D3: the ladder (line 1) runs in the first direction, then lines alternate.
    // D13 two-row start: rows 1 and 2 are one line, column by column in the first direction (row 1's bead, then the
    // row 2 bead beside it); from row 3 on, odd rows run against the first direction, as in peyote's "Rows 1–2".
    // A brick of one row has no row 2, so its first line is row 1 alone.
    chart(corner, method) {
      checkCorner(corner, CORNERS, "brick");
      checkMethod(method, METHODS, "brick");
      const top = isTop(corner);
      const d0 = firstDir(corner);
      const gridRow = (p: number) => (top ? p - 1 : rows - p);
      const out: ChartRow[] = [];
      const pair = method === "two-row" && rows >= 2;
      if (pair) out.push({ rows: [1, 2], dir: d0, cells: zip(cols, gridRow(1), gridRow(2), d0) });
      for (let p = pair ? 3 : 1; p <= rows; p++) {
        const against = pair ? p % 2 === 1 : p % 2 === 0;
        const dir = against ? flip(d0) : d0;
        out.push({ rows: [p], dir, cells: rowCells(cols, gridRow(p), dir) });
      }
      return out;
    },
    forEachNeighbour(i, visit) {
      if (!(Number.isInteger(i) && i >= 0 && i < n)) return;
      const c = i % cols;
      const k = Math.floor(i / cols);
      // Even rows touch the rows above and below at columns c − 1 and c; odd rows at c and c + 1.
      const other = k % 2 === 0 ? c - 1 : c + 1;
      // Unrolled (no array per call): fill calls this once per visited cell (P4).
      let j = at(c - 1, k);
      if (j >= 0) visit(j);
      j = at(c + 1, k);
      if (j >= 0) visit(j);
      j = at(c, k - 1);
      if (j >= 0) visit(j);
      j = at(c, k + 1);
      if (j >= 0) visit(j);
      j = at(other, k - 1);
      if (j >= 0) visit(j);
      j = at(other, k + 1);
      if (j >= 0) visit(j);
    },
    // A row added or removed on top would move every bead to the other parity.
    resizeAllowed: (edges) => edges.top % 2 === 0 && cols + edges.left + edges.right >= minCols(input),
    // Moving whole rows by an odd number of rows would flip their stagger.
    rowShiftAllowed: (shift) => shift % 2 === 0,
  };
}

/**
 * Fill's neighbour table (plan 3a §7 "Performance", P4): `NEIGHBOUR_STRIDE` slots per cell, in the order
 * `forEachNeighbour` visits them, -1 for a slot with no bead. Built in one pass with no callbacks.
 */
export function brickNeighbourTable({ cols, rows }: StitchInput): Int32Array {
  const out = new Int32Array(cols * rows * 6);
  let s = 0;
  for (let k = 0; k < rows; k++) {
    for (let c = 0; c < cols; c++) {
      const i = k * cols + c;
      const other = k % 2 === 0 ? c - 1 : c + 1;
      const otherOk = other >= 0 && other < cols;
      out[s++] = c > 0 ? i - 1 : -1;
      out[s++] = c < cols - 1 ? i + 1 : -1;
      out[s++] = k > 0 ? i - cols : -1;
      out[s++] = k < rows - 1 ? i + cols : -1;
      out[s++] = otherOk && k > 0 ? (k - 1) * cols + other : -1;
      out[s++] = otherOk && k < rows - 1 ? (k + 1) * cols + other : -1;
    }
  }
  return out;
}
