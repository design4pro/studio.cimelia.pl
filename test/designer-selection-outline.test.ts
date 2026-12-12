/**
 * The outline of a Selection (issue #248): the loops round any set of cell boxes, so a non-rectangular Selection and the
 * staggered Stitches are outlined by one rule. Expected corners are worked out by hand from the boxes. Pure module.
 */
import { describe, expect, it } from "vitest";
import { stitchLayout } from "~/lib/beading/stitches";
import { outlineLoops, type Box } from "~/lib/designer/selection-outline";

const box = (x: number, y: number, w = 1, h = 1): Box => ({ x, y, w, h });
/** Each loop as "x,y" corners, rotated to start at its smallest, so the start point and loop order do not matter. */
const loops = (boxes: Box[]) =>
  outlineLoops(boxes)
    .map((loop) => {
      const pts: string[] = [];
      for (let p = 0; p < loop.length; p += 2) pts.push(`${loop[p]},${loop[p + 1]}`);
      const first = pts.indexOf([...pts].sort()[0]);
      return [...pts.slice(first), ...pts.slice(0, first)].join(" ");
    })
    .sort();

describe("outlineLoops", () => {
  it("no boxes, no loop", () => {
    expect(loops([])).toEqual([]);
  });

  it("boxes that fill a rectangle make its four corners, walked clockwise", () => {
    expect(loops([box(0, 0), box(1, 0), box(0, 1), box(1, 1)])).toEqual(["0,0 2,0 2,2 0,2"]);
  });

  it("an L shape keeps its inner corner", () => {
    expect(loops([box(0, 0), box(0, 1), box(1, 1)])).toEqual(["0,0 1,0 1,1 2,1 2,2 0,2"]);
  });

  it("boxes apart make one loop each", () => {
    expect(loops([box(0, 0), box(2, 0)])).toEqual(["0,0 1,0 1,1 0,1", "2,0 3,0 3,1 2,1"]);
  });

  it("a hole makes an inner loop, walked the other way", () => {
    const ring = [0, 1, 2].flatMap((r) => [0, 1, 2].flatMap((c) => (r === 1 && c === 1 ? [] : [box(c, r)])));
    expect(loops(ring)).toEqual(["0,0 3,0 3,3 0,3", "1,1 1,2 2,2 2,1"]);
  });

  it("boxes that touch at a corner only stay outlined on all sides", () => {
    const got = outlineLoops([box(0, 0), box(1, 1)]);
    const length = got.reduce((sum, loop) => {
      for (let p = 0; p < loop.length; p += 2) {
        const q = (p + 2) % loop.length;
        sum += Math.abs(loop[q] - loop[p]) + Math.abs(loop[q + 1] - loop[p + 1]);
      }
      return sum;
    }, 0);
    expect(length).toBe(8);
  });

  it("boxes offset by half a height (peyote) share only the overlapping part of an edge", () => {
    expect(loops([box(0, 0, 1, 2), box(1, 1, 1, 2)])).toEqual(["0,0 1,0 1,1 2,1 2,3 1,3 1,2 0,2"]);
  });

  it("edges that differ by a rounding error are one edge", () => {
    expect(loops([box(0, 0, 0.1 + 0.2, 1), box(0.3, 0, 0.3, 1)])).toHaveLength(1);
  });

  // The real boxes of each grid Stitch, beads 1.6 x 1.3: rows 1 to 3, columns 2 to 4. One loop whatever the stagger.
  it.each([
    ["loom", "a plain rectangle", "3.2,1.3 8,1.3 8,5.2 3.2,5.2"],
    // Column 3 sits half a bead lower, so the top and bottom step there.
    [
      "peyote",
      "steps along top and bottom",
      "3.2,1.3 4.8,1.3 4.8,1.95 6.4,1.95 6.4,1.3 8,1.3 8,5.2 6.4,5.2 6.4,5.85 4.8,5.85 4.8,5.2 3.2,5.2",
    ],
    // A brick bead is 1.3 wide and 1.6 tall (holes along the work). Rows 1 and 3 sit half a bead right.
    [
      "brick",
      "steps down the sides",
      "2.6,3.2 3.25,3.2 3.25,1.6 7.15,1.6 7.15,3.2 6.5,3.2 6.5,4.8 7.15,4.8 7.15,6.4 3.25,6.4 3.25,4.8 2.6,4.8",
    ],
  ] as const)("a %s rectangle is one loop: %s", (stitch, _shape, outline) => {
    const layout = stitchLayout({ stitch, cols: 8, rows: 8, beadW: 1.6, beadH: 1.3 });
    const boxes = [1, 2, 3].flatMap((r) => [2, 3, 4].map((c) => layout.box(r * 8 + c)));
    expect(loops(boxes)).toEqual([outline]);
  });

  it("a strand range over a line end is one loop per drawn line, as the lines have a gap between them", () => {
    const layout = stitchLayout({ stitch: "stringing", cols: 1, rows: 12, beadW: 1, beadH: 1, wrap: 4 });
    // Beads 3 to 6: the last two of the first line and the first two of the second, a gap of 0.6 below the first.
    expect(loops([2, 3, 4, 5].map((i) => layout.box(i)))).toEqual(["0,1.6 2,1.6 2,2.6 0,2.6", "2,0 4,0 4,1 2,1"]);
  });
});
