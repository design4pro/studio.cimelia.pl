/**
 * Stitch layout (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.3; §6 "test/beading-layout.test.ts").
 * Pure module. Sizes are in mm.
 */
import { describe, expect, it } from "vitest";
import { stitchLayout } from "~/lib/beading/stitches";

const centre = (b: { x: number; y: number; w: number; h: number }) => [b.x + b.w / 2, b.y + b.h / 2] as const;

describe("loom", () => {
  // 3 columns x 2 rows, beadW (H, across the row) 1.3 mm, beadH (D, along the work) 1.6 mm.
  const loom = stitchLayout({ stitch: "loom", cols: 3, rows: 2, beadW: 1.3, beadH: 1.6 });

  it("width = cols x beadW and height = rows x beadH", () => {
    expect(loom.width).toBeCloseTo(3.9, 9);
    expect(loom.height).toBeCloseTo(3.2, 9);
  });

  it("box(4) is row 1, column 1 (row 0 at the top)", () => {
    const b = loom.box(4);
    expect(b.x).toBeCloseTo(1.3, 9);
    expect(b.y).toBeCloseTo(1.6, 9);
    expect(b.w).toBeCloseTo(1.3, 9);
    expect(b.h).toBeCloseTo(1.6, 9);
  });

  it("cellAt at the centre of every box gives that box's index", () => {
    for (let i = 0; i < 6; i++) {
      const [x, y] = centre(loom.box(i));
      expect(loom.cellAt(x, y), `cell ${i}`).toBe(i);
    }
  });

  it("points on the right and bottom outer edge, and outside, give -1", () => {
    expect(loom.cellAt(loom.width, 0.5)).toBe(-1);
    expect(loom.cellAt(0.5, loom.height)).toBe(-1);
    expect(loom.cellAt(-0.01, 0.5)).toBe(-1);
    expect(loom.cellAt(0.5, -0.01)).toBe(-1);
    expect(loom.cellAt(100, 100)).toBe(-1);
  });

  it("near miss: just inside the right and bottom edges is still a cell", () => {
    expect(loom.cellAt(loom.width - 0.01, 0.5)).toBe(2);
    expect(loom.cellAt(0.5, loom.height - 0.01)).toBe(3);
  });

  it("near miss: a point just right of column 0's right edge is column 1, not column 0", () => {
    expect(loom.cellAt(1.3 - 0.001, 0.5)).toBe(0);
    expect(loom.cellAt(1.3 + 0.001, 0.5)).toBe(1);
  });
});

describe("stringing", () => {
  // One strand of 10 beads, drawn 4 per line: lines [0-3], [4-7], [8-9].
  const s = stitchLayout({ stitch: "stringing", cols: 1, rows: 10, beadW: 1.5, beadH: 2.2, wrap: 4 });

  it("beads run left to right; bead 4 starts line 2 at the left", () => {
    expect(s.box(0).x).toBeCloseTo(0, 9);
    expect(s.box(1).x).toBeCloseTo(1.5, 9);
    expect(s.box(3).x).toBeCloseTo(4.5, 9);
    expect(s.box(4).x).toBeCloseTo(0, 9);
    // Line 2 sits below line 1 and does not overlap it.
    expect(s.box(4).y).toBeGreaterThanOrEqual(s.box(0).y + s.box(0).h - 1e-9);
    expect(s.box(5).y).toBeCloseTo(s.box(4).y, 9);
    expect(s.box(8).x).toBeCloseTo(0, 9);
    expect(s.box(8).y).toBeGreaterThan(s.box(4).y);
  });

  it("each bead is beadW wide (along the strand) and beadH tall", () => {
    expect(s.box(6).w).toBeCloseTo(1.5, 9);
    expect(s.box(6).h).toBeCloseTo(2.2, 9);
  });

  it("the drawing is wrap beads wide", () => {
    expect(s.width).toBeCloseTo(4 * 1.5, 9);
    expect(s.height).toBeGreaterThanOrEqual(3 * 2.2 - 1e-9);
  });

  it("cellAt at the centre of every bead gives that bead, across line breaks", () => {
    for (let i = 0; i < 10; i++) {
      const [x, y] = centre(s.box(i));
      expect(s.cellAt(x, y), `bead ${i}`).toBe(i);
    }
  });

  it("cellAt past the end of the last line gives -1 (near miss: the last bead itself is 9)", () => {
    const last = s.box(9);
    expect(s.cellAt(last.x + last.w / 2, last.y + last.h / 2)).toBe(9);
    // Where beads 10 and 11 would be on line 3.
    expect(s.cellAt(last.x + last.w * 1.5, last.y + last.h / 2)).toBe(-1);
    expect(s.cellAt(last.x + last.w * 2.5, last.y + last.h / 2)).toBe(-1);
    // Right of a full line.
    expect(s.cellAt(s.width + 0.1, s.box(0).y + 1)).toBe(-1);
  });
});
