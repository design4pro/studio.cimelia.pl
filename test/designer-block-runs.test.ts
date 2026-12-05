import { describe, expect, it } from "vitest";
import { blockRuns, columnRuns, isBlock, PLAIN_BLOCK_PX } from "~/components/designer/block-runs";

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
    expect(
      run([
        [0, 0, 2, 3, 1],
        [2, 0, 3, 3, 1],
        [5, 0, 2, 3, 1],
      ]).runs.get(1),
    ).toEqual([0, 0, 7, 3]);
  });
  it("starts a new run when the value changes", () => {
    const r = run([
      [0, 0, 2, 2, 1],
      [2, 0, 2, 2, 2],
      [4, 0, 2, 2, 1],
    ]);
    expect(r.runs.get(1)).toEqual([0, 0, 2, 2, 4, 0, 2, 2]);
    expect(r.runs.get(2)).toEqual([2, 0, 2, 2]);
  });
  it("does not join across a gap, an overlap, a new row or a height change", () => {
    expect(
      run([
        [0, 0, 2, 2, 1],
        [3, 0, 2, 2, 1],
      ]).runs.get(1),
    ).toEqual([0, 0, 2, 2, 3, 0, 2, 2]);
    expect(
      run([
        [0, 0, 2, 2, 1],
        [1, 0, 2, 2, 1],
      ]).runs.get(1),
    ).toEqual([0, 0, 2, 2, 1, 0, 2, 2]);
    expect(
      run([
        [0, 0, 2, 2, 1],
        [2, 2, 2, 2, 1],
      ]).runs.get(1),
    ).toEqual([0, 0, 2, 2, 2, 2, 2, 2]);
    expect(
      run([
        [0, 0, 2, 2, 1],
        [2, 0, 2, 3, 1],
      ]).runs.get(1),
    ).toEqual([0, 0, 2, 2, 2, 0, 2, 3]);
  });
  it("returns sprite-sized beads by position and breaks the run around them", () => {
    const r = run([
      [0, 0, 3, 3, 1],
      [3, 0, 4, 4, 1],
      [7, 0, 3, 3, 1],
      [10, 0, 3, 3, 1],
    ]);
    expect(r.sprites).toEqual([1]);
    expect(r.runs.get(1)).toEqual([0, 0, 3, 3, 7, 0, 6, 3]);
  });
  it("handles no cells", () => {
    expect(run([])).toEqual({ runs: new Map(), sprites: [] });
  });
});

// Sprite beads as [x, y, w, h, value] rows (in drawing order, row by row); every row is a sprite position unless
// `sprites` says otherwise. Expected atlas layouts below are worked out by hand from the columnRuns doc comment:
// a lane is one atlas column per (value, width), at most 2 of them, the atlas is at most 2048 device px wide.
function cols(cells: number[][], sprites = cells.map((_, i) => i)) {
  const col = (j: number) => cells.map((c) => c[j]);
  return columnRuns(sprites, col(0), col(1), col(2), col(3), col(4));
}

describe("columnRuns", () => {
  it("joins same-colour beads down a column into one copy, and a second column at the same heights reuses the atlas", () => {
    // Column x=0: three 10 × 10 beads from y=100; column x=10: two beads from y=100. All value 1.
    const r = cols([
      [0, 100, 10, 10, 1],
      [10, 100, 10, 10, 1],
      [0, 110, 10, 10, 1],
      [10, 110, 10, 10, 1],
      [0, 120, 10, 10, 1],
    ]);
    expect(r).toEqual({
      width: 10,
      height: 30, // topmost bead y=100 down to the bottom of the last one, y=130
      stamps: [0, 0, 0, 2, 0, 10, 4, 0, 20], // column x=0 stamps its 3 beads once; column x=10 stamps nothing
      copies: [0, 0, 10, 30, 0, 100, 0, 0, 10, 20, 10, 100],
      singles: [],
    });
  });

  it("does not join a column across a colour change or a gap (near misses), and draws one-bead runs on their own", () => {
    // Value change: y=0 value 1, y=10 value 2.
    expect(
      cols([
        [0, 0, 10, 10, 1],
        [0, 10, 10, 10, 2],
      ]),
    ).toEqual({ width: 0, height: 0, stamps: [], copies: [], singles: [0, 1] });
    // Gap: the second bead starts at y=12, not where the first ends (y=10).
    expect(
      cols([
        [0, 0, 10, 10, 1],
        [0, 12, 10, 10, 1],
      ]),
    ).toEqual({ width: 0, height: 0, stamps: [], copies: [], singles: [0, 1] });
    // Width change at the same x.
    expect(
      cols([
        [0, 0, 10, 10, 1],
        [0, 10, 11, 10, 1],
      ]),
    ).toEqual({ width: 0, height: 0, stamps: [], copies: [], singles: [0, 1] });
  });

  it("only looks at the given sprite positions", () => {
    // Position 1 sits between 0 and 2 but is not a sprite: 0 and 2 still touch (0 + 10 = 10) and join.
    const r = cols(
      [
        [0, 0, 10, 10, 1],
        [10, 0, 2, 2, 1],
        [0, 10, 10, 10, 1],
      ],
      [0, 2],
    );
    expect(r.copies).toEqual([0, 0, 10, 20, 0, 0]);
    expect(r.stamps).toEqual([0, 0, 0, 2, 0, 10]);
    expect(r.singles).toEqual([]);
  });

  it("peyote stagger: columns half a bead down get the second lane, and every column reuses its lane", () => {
    // Even columns x=0, 20 start at y=0; odd columns x=10, 30 start half a bead (5 px) down. All 10 × 10, value 1.
    const r = cols([
      [0, 0, 10, 10, 1],
      [20, 0, 10, 10, 1],
      [10, 5, 10, 10, 1],
      [30, 5, 10, 10, 1],
      [0, 10, 10, 10, 1],
      [20, 10, 10, 10, 1],
      [10, 15, 10, 10, 1],
      [30, 15, 10, 10, 1],
    ]);
    expect(r).toEqual({
      width: 20,
      height: 25,
      stamps: [0, 0, 0, 4, 0, 10, 2, 10, 5, 6, 10, 15],
      copies: [0, 0, 10, 20, 0, 0, 0, 0, 10, 20, 20, 0, 10, 5, 10, 20, 10, 5, 10, 5, 10, 20, 30, 5],
      singles: [],
    });
  });

  it("falls back to single beads for a run that clashes with both lanes (another bead height over the same rows)", () => {
    // x=0: 10-high beads from y=0 (lane 1). x=20: 7-high beads from y=0, clash with lane 1 (lane 2).
    // x=10: 10-high beads from y=5 clash with both, and there are already 2 lanes: drawn bead by bead.
    const r = cols([
      [0, 0, 10, 10, 1],
      [20, 0, 10, 7, 1],
      [10, 5, 10, 10, 1],
      [20, 7, 10, 7, 1],
      [0, 10, 10, 10, 1],
      [10, 15, 10, 10, 1],
    ]);
    expect(r).toEqual({
      width: 20,
      height: 25,
      stamps: [0, 0, 0, 4, 0, 10, 1, 10, 0, 3, 10, 7],
      copies: [0, 0, 10, 20, 0, 0, 10, 0, 10, 14, 20, 0],
      singles: [2, 5],
    });
  });

  it("gives each colour its own lanes", () => {
    const r = cols([
      [0, 0, 10, 10, 1],
      [10, 0, 10, 10, 2],
      [0, 10, 10, 10, 1],
      [10, 10, 10, 10, 2],
    ]);
    expect(r.width).toBe(20);
    expect(r.copies).toEqual([0, 0, 10, 20, 0, 0, 10, 0, 10, 20, 10, 0]);
    expect(r.singles).toEqual([]);
  });

  it("caps the atlas at 2048 px wide: a lane that would go past it is drawn bead by bead", () => {
    // Two colours, 1500 px wide beads: the second lane would make the atlas 3000 px wide.
    const over = cols([
      [0, 0, 1500, 10, 1],
      [1500, 0, 1500, 10, 2],
      [0, 10, 1500, 10, 1],
      [1500, 10, 1500, 10, 2],
    ]);
    expect(over).toEqual({ width: 1500, height: 20, stamps: [0, 0, 0, 2, 0, 10], copies: [0, 0, 1500, 20, 0, 0], singles: [1, 3] });
    // Near miss: 1024 + 1024 is exactly 2048, which still fits.
    const at = cols([
      [0, 0, 1024, 10, 1],
      [1024, 0, 1024, 10, 2],
      [0, 10, 1024, 10, 1],
      [1024, 10, 1024, 10, 2],
    ]);
    expect(at.width).toBe(2048);
    expect(at.copies).toEqual([0, 0, 1024, 20, 0, 0, 1024, 0, 1024, 20, 1024, 0]);
    expect(at.singles).toEqual([]);
    // One bead wider than the cap on its own.
    expect(
      cols([
        [0, 0, 2049, 10, 1],
        [0, 10, 2049, 10, 1],
      ]),
    ).toEqual({ width: 0, height: 0, stamps: [], copies: [], singles: [0, 1] });
  });

  it("handles no beads", () => {
    expect(cols([])).toEqual({ width: 0, height: 0, stamps: [], copies: [], singles: [] });
  });
});
