import { describe, expect, it } from "vitest";
import { blockRuns, isBlock, PLAIN_BLOCK_PX } from "~/components/designer/block-runs";

// Cells as [x, y, w, h, value] rows, split into the column arrays blockRuns takes.
function run(cells: number[][]) {
  const col = (j: number) => cells.map((c) => c[j]);
  return blockRuns(cells.length, col(0), col(1), col(2), col(3), col(4));
}

describe("isBlock", () => {
  it("is true only when the short side is under PLAIN_BLOCK_PX", () => {
    expect(isBlock(PLAIN_BLOCK_PX - 1, 20)).toBe(true);
    expect(isBlock(20, PLAIN_BLOCK_PX - 1)).toBe(true);
    expect(isBlock(PLAIN_BLOCK_PX, PLAIN_BLOCK_PX)).toBe(false);
  });
});

describe("blockRuns", () => {
  it("joins touching same-value blocks in a row into one run", () => {
    expect(run([[0, 0, 2, 3, 1], [2, 0, 3, 3, 1], [5, 0, 2, 3, 1]]).runs.get(1)).toEqual([0, 0, 7, 3]);
  });
  it("starts a new run when the value changes", () => {
    const r = run([[0, 0, 2, 2, 1], [2, 0, 2, 2, 2], [4, 0, 2, 2, 1]]);
    expect(r.runs.get(1)).toEqual([0, 0, 2, 2, 4, 0, 2, 2]);
    expect(r.runs.get(2)).toEqual([2, 0, 2, 2]);
  });
  it("does not join across a gap, an overlap, a new row or a height change", () => {
    expect(run([[0, 0, 2, 2, 1], [3, 0, 2, 2, 1]]).runs.get(1)).toEqual([0, 0, 2, 2, 3, 0, 2, 2]);
    expect(run([[0, 0, 2, 2, 1], [1, 0, 2, 2, 1]]).runs.get(1)).toEqual([0, 0, 2, 2, 1, 0, 2, 2]);
    expect(run([[0, 0, 2, 2, 1], [2, 2, 2, 2, 1]]).runs.get(1)).toEqual([0, 0, 2, 2, 2, 2, 2, 2]);
    expect(run([[0, 0, 2, 2, 1], [2, 0, 2, 3, 1]]).runs.get(1)).toEqual([0, 0, 2, 2, 2, 0, 2, 3]);
  });
  it("returns sprite-sized beads by position and breaks the run around them", () => {
    const r = run([[0, 0, 3, 3, 1], [3, 0, 4, 4, 1], [7, 0, 3, 3, 1], [10, 0, 3, 3, 1]]);
    expect(r.sprites).toEqual([1]);
    expect(r.runs.get(1)).toEqual([0, 0, 3, 3, 7, 0, 6, 3]);
  });
  it("handles no cells", () => {
    expect(run([])).toEqual({ runs: new Map(), sprites: [] });
  });
});
