// Flat peyote, 1-, 2- and 3-drop, even and odd count (plan beadbrush-parity-phase-3a §3.2, §3.3; spec #137, D10 and D11).
// Pure. Holes across the work like loom (box H × D). A Stitch group is `drop` neighbouring beads of a row (group
// g = ⌊column ÷ drop⌋); odd groups are drawn half a bead lower. Drop 1 is the 1-drop peyote of 3a: every column a group.
import { dropOf, minCols } from "./columns";
import type { ChartRow, Corner, RowDir, StartMethod, StitchInput, StitchLayout, StitchLayoutInput, StitchRules } from "./index";
import { checkCorner, checkMethod, firstDir, flip, isTop, overlapRange, rangeLength, rowCells } from "./shared";

/** D1, D10: an even number of Stitch groups in a row starts bottom-left or top-right; an odd number top-left or top-right. */
const EVEN_CORNERS: readonly Corner[] = ["bottom-left", "top-right"];
const ODD_CORNERS: readonly Corner[] = ["top-left", "top-right"];
/** D13: "Rows 1–2" together (default) or a starter strip. Both use the corners above. */
const METHODS: readonly StartMethod[] = ["rows-1-2", "starter-strip"];

/** Number of columns c in [0, x) that sit in an odd Stitch group. */
const oddColumnsBefore = (x: number, drop: number) => Math.floor(x / (2 * drop)) * drop + Math.max(0, (x % (2 * drop)) - drop);

/** Cells of grid row k in pick-up order whose Stitch group has parity `parity` (0 even, 1 odd), as `rowCells` does for 1-drop columns. */
function groupCells(cols: number, k: number, dir: RowDir, parity: number, drop: number): Int32Array {
  const picked: number[] = [];
  for (let c = 0; c < cols; c++) if (Math.floor(c / drop) % 2 === parity) picked.push(k * cols + c);
  if (dir === "rtl") picked.reverse();
  return Int32Array.from(picked);
}

export function peyoteLayout(input: StitchLayoutInput): StitchLayout {
  const { cols, rows, beadW, beadH } = input;
  const drop = dropOf("peyote", input.drop);
  const half = beadH / 2;
  const width = cols * beadW;
  const height = rows * beadH + half;
  const offset = (c: number) => (Math.floor(c / drop) % 2 === 1 ? half : 0);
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
      const oddCols = oddColumnsBefore(c1 + 1, drop) - oddColumnsBefore(c0, drop);
      const evenCols = c1 - c0 + 1 - oddCols;
      const out = new Int32Array(evenCols * rangeLength(even) + oddCols * rangeLength(odd));
      if (out.length === 0) return out;
      const k0 = Math.min(rangeLength(even) ? even[0] : Infinity, rangeLength(odd) ? odd[0] : Infinity);
      const k1 = Math.max(rangeLength(even) ? even[1] : -1, rangeLength(odd) ? odd[1] : -1);
      let n = 0;
      for (let k = k0; k <= k1; k++) {
        const inEven = k >= even[0] && k <= even[1];
        const inOdd = k >= odd[0] && k <= odd[1];
        for (let c = c0; c <= c1; c++) if (Math.floor(c / drop) % 2 === 1 ? inOdd : inEven) out[n++] = k * cols + c;
      }
      return out;
    },
  };
}

export function peyoteRules(input: StitchInput): StitchRules {
  const { cols, rows } = input;
  const drop = dropOf("peyote", input.drop);
  const n = cols * rows;
  const corners = (cols / drop) % 2 === 0 ? EVEN_CORNERS : ODD_CORNERS;
  const at = (c: number, k: number) => (c >= 0 && c < cols && k >= 0 && k < rows ? k * cols + c : -1);
  return {
    stitch: "peyote",
    kind: "grid",
    cols,
    rows,
    chartRowCount: 2 * rows,
    fringeStrands: 0,
    canAutoTurn: true,
    startCorners: corners,
    startMethods: METHODS,
    // D1, D2, D10. Height level ℓ = 2k + (Stitch group odd ? 1 : 0), 0 the highest. Chart row p is level
    // top ? p − 1 : 2R − p and holds the columns of group parity ℓ % 2 at k = ⌊ℓ/2⌋.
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
        out.push({ rows: [p], dir, cells: groupCells(cols, Math.floor(level / 2), dir, level % 2, drop) });
      }
      return out;
    },
    forEachNeighbour(i, visit) {
      if (!(Number.isInteger(i) && i >= 0 && i < n)) return;
      const c = i % cols;
      const k = Math.floor(i / cols);
      const g = Math.floor(c / drop);
      // Beads of an even Stitch group touch the beads of the groups beside them at their own row and the row above;
      // beads of an odd group at their own row and the row below. Inside a group the side beads are level: own row only.
      const other = g % 2 === 0 ? k - 1 : k + 1;
      // Unrolled (no array per call): fill calls this once per visited cell (P4).
      let j = at(c, k - 1);
      if (j >= 0) visit(j);
      j = at(c, k + 1);
      if (j >= 0) visit(j);
      j = at(c - 1, k);
      if (j >= 0) visit(j);
      j = at(c + 1, k);
      if (j >= 0) visit(j);
      if (Math.floor((c - 1) / drop) !== g) {
        j = at(c - 1, other);
        if (j >= 0) visit(j);
      }
      if (Math.floor((c + 1) / drop) !== g) {
        j = at(c + 1, other);
        if (j >= 0) visit(j);
      }
    },
    // A column added or removed on the left moves every bead to the other parity unless it is a whole number of
    // pairs of Stitch groups; on the right any whole Stitch group keeps the count a multiple of the Drop count (D10, D11).
    resizeAllowed: (edges) =>
      edges.left % (2 * drop) === 0 && edges.right % drop === 0 && cols + edges.left + edges.right >= minCols(input),
    rowShiftAllowed: () => true,
  };
}

/**
 * Fill's neighbour table (plan 3a §7 "Performance", P4): `NEIGHBOUR_STRIDE` slots per cell, in the order
 * `forEachNeighbour` visits them, -1 for a slot with no bead. Built in one pass with no callbacks.
 */
export function peyoteNeighbourTable(input: StitchInput): Int32Array {
  const { cols, rows } = input;
  const drop = dropOf("peyote", input.drop);
  const out = new Int32Array(cols * rows * 6);
  let s = 0;
  for (let k = 0; k < rows; k++) {
    for (let c = 0; c < cols; c++) {
      const i = k * cols + c;
      const g = Math.floor(c / drop);
      const other = g % 2 === 0 ? k - 1 : k + 1;
      const otherOk = other >= 0 && other < rows;
      out[s++] = k > 0 ? i - cols : -1;
      out[s++] = k < rows - 1 ? i + cols : -1;
      out[s++] = c > 0 ? i - 1 : -1;
      out[s++] = c < cols - 1 ? i + 1 : -1;
      out[s++] = c > 0 && Math.floor((c - 1) / drop) !== g && otherOk ? other * cols + c - 1 : -1;
      out[s++] = c < cols - 1 && Math.floor((c + 1) / drop) !== g && otherOk ? other * cols + c + 1 : -1;
    }
  }
  return out;
}
