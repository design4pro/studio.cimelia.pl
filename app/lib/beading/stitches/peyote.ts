// Flat peyote, 1-drop, even and odd count (plan beadbrush-parity-phase-3a §3.2, §3.3). Pure.
// Holes across the work like loom (box H × D); odd columns are drawn half a bead lower.
import { minCols } from "./columns";
import type { ChartRow, Corner, StartMethod, StitchInput, StitchLayout, StitchLayoutInput, StitchRules } from "./index";
import { checkCorner, checkMethod, firstDir, flip, isTop, overlapRange, rangeLength, rowCells } from "./shared";

/** D1: even count starts bottom-left or top-right; odd count top-left or top-right. */
const EVEN_CORNERS: readonly Corner[] = ["bottom-left", "top-right"];
const ODD_CORNERS: readonly Corner[] = ["top-left", "top-right"];
/** D13: "Rows 1–2" together (default) or a starter strip. Both use the corners above. */
const METHODS: readonly StartMethod[] = ["rows-1-2", "starter-strip"];

export function peyoteLayout({ cols, rows, beadW, beadH }: StitchLayoutInput): StitchLayout {
  const half = beadH / 2;
  const width = cols * beadW;
  const height = rows * beadH + half;
  const offset = (c: number) => (c % 2 === 1 ? half : 0);
  return {
    stitch: "peyote",
    kind: "grid",
    cols,
    rows,
    width,
    height,
    lengthMm: height,
    widthMm: width,
    box(i) {
      const c = i % cols;
      return { x: c * beadW, y: Math.floor(i / cols) * beadH + offset(c), w: beadW, h: beadH };
    },
    cellAt(x, y) {
      if (!(x >= 0 && y >= 0)) return -1;
      const c = Math.floor(x / beadW);
      if (c >= cols) return -1;
      const yy = y - offset(c);
      if (yy < 0) return -1; // the notch above an odd column
      const k = Math.floor(yy / beadH);
      return k >= rows ? -1 : k * cols + c;
    },
    cellsIn(x0, y0, x1, y1) {
      const [c0, c1] = overlapRange(x0, x1, beadW, beadW, cols);
      if (c1 < c0) return new Int32Array(0);
      // Two row ranges: one for even columns, one for the odd (offset) columns.
      const even = overlapRange(y0, y1, beadH, beadH, rows);
      const odd = overlapRange(y0 - half, y1 - half, beadH, beadH, rows);
      const oddCols = Math.floor((c1 + 1) / 2) - Math.floor(c0 / 2);
      const evenCols = c1 - c0 + 1 - oddCols;
      const out = new Int32Array(evenCols * rangeLength(even) + oddCols * rangeLength(odd));
      if (out.length === 0) return out;
      const k0 = Math.min(rangeLength(even) ? even[0] : Infinity, rangeLength(odd) ? odd[0] : Infinity);
      const k1 = Math.max(rangeLength(even) ? even[1] : -1, rangeLength(odd) ? odd[1] : -1);
      let n = 0;
      for (let k = k0; k <= k1; k++) {
        const inEven = k >= even[0] && k <= even[1];
        const inOdd = k >= odd[0] && k <= odd[1];
        for (let c = c0; c <= c1; c++) if (c % 2 === 1 ? inOdd : inEven) out[n++] = k * cols + c;
      }
      return out;
    },
  };
}

export function peyoteRules(input: StitchInput): StitchRules {
  const { cols, rows } = input;
  const n = cols * rows;
  const corners = cols % 2 === 0 ? EVEN_CORNERS : ODD_CORNERS;
  const at = (c: number, k: number) => (c >= 0 && c < cols && k >= 0 && k < rows ? k * cols + c : -1);
  return {
    stitch: "peyote",
    kind: "grid",
    cols,
    rows,
    chartRowCount: 2 * rows,
    canAutoTurn: true,
    startCorners: corners,
    startMethods: METHODS,
    // D1, D2. Height level ℓ = 2k + (c odd ? 1 : 0), 0 the highest. Chart row p is level
    // top ? p − 1 : 2R − p and holds the columns of parity ℓ % 2 at k = ⌊ℓ/2⌋.
    // "Rows 1–2" (default): rows 1 and 2 are one line (every column at the start row, in the first direction);
    // from row 3 on, odd rows run against it.
    // D13 starter strip: row 1 is its own line in the first direction, row 2 its own line the other way, and every
    // row after turns again (odd rows in the first direction), so each row begins where the one before it ended.
    chart(corner, method) {
      checkCorner(corner, corners, "peyote");
      checkMethod(method, METHODS, "peyote");
      const top = isTop(corner);
      const d0 = firstDir(corner);
      const out: ChartRow[] = [];
      if (rows < 1) return out;
      const strip = method === "starter-strip";
      if (!strip) out.push({ rows: [1, 2], dir: d0, cells: rowCells(cols, top ? 0 : rows - 1, d0) });
      for (let p = strip ? 1 : 3; p <= 2 * rows; p++) {
        const level = top ? p - 1 : 2 * rows - p;
        const against = strip ? p % 2 === 0 : p % 2 === 1;
        const dir = against ? flip(d0) : d0;
        out.push({ rows: [p], dir, cells: rowCells(cols, Math.floor(level / 2), dir, level % 2, 2) });
      }
      return out;
    },
    forEachNeighbour(i, visit) {
      if (!(Number.isInteger(i) && i >= 0 && i < n)) return;
      const c = i % cols;
      const k = Math.floor(i / cols);
      // Even columns touch the side columns at their own row and the row above; odd columns at their own
      // row and the row below.
      const other = c % 2 === 0 ? k - 1 : k + 1;
      // Unrolled (no array per call): fill calls this once per visited cell (P4).
      let j = at(c, k - 1);
      if (j >= 0) visit(j);
      j = at(c, k + 1);
      if (j >= 0) visit(j);
      j = at(c - 1, k);
      if (j >= 0) visit(j);
      j = at(c + 1, k);
      if (j >= 0) visit(j);
      j = at(c - 1, other);
      if (j >= 0) visit(j);
      j = at(c + 1, other);
      if (j >= 0) visit(j);
    },
    // A column added or removed on the left would move every bead to the other parity.
    resizeAllowed: (edges) => edges.left % 2 === 0 && cols + edges.left + edges.right >= minCols(input),
    rowShiftAllowed: () => true,
  };
}

/**
 * Fill's neighbour table (plan 3a §7 "Performance", P4): `NEIGHBOUR_STRIDE` slots per cell, in the order
 * `forEachNeighbour` visits them, -1 for a slot with no bead. Built in one pass with no callbacks.
 */
export function peyoteNeighbourTable({ cols, rows }: StitchInput): Int32Array {
  const out = new Int32Array(cols * rows * 6);
  let s = 0;
  for (let k = 0; k < rows; k++) {
    for (let c = 0; c < cols; c++) {
      const i = k * cols + c;
      const other = c % 2 === 0 ? k - 1 : k + 1;
      const otherOk = other >= 0 && other < rows;
      out[s++] = k > 0 ? i - cols : -1;
      out[s++] = k < rows - 1 ? i + cols : -1;
      out[s++] = c > 0 ? i - 1 : -1;
      out[s++] = c < cols - 1 ? i + 1 : -1;
      out[s++] = c > 0 && otherOk ? other * cols + c - 1 : -1;
      out[s++] = c < cols - 1 && otherOk ? other * cols + c + 1 : -1;
    }
  }
  return out;
}
