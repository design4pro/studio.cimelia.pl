/**
 * The editor's Ruler and Centre guides (issue #151): where the centre lines sit, which grid lines and ruler numbers a
 * view shows. Pure module `~/lib/designer/canvas-guides`; the canvas only draws what it returns.
 *
 * Expected values are worked by hand, never read back from the module:
 * - Bead used throughout: H (beadW) 1.3 mm, D (beadH) 1.6 mm, as in beading-print-chart.test.ts.
 * - Positions are device px on the visible canvas (see canvas-view.ts), so at dpr 1 and 10 px per mm a loom column is 13 px wide
 *   and a row 16 px tall, and the beads start FRAME_PAD (24) px from the drawing's corner.
 */
import { describe, expect, it } from "vitest";
import { stitchLayout } from "~/lib/beading/stitches";
import type { View } from "~/lib/designer/canvas-view";
import { printChart } from "~/lib/beading/print-chart";
import { centreLine, gridLines, rulerMarks, underRulerBand } from "~/lib/designer/canvas-guides";

const H = 1.3;
const D = 1.6;
type Stitch = "loom" | "peyote" | "brick" | "stringing";
const layout = (stitch: Stitch, cols: number, rows: number) => stitchLayout({ stitch, cols, rows, beadW: H, beadH: D });
const view = (v: Partial<View> = {}): View => ({
  pxPerMm: 10,
  dpr: 1,
  scrollLeft: 0,
  scrollTop: 0,
  frameWidth: 800,
  frameHeight: 600,
  ...v,
});

describe("centreLine", () => {
  it("odd count: the centre line runs through the middle bead's axis", () => {
    expect(centreLine(1)).toEqual({ at: 0.5, bead: 0 });
    expect(centreLine(5)).toEqual({ at: 2.5, bead: 2 });
    expect(centreLine(41)).toEqual({ at: 20.5, bead: 20 });
  });

  it("even count: the centre line falls on the line between the two middle beads", () => {
    expect(centreLine(2)).toEqual({ at: 1, bead: null });
    expect(centreLine(20)).toEqual({ at: 10, bead: null });
    expect(centreLine(40)).toEqual({ at: 20, bead: null });
  });

  it("near miss: nothing to centre on gives no line", () => {
    expect(centreLine(0)).toBeNull();
    expect(centreLine(-4)).toBeNull();
    expect(centreLine(Number.NaN)).toBeNull();
    expect(centreLine(2.5)).toBeNull();
  });
});

describe("gridLines: loom", () => {
  // 4 columns (13 px each from x = 24) and 3 rows (16 px each from y = 24) at 10 px per mm.
  const loom = layout("loom", 4, 3);

  it("lines sit on the edges between beads, the centre on the middle edge (even) or bead axis (odd)", () => {
    const g = gridLines(loom, view());
    expect(g?.columns).toEqual([37, 50, 63]);
    expect(g?.rows).toEqual([40, 56]);
    // 4 columns: the line between columns 2 and 3 (x = 24 + 26). 3 rows: through the middle row (y 40..56).
    expect(g?.centre).toEqual({ x: 50, y: 48 });
    expect(g?.extent).toEqual({ left: 24, top: 24, right: 76, bottom: 72 });
  });

  it("follows scroll, and keeps only the lines inside the canvas", () => {
    const g = gridLines(loom, view({ scrollLeft: 20, frameWidth: 40 }));
    expect(g?.columns).toEqual([17, 30]); // the line at 43 is past the 40 px canvas
    expect(g?.centre.x).toBe(30);
  });

  it("follows zoom and the device pixel ratio", () => {
    expect(gridLines(loom, view({ dpr: 2 }))?.columns).toEqual([74, 100, 126]);
  });

  it("small beads: no grid lines, but the centre guides stay", () => {
    // 3 px per mm: a bead is 3.9 × 4.8 px.
    const g = gridLines(loom, view({ pxPerMm: 3 }));
    expect(g?.columns).toEqual([]);
    expect(g?.rows).toEqual([]);
    expect(g?.centre).toEqual({ x: 32, y: 31 });
  });

  it("near miss: a bead just under 6 px on its short side has no lines, just over has", () => {
    // The short side is the 1.3 mm width: 4.6 px per mm gives 5.98 px, 4.7 gives 6.11 px.
    expect(gridLines(loom, view({ pxPerMm: 4.6 }))?.columns).toEqual([]);
    expect(gridLines(loom, view({ pxPerMm: 4.7 }))?.columns).toHaveLength(3);
  });

  it("an odd column count puts the vertical centre through the middle bead", () => {
    // 5 columns: the middle bead is column 2, x = 24 + 26 .. 24 + 39, so its axis is at 24 + 32 (6.5 px in, floored).
    expect(gridLines(layout("loom", 5, 2), view())?.centre).toEqual({ x: 56, y: 40 });
  });

  it("one column or one row: the centre is the bead's own axis and there are no lines between beads", () => {
    const g = gridLines(layout("loom", 1, 1), view());
    expect(g?.columns).toEqual([]);
    expect(g?.rows).toEqual([]);
    expect(g?.centre).toEqual({ x: 30, y: 32 });
  });
});

describe("gridLines: only where the beads line up straight", () => {
  it("peyote: vertical lines only (its rows zig-zag), and the drawing is half a bead taller", () => {
    const g = gridLines(layout("peyote", 4, 3), view());
    expect(g?.columns).toEqual([37, 50, 63]);
    expect(g?.rows).toEqual([]);
    expect(g?.centre).toEqual({ x: 50, y: null });
    expect(g?.extent).toEqual({ left: 24, top: 24, right: 76, bottom: 80 });
  });

  it("brick: horizontal lines only (its columns zig-zag), and the drawing is half a bead wider", () => {
    // Brick's bead box is D wide and H tall: 16 px by 13 px at 10 px per mm.
    const g = gridLines(layout("brick", 4, 3), view());
    expect(g?.columns).toEqual([]);
    expect(g?.rows).toEqual([37, 50]);
    expect(g?.centre).toEqual({ x: null, y: 43 });
    expect(g?.extent).toEqual({ left: 24, top: 24, right: 96, bottom: 63 });
  });

  it("a strand has no grid", () => {
    expect(gridLines(layout("stringing", 1, 40), view())).toBeNull();
  });
});

describe("rulerMarks", () => {
  const labels = (marks: { label: number }[]) => marks.map((m) => m.label);
  const ats = (marks: { at: number }[]) => marks.map((m) => m.at);

  it("numbers columns from 1 at the left and rows from 1 at the top, at each bead's centre", () => {
    // 6 columns of 13 px: every 2nd is numbered (a number needs 26 px). 3 rows of 16 px: every row is.
    const m = rulerMarks(layout("loom", 6, 3), view());
    expect(labels(m?.columns ?? [])).toEqual([2, 4, 6]);
    expect(ats(m?.columns ?? [])).toEqual([43.5, 69.5, 95.5]);
    expect(labels(m?.rows ?? [])).toEqual([1, 2, 3]);
    expect(ats(m?.rows ?? [])).toEqual([32, 48, 64]);
  });

  it("zoomed in every column is numbered; zoomed out, only every 5th or 10th", () => {
    expect(labels(rulerMarks(layout("loom", 6, 3), view({ pxPerMm: 30 }))?.columns ?? [])).toEqual([1, 2, 3, 4, 5, 6]);
    // 3 px per mm: 3.9 px columns need every 10th, 4.8 px rows every 5th.
    const far = rulerMarks(layout("loom", 12, 12), view({ pxPerMm: 3 }));
    expect(labels(far?.columns ?? [])).toEqual([10]);
    expect(labels(far?.rows ?? [])).toEqual([5, 10]);
  });

  it("follows scroll and keeps only the numbers inside the canvas", () => {
    const m = rulerMarks(layout("loom", 20, 3), view({ scrollLeft: 100, frameWidth: 100 }));
    expect(labels(m?.columns ?? [])).toEqual([8, 10, 12, 14]);
    expect(ats(m?.columns ?? [])).toEqual([21.5, 47.5, 73.5, 99.5]);
  });

  it("counts grid rows for peyote, and the first row's beads for brick, as the Print page does", () => {
    // Peyote: 12 rows of D (16 px). Brick: bead box 16 wide and 13 tall, so numbers every 2nd column and 2nd row.
    expect(labels(rulerMarks(layout("peyote", 4, 12), view())?.rows ?? [])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const brick = rulerMarks(layout("brick", 4, 6), view());
    expect(labels(brick?.columns ?? [])).toEqual([2, 4]);
    expect(ats(brick?.columns ?? [])).toEqual([48, 80]);
    expect(labels(brick?.rows ?? [])).toEqual([2, 4, 6]);
  });

  it("numbers the same beads as the Print page's column ruler and row numbers", () => {
    // 150 columns on A4 print every 5th; at 6 px per mm the editor's 7.8 px columns number every 5th too.
    const grid = layout("loom", 150, 20);
    const printed = printChart({ layout: grid, paper: "a4" }).blocks[0];
    const m = rulerMarks(grid, view({ pxPerMm: 6, frameWidth: 1400 }));
    expect(labels(m?.columns ?? [])).toEqual(printed.columns.map((c) => c.label));
    expect(labels(m?.columns ?? []).slice(0, 3)).toEqual([5, 10, 15]);
    // A small chart prints every column and every row, and so does the editor at 40 px per mm.
    const small = layout("loom", 24, 25);
    const smallPrint = printChart({ layout: small, paper: "a4" }).blocks[0];
    const zoomed = rulerMarks(small, view({ pxPerMm: 40, frameWidth: 1400, frameHeight: 2000 }));
    expect(labels(zoomed?.columns ?? [])).toEqual(smallPrint.columns.map((c) => c.label));
    expect(labels(zoomed?.rows ?? [])).toEqual(smallPrint.rows.map((r) => r.label));
  });

  it("a strand has no ruler", () => {
    expect(rulerMarks(layout("stringing", 1, 40), view())).toBeNull();
  });
});

describe("underRulerBand", () => {
  // The frame's corner is at (100, 50) on the page; the bands are 24 px wide (left) and 16 px tall (top).
  const origin = { left: 100, top: 50 };

  it("a point in the top band or the left band is under the Ruler, wherever a stroke began", () => {
    expect(underRulerBand(300, 55, origin)).toBe(true); // top band
    expect(underRulerBand(110, 300, origin)).toBe(true); // left band
    expect(underRulerBand(110, 55, origin)).toBe(true); // the corner where they cross
    expect(underRulerBand(100, 50, origin)).toBe(true); // the frame's own corner
  });

  it("near miss: a point on the first pixel past a band is on the beads", () => {
    expect(underRulerBand(124, 300, origin)).toBe(false); // x is exactly 24 px in
    expect(underRulerBand(300, 66, origin)).toBe(false); // y is exactly 16 px in
    expect(underRulerBand(124, 66, origin)).toBe(false);
    expect(underRulerBand(123, 300, origin)).toBe(true); // one pixel short of the left band's edge
    expect(underRulerBand(300, 65, origin)).toBe(true); // one pixel short of the top band's edge
  });
});
