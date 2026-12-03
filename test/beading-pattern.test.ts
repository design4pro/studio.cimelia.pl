/**
 * Painting (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.4; §6 "test/beading-pattern.test.ts").
 * 2a: pencil, eraser, applyPatch, cellsBetween. Pure module.
 */
import { describe, expect, it } from "vitest";
import { createGrid, EMPTY, type Grid } from "~/lib/beading/grid";
import { applyPatch, applyTool, cellsBetween } from "~/lib/beading/pattern";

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
