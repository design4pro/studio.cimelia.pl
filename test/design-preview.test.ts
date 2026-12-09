/**
 * The Design card thumbnail draws a 2- or 3-drop peyote or brick Design with its Stitch groups (ADR 0010, spec #137).
 * Pure: `buildPaths` is the geometry behind the SVG. Round beads (r = 7): a bead box is shrunk by GAP 2 + r 7 = 9 on every
 * side, so a bead at drawing position (x, y) starts its path at `M(x+9) (y+9)`. Peyote beads are 28 wide (along the band)
 * and 20 high; brick beads are 20 wide and 28 high; half a bead is 14.
 */
import { describe, expect, it } from "vitest";
import { buildPaths } from "~/components/designer/design-preview";
import { type Preview, previewDrop } from "~/lib/beading/preview";

const ROUND = 7;
const INSET = 9;

/** One colour, every cell filled: `cols` x `rows` beads. */
function solid(cols: number, rows: number): Preview {
  return { cols, rows, cells: "0".repeat(cols * rows), colors: ["#ff0000"] };
}

/** Drawing position (x, y) of every bead of the first colour's path, in cell order. */
function positions(preview: Preview, stitch: "peyote" | "brick", drop: number) {
  const { paths } = buildPaths(preview, stitch, ROUND, drop);
  const d = paths[0]?.d ?? "";
  return [...d.matchAll(/M(\d+) (\d+)/g)].map((m) => [Number(m[1]) - INSET, Number(m[2]) - INSET]);
}

describe("DesignPreview geometry: brick Stitch groups", () => {
  it("decision 12: a 2-drop brick preview draws odd rows half a Stitch group (28) further across", () => {
    // Rows are drawn side by side (x = 20 per row); the odd row sits one bead (half of 2 x 28) further down.
    expect(positions(solid(2, 2), "brick", 2)).toEqual([
      [0, 0],
      [0, 28],
      [20, 28],
      [20, 56],
    ]);
  });

  it("decision 12: a 3-drop brick preview draws odd rows 42 further across", () => {
    expect(positions(solid(3, 2), "brick", 3)).toEqual([
      [0, 0],
      [0, 28],
      [0, 56],
      [20, 42],
      [20, 70],
      [20, 98],
    ]);
  });

  it("decision 12: drop 1 keeps the half bead (14) offset of 1-drop brick", () => {
    expect(positions(solid(2, 3), "brick", 1)).toEqual([
      [0, 0],
      [0, 28],
      [20, 14],
      [20, 42],
      [40, 0],
      [40, 28],
    ]);
  });

  it("decision 12: the height gains the offset only when there is an odd row (near miss: one row is straight)", () => {
    expect(buildPaths(solid(4, 2), "brick", ROUND, 2)).toMatchObject({ width: 2 * 20, height: 4 * 28 + 28 });
    expect(buildPaths(solid(4, 1), "brick", ROUND, 2)).toMatchObject({ width: 20, height: 4 * 28 });
  });
});

describe("DesignPreview geometry: peyote Stitch groups", () => {
  it("decision 10: a 2-drop peyote preview staggers by group of 2 columns, not by every column", () => {
    // 4 columns, 1 row. Columns are drawn down (y = 20 per column); groups {0,1} and {2,3}; the odd group sits 14 further along (x).
    expect(positions(solid(4, 1), "peyote", 2)).toEqual([
      [0, 0],
      [0, 20],
      [14, 40],
      [14, 60],
    ]);
  });

  it("decision 10: a 3-drop peyote preview staggers the second group of 3 columns", () => {
    expect(positions(solid(6, 1), "peyote", 3)).toEqual([
      [0, 0],
      [0, 20],
      [0, 40],
      [14, 60],
      [14, 80],
      [14, 100],
    ]);
  });

  it("decision 10: drop 1 keeps the one-column stagger of 1-drop peyote", () => {
    expect(positions(solid(3, 1), "peyote", 1)).toEqual([
      [0, 0],
      [14, 20],
      [0, 40],
    ]);
  });

  it("decision 10: the width gains the half bead only when there is an odd group (near miss: one group alone is straight)", () => {
    // 4 beads of 28 along the band, plus 14 for the odd group; the height is 3 columns of 20.
    expect(buildPaths(solid(3, 4), "peyote", ROUND, 2)).toMatchObject({ width: 4 * 28 + 14, height: 3 * 20 });
    // Two columns are one group of a 2-drop: nothing is staggered, so no half bead is added.
    expect(buildPaths(solid(2, 4), "peyote", ROUND, 2)).toMatchObject({ width: 4 * 28, height: 2 * 20 });
  });
});

describe("previewDrop: the Drop count in preview cells", () => {
  // `makePreview` takes a block of `step` x `step` beads per preview cell, step = ceil(long side / 48).
  it("decision 10: a grid of at most 48 on the long side is not downsampled, so the Drop count is kept", () => {
    expect(previewDrop(2, 20, 48)).toBe(2);
    expect(previewDrop(3, 48, 12)).toBe(3);
    expect(previewDrop(1, 20, 48)).toBe(1);
  });

  it("decision 10: a downsampled grid shows the Drop count in preview cells, rounded, never below 1", () => {
    // 49 long: step 2, so a 3-drop group is 1.5 cells (2) and a 2-drop group is 1 cell.
    expect(previewDrop(3, 12, 49)).toBe(2);
    expect(previewDrop(2, 12, 49)).toBe(1);
    // 97 long: step 3, a cell is as wide as the biggest group.
    expect(previewDrop(3, 12, 97)).toBe(1);
    expect(previewDrop(1, 12, 200)).toBe(1);
  });

  it("decision 10: the long side decides, in either direction", () => {
    expect(previewDrop(3, 49, 12)).toBe(2);
    expect(previewDrop(3, 12, 49)).toBe(2);
  });
});
