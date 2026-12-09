// Brick stitch, 1-, 2- and 3-drop, ladder or two-row start (plan beadbrush-parity-phase-3a §3.2, §3.3; spec #137, D10, D12). Pure.
// Holes run along the work, so a bead box is D wide and H tall; odd rows are drawn half a Stitch group (drop·D/2)
// right. A Stitch group is `drop` neighbouring beads of a row; a brick row is one bead tall at every Drop count, so
// the Drop count changes the offset and the neighbours, never the height. Corners stay all four (D3) at every Drop count.
import { minCols } from "./columns";
import type { ChartRow, Corner, StartMethod, StitchInput, StitchLayout, StitchLayoutInput, StitchRules } from "./index";
import { checkCorner, checkMethod, firstDir, flip, isTop, overlapRange, rangeLength, rowCells } from "./shared";

/** D3: any corner; [0] (bottom-left) is the default. */
const CORNERS: readonly Corner[] = ["bottom-left", "bottom-right", "top-left", "top-right"];
/** D13: the ladder (default) or a two-row start. Both use any corner. */
const METHODS: readonly StartMethod[] = ["ladder", "two-row"];

/**
 * Cells of grid rows `a` and `b` in turns, along `dir`: a Stitch group (`drop` beads) of a, then the group of b beside
 * it, so each run of `drop` beads is one Stitch group. With a Drop count of 1 that is a's bead, then b's bead.
 */
function zip(cols: number, a: number, b: number, dir: ChartRow["dir"], drop: number): Int32Array {
  const first = rowCells(cols, a, dir);
  const second = rowCells(cols, b, dir);
  const out = new Int32Array(2 * cols);
  for (let from = 0; from < cols; from += drop) {
    const n = Math.min(drop, cols - from);
    out.set(first.subarray(from, from + n), 2 * from);
    out.set(second.subarray(from, from + n), 2 * from + n);
  }
  return out;
}

/**
 * `beadW` is H (along the hole), `beadH` is D (diameter), as in DesignBeadGeometry; brick swaps them. A Stitch group is
 * `drop` beads of a row, and every other row is drawn half of it, drop·D/2, to the right (D12).
 */
export function brickLayout({ cols, rows, drop = 1, beadW, beadH }: StitchLayoutInput): StitchLayout {
  const w = beadH; // D across the work
  const h = beadW; // H along the work
  const half = (drop * w) / 2;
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

/**
 * Column shifts, from a bead of row `k`, of the beads in the rows above and below that it touches: [near, far], equal
 * when only one touches. Row 0 is drawn at the left, every other row drop·D/2 to the right (D12).
 */
function brickAcross(k: number, drop: number): [near: number, far: number] {
  const down = Math.floor(drop / 2);
  const up = Math.ceil(drop / 2);
  return k % 2 === 0 ? [-down, -up] : [down, up];
}

export function brickRules(input: StitchInput): StitchRules {
  const { cols, rows } = input;
  const drop = input.drop ?? 1;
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
      if (pair) out.push({ rows: [1, 2], dir: d0, cells: zip(cols, gridRow(1), gridRow(2), d0, drop) });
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
      // The rows above and below are drawn half a Stitch group (drop·D/2) aside, so a bead touches the beads at
      // columns c − ⌈drop÷2⌉ and c − ⌊drop÷2⌋ (even rows) or c + ⌊drop÷2⌋ and c + ⌈drop÷2⌉ (odd rows): two beads for
      // an odd Drop count (1 and 3), one for an even one (the offset is whole beads).
      const [near, far] = brickAcross(k, drop);
      // Unrolled (no array per call): fill calls this once per visited cell (P4).
      let j = at(c - 1, k);
      if (j >= 0) visit(j);
      j = at(c + 1, k);
      if (j >= 0) visit(j);
      j = at(c + near, k - 1);
      if (j >= 0) visit(j);
      j = at(c + near, k + 1);
      if (j >= 0) visit(j);
      if (far !== near) {
        j = at(c + far, k - 1);
        if (j >= 0) visit(j);
        j = at(c + far, k + 1);
        if (j >= 0) visit(j);
      }
    },
    // A row added or removed on top would move every bead to the other parity. A column added or removed on the left or
    // right keeps the stagger and the count a multiple of the Drop count when it is a whole number of Stitch groups.
    resizeAllowed: (edges) =>
      edges.top % 2 === 0 && edges.left % drop === 0 && edges.right % drop === 0 && cols + edges.left + edges.right >= minCols(input),
    // Moving whole rows by an odd number of rows would flip their stagger.
    rowShiftAllowed: (shift) => shift % 2 === 0,
  };
}

/**
 * Fill's neighbour table (plan 3a §7 "Performance", P4): `NEIGHBOUR_STRIDE` slots per cell, in the order
 * `forEachNeighbour` visits them, -1 for a slot with no bead. Built in one pass with no callbacks.
 */
export function brickNeighbourTable({ cols, rows, drop = 1 }: StitchInput): Int32Array {
  const out = new Int32Array(cols * rows * 6);
  let s = 0;
  for (let k = 0; k < rows; k++) {
    const [near, far] = brickAcross(k, drop);
    for (let c = 0; c < cols; c++) {
      const i = k * cols + c;
      const nearOk = c + near >= 0 && c + near < cols;
      const farOk = far !== near && c + far >= 0 && c + far < cols;
      out[s++] = c > 0 ? i - 1 : -1;
      out[s++] = c < cols - 1 ? i + 1 : -1;
      out[s++] = nearOk && k > 0 ? (k - 1) * cols + c + near : -1;
      out[s++] = nearOk && k < rows - 1 ? (k + 1) * cols + c + near : -1;
      out[s++] = farOk && k > 0 ? (k - 1) * cols + c + far : -1;
      out[s++] = farOk && k < rows - 1 ? (k + 1) * cols + c + far : -1;
    }
  }
  return out;
}
