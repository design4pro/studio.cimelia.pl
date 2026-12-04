/**
 * Painting (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.4; §6 "test/beading-pattern.test.ts").
 * 2a: pencil, eraser, applyPatch, cellsBetween. Pure module.
 * Rev 4 (2b, step 2b.2): fill, line, rect, ellipse, gradient, paste, repeat, mirror, eyedropper (§3.15.2).
 */
import { describe, expect, it } from "vitest";
import { createGrid, EMPTY, type Grid } from "~/lib/beading/grid";
import { applyPatch, applyTool, cellsBetween, eyedropper, type Patch, type PaintOptions, type ToolOp } from "~/lib/beading/pattern";
import { stitchRules } from "~/lib/beading/stitches";

function gridOf(cols: number, rows: number, cells: number[]): Grid {
  const g = createGrid(cols, rows);
  cells.forEach((v, i) => (g.cells[i] = v));
  return g;
}

const rc = (cols: number, i: number) => [Math.floor(i / cols), i % cols] as const;

describe("pencil and eraser", () => {
  it("pencil patch lists each changed cell with its before and after value", () => {
    const g = gridOf(3, 1, [-1, 1, 2]);
    const p = applyTool(g, { tool: "pencil", cells: [0, 2], color: 1 });
    expect([...p.index]).toEqual([0, 2]);
    expect([...p.before]).toEqual([-1, 2]);
    expect([...p.after]).toEqual([1, 1]);
  });

  it("pencil over cells already the target colour gives an empty patch", () => {
    const g = gridOf(3, 1, [1, 1, 1]);
    const p = applyTool(g, { tool: "pencil", cells: [0, 1, 2], color: 1 });
    expect(p.index.length).toBe(0);
    expect(p.before.length).toBe(0);
    expect(p.after.length).toBe(0);
  });

  it("a cell passed twice in one drag appears once in the patch", () => {
    const g = createGrid(3, 1);
    const p = applyTool(g, { tool: "pencil", cells: [0, 1, 0, 1], color: 0 });
    expect([...p.index].sort()).toEqual([0, 1]);
  });

  it("eraser empties painted cells and leaves empty ones out of the patch", () => {
    const g = gridOf(4, 1, [0, -1, 2, 3]);
    const p = applyTool(g, { tool: "eraser", cells: [0, 1, 2] });
    expect([...p.index]).toEqual([0, 2]);
    expect([...p.before]).toEqual([0, 2]);
    expect([...p.after]).toEqual([EMPTY, EMPTY]);
  });

  it("applyTool never mutates its input grid", () => {
    const g = gridOf(3, 2, [0, 1, -1, 2, -1, 0]);
    const before = g.cells.slice();
    applyTool(g, { tool: "pencil", cells: [0, 1, 2, 3, 4, 5], color: 2 });
    applyTool(g, { tool: "eraser", cells: [0, 1, 2, 3, 4, 5] });
    expect(g.cells).toEqual(before);
  });
});

describe("applyPatch", () => {
  it("forward then back restores the grid exactly, and returns new grids", () => {
    const g = gridOf(3, 2, [0, 1, -1, 2, -1, 0]);
    const original = g.cells.slice();
    const p = applyTool(g, { tool: "pencil", cells: [0, 1, 2, 4], color: 2 });
    const fwd = applyPatch(g, p, "forward");
    expect([...fwd.cells]).toEqual([2, 2, 2, 2, 2, 0]);
    expect(fwd).not.toBe(g);
    expect(g.cells).toEqual(original); // input untouched
    const back = applyPatch(fwd, p, "back");
    expect(back.cells).toEqual(original);
    expect(back.cols).toBe(3);
    expect(back.rows).toBe(2);
  });

  it("an eraser patch forward then back restores the colours", () => {
    const g = gridOf(2, 2, [3, 4, 5, -1]);
    const p = applyTool(g, { tool: "eraser", cells: [0, 1, 2, 3] });
    const back = applyPatch(applyPatch(g, p, "forward"), p, "back");
    expect([...back.cells]).toEqual([3, 4, 5, -1]);
  });
});

describe("cellsBetween (Bresenham on cols/rows)", () => {
  /** Checks the invariants of a straight 8-connected line from `from` to `to`. */
  function expectLine(cols: number, from: number, to: number) {
    const line = cellsBetween(cols, from, to);
    const [r0, c0] = rc(cols, from);
    const [r1, c1] = rc(cols, to);
    expect(line[0]).toBe(from);
    expect(line[line.length - 1]).toBe(to);
    expect(line.length).toBe(Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0)) + 1);
    for (let k = 1; k < line.length; k++) {
      const [ra, ca] = rc(cols, line[k - 1]);
      const [rb, cb] = rc(cols, line[k]);
      expect(Math.abs(rb - ra) <= 1 && Math.abs(cb - ca) <= 1 && line[k] !== line[k - 1], `step ${k}`).toBe(true);
    }
    return line;
  }

  it("horizontal: both ends included, in order", () => {
    expect(cellsBetween(5, 0, 3)).toEqual([0, 1, 2, 3]);
    expect(cellsBetween(5, 8, 5)).toEqual([8, 7, 6, 5]);
  });

  it("vertical", () => {
    expect(cellsBetween(5, 2, 17)).toEqual([2, 7, 12, 17]);
  });

  it("diagonal", () => {
    expect(cellsBetween(5, 0, 12)).toEqual([0, 6, 12]);
    expect(cellsBetween(5, 4, 12)).toEqual([4, 8, 12]);
  });

  it("steep line: one cell per row, 8-connected", () => {
    const line = expectLine(5, 0, 21); // (0,0) -> (4,1)
    expect(line.map((i) => rc(5, i)[0])).toEqual([0, 1, 2, 3, 4]);
  });

  it("shallow and reversed lines keep both ends and stay 8-connected", () => {
    expectLine(10, 0, 27); // (0,0) -> (2,7)
    expectLine(10, 27, 0);
    expectLine(150, 0, 150 * 199 + 149);
  });

  it("near miss: a line never wraps from the end of a row to the start of the next", () => {
    // (0,4) -> (1,0) on 5 columns: indexes 4 and 5 are neighbours in memory but not on the grid.
    const line = expectLine(5, 4, 5);
    expect(line.length).toBe(5);
  });

  it("same cell gives that cell once", () => {
    expect(cellsBetween(5, 7, 7)).toEqual([7]);
  });
});

// ---------------------------------------------------------------------------------------------------------
// 2b (§3.15.2)
// ---------------------------------------------------------------------------------------------------------

/**
 * Grid from a picture, one string per row: "." empty, "0"-"9" palette index. Reads like the expected shape.
 */
function pic(rows: string[]): Grid {
  const g = createGrid(rows[0].length, rows.length);
  rows.forEach((row, r) => [...row].forEach((ch, c) => (g.cells[r * row.length + c] = ch === "." ? EMPTY : Number(ch))));
  return g;
}

/** A grid back as a picture, the same format as `pic`. */
function show(g: Grid): string[] {
  const out: string[] = [];
  for (let r = 0; r < g.rows; r++) {
    let line = "";
    for (let c = 0; c < g.cols; c++) {
      const v = g.cells[r * g.cols + c];
      line += v < 0 ? "." : String(v);
    }
    out.push(line);
  }
  return out;
}

/** Mask from a picture: "#" locked, anything else free. */
function maskPic(rows: string[]): Uint8Array {
  return Uint8Array.from(rows.join(""), (ch) => (ch === "#" ? 1 : 0));
}

const at = (cols: number, r: number, c: number) => r * cols + c;
const sorted = (p: Patch) => [...p.index].sort((a, b) => a - b);
const paint = (g: Grid, op: ToolOp, o?: PaintOptions) => show(applyPatch(g, applyTool(g, op, o), "forward"));

/** Invariants every op must keep (§3.15.2 "Every op"). */
function expectWellFormed(g: Grid, p: Patch, mask?: Uint8Array | null) {
  const idx = [...p.index];
  expect(new Set(idx).size, "each cell at most once").toBe(idx.length);
  expect(p.before.length).toBe(idx.length);
  expect(p.after.length).toBe(idx.length);
  idx.forEach((i, k) => {
    expect(i >= 0 && i < g.cells.length, `index ${i} in range`).toBe(true);
    expect(p.before[k], `before of ${i} is the grid's value`).toBe(g.cells[i]);
    expect(p.after[k], `cell ${i} already at its value is left out`).not.toBe(p.before[k]);
    if (mask) expect(mask[i], `locked cell ${i} not in the patch`).toBe(0);
  });
}

describe("fill (4-neighbour flood fill)", () => {
  it("a closed ring is filled inside only", () => {
    const g = pic([
      ".......",
      ".00000.",
      ".0...0.",
      ".0...0.",
      ".0...0.",
      ".00000.",
      ".......",
    ]);
    const p = applyTool(g, { tool: "fill", at: at(7, 3, 3), color: 1 });
    expectWellFormed(g, p);
    expect(show(applyPatch(g, p, "forward"))).toEqual([
      ".......",
      ".00000.",
      ".01110.",
      ".01110.",
      ".01110.",
      ".00000.",
      ".......",
    ]);
  });

  it("near miss: diagonal neighbours are not joined", () => {
    const g = pic([
      ".0.",
      "0.0",
      ".0.",
    ]);
    const p = applyTool(g, { tool: "fill", at: 0, color: 1 });
    expect(sorted(p)).toEqual([0]);
  });

  it("a locked cell is a wall: not changed, and the fill does not pass a locked line", () => {
    const g = createGrid(5, 3);
    const mask = maskPic([
      "..#..",
      "..#..",
      "..#..",
    ]);
    const p = applyTool(g, { tool: "fill", at: 0, color: 1 }, { mask });
    expectWellFormed(g, p, mask);
    expect(show(applyPatch(g, p, "forward"))).toEqual([
      "11...",
      "11...",
      "11...",
    ]);
  });

  it("near miss: a locked line with a gap lets the fill through the gap", () => {
    const g = createGrid(5, 3);
    const mask = maskPic([
      "..#..",
      ".....",
      "..#..",
    ]);
    const p = applyTool(g, { tool: "fill", at: 0, color: 1 }, { mask });
    expectWellFormed(g, p, mask);
    expect(show(applyPatch(g, p, "forward"))).toEqual([
      "11.11",
      "11111",
      "11.11",
    ]);
  });

  it("filling with the same colour gives an empty patch", () => {
    const g = pic([
      "11.",
      "1.2",
    ]);
    const p = applyTool(g, { tool: "fill", at: 0, color: 1 });
    expect(p.index.length).toBe(0);
  });

  it("filling an empty cell fills the joined empty cells only (empty counts as a value)", () => {
    const g = pic([
      "..0",
      ".0.",
    ]);
    expect(paint(g, { tool: "fill", at: 0, color: 2 })).toEqual([
      "220",
      "20.",
    ]);
  });

  it("fill with EMPTY empties the joined cells of that colour", () => {
    const g = pic([
      "113",
      "312",
    ]);
    expect(paint(g, { tool: "fill", at: 0, color: EMPTY })).toEqual([
      "..3",
      "3.2",
    ]);
  });

  it("stringing (cols = 1): fills along the beads before and after, stops at another colour", () => {
    const g = gridOf(1, 7, [0, 0, 1, 0, 0, 0, 1]);
    const p = applyTool(g, { tool: "fill", at: 4, color: 2 });
    expect(sorted(p)).toEqual([3, 4, 5]);
  });

  it("a full empty 150 × 200 grid fills without throwing (no recursion)", () => {
    const g = createGrid(150, 200);
    const p = applyTool(g, { tool: "fill", at: at(150, 100, 75), color: 3 });
    expect(p.index.length).toBe(30_000);
    expect(p.after.every((v) => v === 3)).toBe(true);
  });
});

describe("line, rect, ellipse on 7 × 7 (exact cells)", () => {
  const blank = () => createGrid(7, 7);

  it("line: a horizontal, a vertical and a 45° line, both ends included", () => {
    expect(paint(blank(), { tool: "line", from: at(7, 1, 1), to: at(7, 1, 5), color: 1 })[1]).toBe(".11111.");
    expect(paint(blank(), { tool: "line", from: at(7, 6, 3), to: at(7, 0, 3), color: 1 })).toEqual(
      Array(7).fill("...1..."),
    );
    expect(paint(blank(), { tool: "line", from: 0, to: 48, color: 1 })).toEqual([
      "1......",
      ".1.....",
      "..1....",
      "...1...",
      "....1..",
      ".....1.",
      "......1",
    ]);
  });

  it("rect outline, the two cells as opposite corners (in either order)", () => {
    const expected = [
      ".......",
      ".11111.",
      ".1...1.",
      ".1...1.",
      ".11111.",
      ".......",
      ".......",
    ];
    expect(paint(blank(), { tool: "rect", from: at(7, 1, 1), to: at(7, 4, 5), color: 1 })).toEqual(expected);
    expect(paint(blank(), { tool: "rect", from: at(7, 4, 5), to: at(7, 1, 1), color: 1 })).toEqual(expected);
    // The other diagonal pair names the same rectangle.
    expect(paint(blank(), { tool: "rect", from: at(7, 1, 5), to: at(7, 4, 1), color: 1 })).toEqual(expected);
  });

  it("rect filled", () => {
    expect(paint(blank(), { tool: "rect", from: at(7, 1, 1), to: at(7, 4, 5), color: 2, filled: true })).toEqual([
      ".......",
      ".22222.",
      ".22222.",
      ".22222.",
      ".22222.",
      ".......",
      ".......",
    ]);
  });

  it("near miss: filled: false is the outline", () => {
    expect(paint(blank(), { tool: "rect", from: at(7, 1, 1), to: at(7, 4, 5), color: 1, filled: false })[2]).toBe(
      ".1...1.",
    );
  });

  it("ellipse outline from corner to corner (a 7-cell circle)", () => {
    expect(paint(blank(), { tool: "ellipse", from: 0, to: 48, color: 1 })).toEqual([
      "..111..",
      ".1...1.",
      "1.....1",
      "1.....1",
      "1.....1",
      ".1...1.",
      "..111..",
    ]);
  });

  it("ellipse filled", () => {
    expect(paint(blank(), { tool: "ellipse", from: 48, to: 0, color: 1, filled: true })).toEqual([
      "..111..",
      ".11111.",
      "1111111",
      "1111111",
      "1111111",
      ".11111.",
      "..111..",
    ]);
  });

  it("a 1 × 1 shape is one cell (line, rect, ellipse, outline and filled)", () => {
    for (const tool of ["line", "rect", "ellipse"] as const) {
      for (const filled of [false, true]) {
        const p = applyTool(blank(), { tool, from: 24, to: 24, color: 1, filled });
        expect(sorted(p), `${tool} filled=${filled}`).toEqual([24]);
      }
    }
  });

  it("stringing (cols = 1): line, rect and ellipse paint the beads between the two ends", () => {
    const g = createGrid(1, 10);
    for (const tool of ["line", "rect", "ellipse"] as const) {
      expect(sorted(applyTool(g, { tool, from: 2, to: 6, color: 1 })), tool).toEqual([2, 3, 4, 5, 6]);
      expect(sorted(applyTool(g, { tool, from: 6, to: 2, color: 1, filled: true })), `${tool} reversed`).toEqual([
        2, 3, 4, 5, 6,
      ]);
    }
  });

  it("cells already at the colour are left out of a shape's patch", () => {
    const g = blank();
    g.cells[at(7, 1, 3)] = 1;
    const p = applyTool(g, { tool: "line", from: at(7, 1, 1), to: at(7, 1, 5), color: 1 });
    expect(sorted(p)).toEqual([8, 9, 11, 12]);
  });
});

describe("gradient (4 × 4 Bayer dither, no seed)", () => {
  // 8 columns × 10 rows; rows 0 and 9 hold colour 5, so a change outside the range shows.
  function base() {
    const g = createGrid(8, 10);
    for (let c = 0; c < 8; c++) {
      g.cells[c] = 5;
      g.cells[9 * 8 + c] = 5;
    }
    return g;
  }
  const op: ToolOp = { tool: "gradient", from: at(8, 1, 3), to: at(8, 8, 6), colors: [0, 1] };

  it("the same input twice gives the same patch", () => {
    const a = applyTool(base(), op);
    const b = applyTool(base(), op);
    expect([...a.index]).toEqual([...b.index]);
    expect([...a.after]).toEqual([...b.after]);
  });

  it("covers every row from the from row to the to row, full width; only the two colours appear", () => {
    const g = base();
    const p = applyTool(g, op);
    expectWellFormed(g, p);
    const rows = new Set([...p.index].map((i) => Math.floor(i / 8)));
    expect([...rows].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(p.index.length).toBe(64); // all 8 rows × 8 columns were empty
    expect(new Set(p.after)).toEqual(new Set([0, 1]));
  });

  it("the first row is all colour A, the last all colour B, and B grows from top to bottom", () => {
    const out = paint(base(), op);
    expect(out[1]).toBe("00000000");
    expect(out[8]).toBe("11111111");
    // Per-row counts are not monotone with a 4 × 4 Bayer matrix (each row uses another matrix row),
    // so compare halves: rows 1-4 (share 0-3/7) hold fewer B beads than rows 5-8 (share 4/7-1).
    const countB = (rows: string[]) => rows.join("").split("").filter((ch) => ch === "1").length;
    expect(countB(out.slice(1, 5))).toBeLessThan(countB(out.slice(5, 9)));
    const mixed = out.slice(1, 9).some((row) => row.includes("0") && row.includes("1"));
    expect(mixed, "some row mixes both colours").toBe(true);
  });

  it("near miss: rows outside the range do not change", () => {
    const out = paint(base(), op);
    expect(out[0]).toBe("55555555");
    expect(out[9]).toBe("55555555");
  });
});

describe("paste", () => {
  it("at the bottom-right the block is cut off at both edges; it never wraps to the next row", () => {
    const g = pic([
      "00000",
      "00000",
      "00000",
      "00000",
      "00000",
    ]);
    const block = pic([
      "1.2",
      "334",
      "567",
    ]);
    const p = applyTool(g, { tool: "paste", at: at(5, 3, 3), block });
    expectWellFormed(g, p);
    expect(show(applyPatch(g, p, "forward"))).toEqual([
      "00000",
      "00000",
      "00000",
      "0001.",
      "00033",
    ]);
  });

  it("empty cells in the block paste as empty", () => {
    const g = pic([
      "999",
      "999",
    ]);
    expect(paint(g, { tool: "paste", at: 0, block: pic(["1.", ".2"]) })).toEqual([
      "1.9",
      ".29",
    ]);
  });
});

describe("repeat", () => {
  const base = () =>
    pic([
      "012",
      "345",
      "...",
      "...",
      "...",
      "...",
      "...",
    ]);

  it("3 times a 2-row block in a 7-row grid stops at the last row", () => {
    const g = base();
    const p = applyTool(g, { tool: "repeat", block: { top: 0, bottom: 1 }, times: 3 });
    expectWellFormed(g, p);
    expect(show(applyPatch(g, p, "forward"))).toEqual(["012", "345", "012", "345", "012", "345", "012"]);
  });

  it("near miss: a copy that would start past the last row is not written (times 4 = times 3 here)", () => {
    const g = base();
    const three = applyTool(g, { tool: "repeat", block: { top: 0, bottom: 1 }, times: 3 });
    const four = applyTool(g, { tool: "repeat", block: { top: 0, bottom: 1 }, times: 4 });
    expect([...four.index]).toEqual([...three.index]);
    expect([...four.after]).toEqual([...three.after]);
  });

  it("a block in the middle copies below itself only; rows above stay", () => {
    const g = pic(["111", "222", "3.3", "...", "..."]);
    expect(paint(g, { tool: "repeat", block: { top: 2, bottom: 2 }, times: 1 })).toEqual([
      "111",
      "222",
      "3.3",
      "3.3",
      "...",
    ]);
  });
});

describe("mirror (§3.15.2: named by the direction the copy moves)", () => {
  // 5 columns × 4 rows; odd width, so column 2 is the middle.
  const blank = () => createGrid(5, 4);
  const pencil = (cells: number[]): ToolOp => ({ tool: "pencil", cells, color: 1 });

  it("h maps column c to cols − 1 − c (left ↔ right)", () => {
    expect(sorted(applyTool(blank(), pencil([at(5, 0, 1)]), { symmetry: { h: true, v: false } }))).toEqual([1, 3]);
  });

  it("v maps row r to rows − 1 − r (top ↔ bottom)", () => {
    expect(sorted(applyTool(blank(), pencil([at(5, 0, 1)]), { symmetry: { h: false, v: true } }))).toEqual([1, 16]);
  });

  it("both on give 4 cells", () => {
    expect(sorted(applyTool(blank(), pencil([at(5, 0, 1)]), { symmetry: { h: true, v: true } }))).toEqual([1, 3, 16, 18]);
  });

  it("odd width: the middle column maps to itself (each cell once)", () => {
    const g = blank();
    const h = applyTool(g, pencil([at(5, 0, 2)]), { symmetry: { h: true, v: false } });
    expectWellFormed(g, h);
    expect(sorted(h)).toEqual([2]);
    const both = applyTool(g, pencil([at(5, 0, 2)]), { symmetry: { h: true, v: true } });
    expectWellFormed(g, both);
    expect(sorted(both)).toEqual([2, 17]);
  });

  it("both off is the plain op", () => {
    expect(sorted(applyTool(blank(), pencil([at(5, 0, 1)]), { symmetry: { h: false, v: false } }))).toEqual([1]);
  });

  it("applies to eraser, line, rect and ellipse", () => {
    const full = pic(["11111", "11111", "11111", "11111"]);
    expect(sorted(applyTool(full, { tool: "eraser", cells: [0] }, { symmetry: { h: true, v: true } }))).toEqual([
      0, 4, 15, 19,
    ]);
    expect(
      paint(blank(), { tool: "line", from: 0, to: at(5, 0, 1), color: 1 }, { symmetry: { h: true, v: false } }),
    ).toEqual(["11.11", ".....", ".....", "....."]);
    expect(
      paint(blank(), { tool: "rect", from: 0, to: at(5, 1, 1), color: 1, filled: true }, { symmetry: { h: false, v: true } }),
    ).toEqual(["11...", "11...", "11...", "11..."]);
    const ell = applyTool(blank(), { tool: "ellipse", from: 0, to: 0, color: 1 }, { symmetry: { h: true, v: true } });
    expect(sorted(ell)).toEqual([0, 4, 15, 19]);
  });

  it("a mirrored copy that lands on a locked cell is skipped", () => {
    const g = blank();
    const mask = maskPic(["...#.", ".....", ".....", "....."]);
    const p = applyTool(g, pencil([at(5, 0, 1)]), { mask, symmetry: { h: true, v: false } });
    expectWellFormed(g, p, mask);
    expect(sorted(p)).toEqual([1]);
  });

  it("stringing (cols = 1): h adds nothing; v maps bead i to n − 1 − i", () => {
    const g = createGrid(1, 6);
    expect(sorted(applyTool(g, pencil([1]), { symmetry: { h: true, v: false } }))).toEqual([1]);
    expect(sorted(applyTool(g, pencil([1]), { symmetry: { h: false, v: true } }))).toEqual([1, 4]);
    expect(sorted(applyTool(g, pencil([1]), { symmetry: { h: true, v: true } }))).toEqual([1, 4]);
  });

  it("fill, gradient, paste and repeat ignore mirror", () => {
    const g = pic(["00.11", "00.11", ".....", "....."]);
    const both = { symmetry: { h: true, v: true } };
    const ops: ToolOp[] = [
      { tool: "fill", at: 0, color: 3 },
      { tool: "gradient", from: 0, to: at(5, 1, 0), colors: [3, 4] },
      { tool: "paste", at: 0, block: pic(["3"]) },
      { tool: "repeat", block: { top: 1, bottom: 1 }, times: 1 },
    ];
    for (const op of ops) {
      const plain = applyTool(g, op);
      const mirrored = applyTool(g, op, both);
      expect(plain.index.length, `${op.tool} changes something`).toBeGreaterThan(0);
      expect(sorted(mirrored), op.tool).toEqual(sorted(plain));
    }
  });
});

describe("every 2b op: no locked cell, each cell once, input not changed", () => {
  // 6 × 6 grid with a mix of values; the mask locks a diagonal and a block, crossing every op's area.
  const g0 = () =>
    pic([
      "0.1.2.",
      ".0.1.2",
      "001122",
      "......",
      "334455",
      "3.4.5.",
    ]);
  const mask = maskPic([
    "#.....",
    ".#..##",
    "..#.##",
    "...#..",
    "....#.",
    ".....#",
  ]);
  const ops: ToolOp[] = [
    { tool: "pencil", cells: [0, 1, 2, 7, 8, 14, 21], color: 9 },
    { tool: "eraser", cells: [0, 2, 4, 7, 9, 11, 14, 28] },
    { tool: "fill", at: 18, color: 9 },
    { tool: "fill", at: 12, color: EMPTY },
    { tool: "line", from: 5, to: 30, color: 9 }, // the locked diagonal runs 0 → 35
    { tool: "rect", from: 0, to: 35, color: 9 },
    { tool: "rect", from: 0, to: 35, color: 9, filled: true },
    { tool: "ellipse", from: 0, to: 35, color: 9 },
    { tool: "ellipse", from: 0, to: 35, color: 9, filled: true },
    { tool: "gradient", from: 0, to: 35, colors: [7, 8] },
    { tool: "paste", at: 7, block: pic(["999", "9.9", "999"]) },
    { tool: "repeat", block: { top: 0, bottom: 1 }, times: 2 },
  ];
  for (const op of ops) {
    for (const symmetry of [undefined, { h: true, v: true }]) {
      it(`${op.tool}${"filled" in op && op.filled ? " filled" : ""}${symmetry ? " with mirror" : ""}`, () => {
        const g = g0();
        const before = g.cells.slice();
        const m = mask.slice();
        const p = applyTool(g, op, { mask: m, symmetry });
        expect(p.index.length, "the op changes something").toBeGreaterThan(0);
        expectWellFormed(g, p, m);
        expect(g.cells).toEqual(before);
        expect(m).toEqual(mask);
        // Forward then back restores the grid exactly.
        expect(applyPatch(applyPatch(g, p, "forward"), p, "back").cells).toEqual(before);
      });
    }
  }
});

describe("eyedropper", () => {
  it("returns the palette index of the cell, or EMPTY", () => {
    const g = pic(["0.9", "35."]);
    expect(eyedropper(g, 0)).toBe(0);
    expect(eyedropper(g, 2)).toBe(9);
    expect(eyedropper(g, 4)).toBe(5);
    expect(eyedropper(g, 1)).toBe(EMPTY);
    expect(eyedropper(g, 5)).toBe(EMPTY);
  });
});

// ─── Phase 3a (plan docs/plans/beadbrush-parity-phase-3a.md §3.5; §6 "test/beading-pattern.test.ts"; G7, G10) ──
// Written red first in step 3a.2. `neighbours` is what the reducer passes: stitchRules(...).forEachNeighbour.
describe("fill with `neighbours` (peyote and brick, 3a)", () => {
  const filled = (p: Patch) => [...p.index].sort((a, b) => a - b);
  const nb = (stitch: "peyote" | "brick", cols: number, rows: number): PaintOptions => ({
    neighbours: stitchRules(stitch, cols, rows).forEachNeighbour,
  });

  // Peyote 4 × 3, cells k·4 + c. Odd columns sit half a bead lower, so cell 5 (c1 k1) touches cell 8 (c0 k2).
  it("peyote: joins through the offset neighbour (5 → 8), which a 4-neighbour fill would not", () => {
    const g = gridOf(4, 3, [0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0]);
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }, nb("peyote", 4, 3)))).toEqual([5, 8]);
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }))).toEqual([5]); // without neighbours: 2b path
  });

  it("peyote near miss: 5 (c1 k1) and 0 (c0 k0) do not touch, so the fill stops", () => {
    const g = gridOf(4, 3, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }, nb("peyote", 4, 3)))).toEqual([5]);
  });

  // Brick 4 × 3. Odd rows sit half a bead right, so cell 5 (c1 k1) touches cell 2 (c2 k0).
  it("brick: joins through the offset neighbour (5 → 2), which a 4-neighbour fill would not", () => {
    const g = gridOf(4, 3, [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }, nb("brick", 4, 3)))).toEqual([2, 5]);
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }))).toEqual([5]);
  });

  it("brick near miss: 5 (c1 k1) and 0 (c0 k0) do not touch, so the fill stops", () => {
    const g = gridOf(4, 3, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }, nb("brick", 4, 3)))).toEqual([5]);
  });

  it("peyote: a fill still stops at a locked cell", () => {
    // 5, 8 and 9 have colour 1; lock 8.
    const g = gridOf(4, 3, [0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]);
    const mask = new Uint8Array(12);
    mask[8] = 1;
    // 5 joins 9 (same column, below) and 8 (offset); 8 is locked, so only 5 and 9 change.
    expect(filled(applyTool(g, { tool: "fill", at: 5, color: 2 }, { ...nb("peyote", 4, 3), mask }))).toEqual([5, 9]);
  });

  it("a full empty 150 × 200 peyote grid fills every cell with neighbours (no recursion)", () => {
    const g = createGrid(150, 200);
    const p = applyTool(g, { tool: "fill", at: 7575, color: 3 }, nb("peyote", 150, 200));
    expect(p.index.length).toBe(30000);
  });
});

describe("mirror on peyote stays in grid space (§3.5, G10)", () => {
  it("6 × 4 peyote: pencil at (c, k) with h and v maps c ↔ 5 − c and k ↔ 3 − k", () => {
    const g = createGrid(6, 4);
    // cell 7 = c1 k1 → c4 k1 = 10, c1 k2 = 13, c4 k2 = 16
    const p = applyTool(g, { tool: "pencil", cells: [7], color: 0 }, { symmetry: { h: true, v: true } });
    expect([...p.index].sort((a, b) => a - b)).toEqual([7, 10, 13, 16]);
    // cell 0 = c0 k0 → 5, 18, 23
    const q = applyTool(g, { tool: "pencil", cells: [0], color: 0 }, { symmetry: { h: true, v: true } });
    expect([...q.index].sort((a, b) => a - b)).toEqual([0, 5, 18, 23]);
  });
});
