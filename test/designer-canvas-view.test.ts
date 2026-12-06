/**
 * Canvas maths (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.13; §6 "test/designer-canvas-view.test.ts";
 * acceptance A30, A34). Pure module.
 * Rev 4 (2b, step 2b.2): cursorStep, the keyboard cell cursor (§3.15.2, §3.15.6; B13).
 *
 * Coordinate model this file assumes (from §3.13, see the tester's report for the ambiguity):
 * - pointToCell takes CSS px from the top-left of the `[data-grid-drawing]` element. That element includes
 *   FRAME_PAD on every side, so a cell's left edge is at FRAME_PAD + box.x * pxPerMm. Scroll does not
 *   change these coordinates (the drawing element scrolls with its content).
 * - The visible area, in the same CSS px, is [scrollLeft, scrollLeft + frameWidth) x [scrollTop, scrollTop + frameHeight).
 * - cellRect is in device px on the visible canvas: (css - scroll) * dpr, edges snapped to whole pixels.
 */
import { describe, expect, it } from "vitest";
import { stitchLayout } from "~/lib/beading/stitches";
import { designBeadGeometry } from "~/lib/beading/sizing";
import {
  backingSize,
  cellRect,
  cursorKeyDir,
  cursorStep,
  FIT_BEAD_PX,
  FIT_BEAD_PX_TOUCH,
  fitZoom,
  FRAME_PAD,
  MAX_ZOOM,
  MIN_ZOOM,
  pointToCell,
  visibleCells,
  type View,
} from "~/lib/designer/canvas-view";

const view = (v: Partial<View> = {}): View => ({
  pxPerMm: 10,
  dpr: 1,
  scrollLeft: 0,
  scrollTop: 0,
  frameWidth: 800,
  frameHeight: 600,
  ...v,
});

/** CSS px of a cell's centre in drawing coordinates. */
function centreCss(layout: ReturnType<typeof stitchLayout>, z: number, i: number) {
  const b = layout.box(i);
  return [FRAME_PAD + (b.x + b.w / 2) * z, FRAME_PAD + (b.y + b.h / 2) * z] as const;
}

describe("constants", () => {
  it("match the plan", () => {
    expect({ MIN_ZOOM, MAX_ZOOM, FIT_BEAD_PX, FIT_BEAD_PX_TOUCH, FRAME_PAD }).toEqual({
      MIN_ZOOM: 1,
      MAX_ZOOM: 64,
      FIT_BEAD_PX: 28,
      FIT_BEAD_PX_TOUCH: 44,
      FRAME_PAD: 24,
    });
  });
});

describe("pointToCell (A30)", () => {
  const loom = stitchLayout({ stitch: "loom", cols: 3, rows: 2, beadW: 1.3, beadH: 1.6 });

  it("round trip: the centre of every cell of a 3 x 2 loom gives that cell, at zoom 1, 7.3, 64 and dpr 1, 1.25, 2, 3", () => {
    for (const z of [1, 7.3, 64]) {
      for (const dpr of [1, 1.25, 2, 3]) {
        for (let i = 0; i < 6; i++) {
          const [x, y] = centreCss(loom, z, i);
          expect(pointToCell(loom, view({ pxPerMm: z, dpr }), x, y), `z ${z} dpr ${dpr} cell ${i}`).toBe(i);
        }
      }
    }
  });

  it("scroll does not change the answer (points are relative to the drawing, not the frame)", () => {
    const [x, y] = centreCss(loom, 7.3, 5);
    expect(pointToCell(loom, view({ pxPerMm: 7.3, scrollLeft: 13, scrollTop: 21 }), x, y)).toBe(5);
  });

  it("near miss: 0.01 px left of a cell's left edge gives the neighbour on its left", () => {
    for (const z of [1, 7.3, 64]) {
      const edge = FRAME_PAD + 1.3 * z; // left edge of column 1
      const y = FRAME_PAD + 0.8 * z;
      expect(pointToCell(loom, view({ pxPerMm: z }), edge + 0.01, y), `z ${z}`).toBe(1);
      expect(pointToCell(loom, view({ pxPerMm: z }), edge - 0.01, y), `z ${z}`).toBe(0);
    }
  });

  it("at the drawing's outer edge gives -1", () => {
    const z = 7.3;
    const right = FRAME_PAD + loom.width * z;
    const bottom = FRAME_PAD + loom.height * z;
    expect(pointToCell(loom, view({ pxPerMm: z }), right, FRAME_PAD + 1)).toBe(-1);
    expect(pointToCell(loom, view({ pxPerMm: z }), FRAME_PAD + 1, bottom)).toBe(-1);
    expect(pointToCell(loom, view({ pxPerMm: z }), right - 0.01, FRAME_PAD + 1)).toBe(2);
  });

  it("a point in FRAME_PAD gives -1, on every side", () => {
    const z = 7.3;
    const v = view({ pxPerMm: z });
    expect(pointToCell(loom, v, FRAME_PAD - 0.01, FRAME_PAD + 1)).toBe(-1);
    expect(pointToCell(loom, v, FRAME_PAD + 1, FRAME_PAD - 0.01)).toBe(-1);
    expect(pointToCell(loom, v, 0, 0)).toBe(-1);
    expect(pointToCell(loom, v, FRAME_PAD + loom.width * z + FRAME_PAD / 2, FRAME_PAD + 1)).toBe(-1);
    expect(pointToCell(loom, v, FRAME_PAD + 0.01, FRAME_PAD + 0.01)).toBe(0);
  });
});

describe("cellRect (A30)", () => {
  const loom = stitchLayout({ stitch: "loom", cols: 7, rows: 5, beadW: 1.3, beadH: 1.6 });

  it("at dpr 1.25 and zoom 7.3: neighbours share an edge exactly, and every edge is a whole number", () => {
    const v = view({ pxPerMm: 7.3, dpr: 1.25 });
    for (let i = 0; i < 35; i++) {
      const r = cellRect(loom, v, i);
      for (const n of [r.x, r.y, r.w, r.h]) expect(Number.isInteger(n), `cell ${i}: ${JSON.stringify(r)}`).toBe(true);
      expect(r.w).toBeGreaterThan(0);
      expect(r.h).toBeGreaterThan(0);
      const col = i % 7;
      const row = Math.floor(i / 7);
      if (col < 6) {
        const right = cellRect(loom, v, i + 1);
        expect(right.x, `right of ${i}`).toBe(r.x + r.w); // no gap, no overlap
        expect(right.y).toBe(r.y);
      }
      if (row < 4) {
        const below = cellRect(loom, v, i + 7);
        expect(below.y, `below ${i}`).toBe(r.y + r.h);
        expect(below.x).toBe(r.x);
      }
    }
  });

  it("the shared-edge rule holds at dpr 1, 2, 3 and zoom 1, 64 too", () => {
    for (const dpr of [1, 2, 3]) {
      for (const z of [1, 64]) {
        const v = view({ pxPerMm: z, dpr });
        for (let i = 0; i < 6; i++)
          expect(cellRect(loom, v, i + 1).x, `dpr ${dpr} z ${z}`).toBe(cellRect(loom, v, i).x + cellRect(loom, v, i).w);
      }
    }
  });

  it("is in device px on the visible canvas: within 1 px of (FRAME_PAD + box * zoom - scroll) * dpr", () => {
    const z = 7.3;
    const dpr = 2;
    for (const [sl, st] of [
      [0, 0],
      [17, 9],
    ]) {
      const r = cellRect(loom, view({ pxPerMm: z, dpr, scrollLeft: sl, scrollTop: st }), 9); // row 1, col 2
      const b = loom.box(9);
      expect(Math.abs(r.x - (FRAME_PAD + b.x * z - sl) * dpr)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.y - (FRAME_PAD + b.y * z - st) * dpr)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.w - b.w * z * dpr)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.h - b.h * z * dpr)).toBeLessThanOrEqual(1);
    }
  });
});

describe("visibleCells", () => {
  // 20 x 20 loom; at zoom 10 a cell is 13 x 16 CSS px. Column c spans [24 + 13c, 37 + 13c); row r spans [24 + 16r, 40 + 16r).
  const loom = stitchLayout({ stitch: "loom", cols: 20, rows: 20, beadW: 1.3, beadH: 1.6 });
  const expectCells = (got: Int32Array, rows: number[], cols: number[]) => {
    const want = rows.flatMap((r) => cols.map((c) => r * 20 + c)).sort((a, b) => a - b);
    expect([...got].sort((a, b) => a - b)).toEqual(want);
  };
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

  it("includes cells only partly visible on all four edges, and leaves out the cell just past each edge", () => {
    // Visible x [55, 94): col 2 [50,63) partly, cols 3-4, col 5 [89,102) partly. Col 1 [37,50) and col 6 [102,115) out.
    // Visible y [76, 116): row 3 [72,88) partly, row 4, row 5 [104,120) partly. Row 2 [56,72) and row 6 [120,136) out.
    const got = visibleCells(loom, view({ pxPerMm: 10, scrollLeft: 55, scrollTop: 76, frameWidth: 39, frameHeight: 40 }));
    expectCells(got, range(3, 5), range(2, 5));
  });

  it("at scroll 0 the frame padding counts: the first cells are visible, the far ones are not", () => {
    // Visible x [0, 60): cols 0-2 (col 2 is [50,63)). Visible y [0, 50): rows 0-1 (row 1 is [40,56)).
    const got = visibleCells(loom, view({ pxPerMm: 10, frameWidth: 60, frameHeight: 50 }));
    expectCells(got, range(0, 1), range(0, 2));
  });

  it("a frame larger than the drawing gives every cell once", () => {
    const got = visibleCells(loom, view({ pxPerMm: 1, frameWidth: 2000, frameHeight: 2000 }));
    expect(got.length).toBe(400);
    expect(new Set(got).size).toBe(400);
  });

  it("scrolled past the drawing gives no cells", () => {
    expect(visibleCells(loom, view({ pxPerMm: 10, scrollLeft: 5000, frameWidth: 100, frameHeight: 100 })).length).toBe(0);
  });
});

describe("backingSize", () => {
  it("is the frame size times the pixel ratio, rounded", () => {
    expect(backingSize(view({ frameWidth: 327, frameHeight: 500, dpr: 1 }))).toEqual({ width: 327, height: 500 });
    expect(backingSize(view({ frameWidth: 327, frameHeight: 500, dpr: 1.25 }))).toEqual({ width: 409, height: 625 }); // 408.75
    expect(backingSize(view({ frameWidth: 101, frameHeight: 333, dpr: 1.25 }))).toEqual({ width: 126, height: 416 }); // 126.25, 416.25
    expect(backingSize(view({ frameWidth: 327, frameHeight: 500, dpr: 3 }))).toEqual({ width: 981, height: 1500 });
  });
});

describe("fitZoom (A34): fits the width, but a bead is at most 28 CSS px with a mouse, 44 px on touch", () => {
  // Generic 11/0 round: H = mean(Miyuki 1.36, Toho 1.5) = 1.43 mm across a loom row (lib/beading/geometry.ts).
  const ROUND_11_W = 1.43;
  const MOUSE = 28;
  const TOUCH = 44;

  it("the generic 11/0 round is 1.43 mm across a loom row (the bead the cases below use)", () => {
    expect(designBeadGeometry("round-11").beadW).toBeCloseTo(ROUND_11_W, 9);
  });

  it("desktop: an 11/0 round, 10-column loom in a 700 px frame opens at about 20 px/mm, the bead cap binding (bead <= 28 px)", () => {
    // Frame limit alone would be (700 - 48) / 14.3 = 45.6 px/mm; the cap is 28 / 1.43 = 19.58 px/mm.
    const z = fitZoom(10 * ROUND_11_W, 700, ROUND_11_W, MOUSE);
    expect(z).toBeGreaterThan(19.5);
    expect(z).toBeLessThan(20);
    expect(z * ROUND_11_W).toBeLessThanOrEqual(MOUSE + 1e-9);
    expect(z * ROUND_11_W).toBeGreaterThan(MOUSE - 0.01);
  });

  it("touch: the same design opens at about 30.8 px/mm, the bead <= 44 px", () => {
    // Cap 44 / 1.43 = 30.77 px/mm, still under the frame limit of 45.6.
    const z = fitZoom(10 * ROUND_11_W, 700, ROUND_11_W, TOUCH);
    expect(z).toBeGreaterThan(30.7);
    expect(z).toBeLessThan(30.8);
    expect(z * ROUND_11_W).toBeLessThanOrEqual(TOUCH + 1e-9);
    expect(z * ROUND_11_W).toBeGreaterThan(TOUCH - 0.01);
  });

  it("phone: 150 columns of 1.3 mm in a 327 px frame are limited by the frame, not the bead cap, and use most of it", () => {
    for (const cap of [MOUSE, TOUCH]) {
      const z = fitZoom(150 * 1.3, 327, 1.3, cap);
      expect(z, `cap ${cap}`).toBeGreaterThanOrEqual(MIN_ZOOM);
      expect(z * 195 + 2 * FRAME_PAD, `cap ${cap}`).toBeLessThanOrEqual(327 + 1e-9);
      expect(z, `cap ${cap}`).toBeGreaterThan(((327 - 2 * FRAME_PAD) / 195) * 0.9);
      expect(z * 1.3, `cap ${cap}`).toBeLessThan(cap); // the cap is far away (bead ~1.9 px)
    }
  });

  it("150 columns of 1.3 mm at 1280 px fit too", () => {
    const z = fitZoom(195, 1280, 1.3, MOUSE);
    expect(z * 195 + 2 * FRAME_PAD).toBeLessThanOrEqual(1280 + 1e-9);
  });

  it("near miss: where the frame limit and the bead cap meet (10 x 11/0 round, mouse, ~328 px), the smaller one wins on each side", () => {
    // Frame limit = (F - 48) / 14.3; cap = 28 / 1.43 = 19.580 px/mm. They are equal at F = 328.
    // 327 px: frame limit 19.510 < cap, so the drawing fits the frame and the bead is just under 28 px.
    const narrow = fitZoom(10 * ROUND_11_W, 327, ROUND_11_W, MOUSE);
    expect(narrow * 10 * ROUND_11_W + 2 * FRAME_PAD).toBeLessThanOrEqual(327 + 1e-9);
    expect(narrow).toBeGreaterThan(19.5);
    expect(narrow).toBeLessThan(28 / ROUND_11_W - 0.05);
    // 329 px: frame limit 19.650 > cap, so the cap wins and the drawing leaves a sliver of the frame empty.
    const wide = fitZoom(10 * ROUND_11_W, 329, ROUND_11_W, MOUSE);
    expect(wide * ROUND_11_W).toBeLessThanOrEqual(MOUSE + 1e-9);
    expect(wide * ROUND_11_W).toBeGreaterThan(MOUSE - 0.01);
    expect(wide * 10 * ROUND_11_W + 2 * FRAME_PAD).toBeLessThan(329);
    // Exactly at the meeting point both limits agree: the bead is 28 px and the drawing fills the frame.
    const met = fitZoom(10 * ROUND_11_W, 328, ROUND_11_W, MOUSE);
    expect(met * ROUND_11_W).toBeLessThanOrEqual(MOUSE + 1e-9);
    expect(met * 10 * ROUND_11_W + 2 * FRAME_PAD).toBeLessThanOrEqual(328 + 1e-9);
    expect(met * ROUND_11_W).toBeGreaterThan(MOUSE - 0.01);
  });

  it("near miss: never below MIN_ZOOM, from the frame (drawing cannot fit) or from the cap (a bead wider than 28 mm)", () => {
    expect(fitZoom(195, 100, 1.3, MOUSE)).toBe(MIN_ZOOM);
    expect(fitZoom(195, 0, 1.3, MOUSE)).toBe(MIN_ZOOM);
    // Cap alone would be 28 / 40 = 0.7 px/mm.
    expect(fitZoom(40, 2000, 40, MOUSE)).toBe(MIN_ZOOM);
  });

  it("never above MAX_ZOOM, even when both limits allow more", () => {
    // Frame limit (1280 - 48) / 1 = 1232, cap 44 / 0.1 = 440 px/mm.
    expect(fitZoom(1, 1280, 0.1, TOUCH)).toBe(MAX_ZOOM);
  });
});

describe("stringing across a line break", () => {
  // 10 beads, 4 per line; each bead 1.5 x 2.2 mm.
  const s = stitchLayout({ stitch: "stringing", cols: 1, rows: 10, beadW: 1.5, beadH: 2.2, wrap: 4 });

  it("pointToCell at the centre of each bead gives that bead", () => {
    for (const z of [1, 7.3]) {
      for (let i = 0; i < 10; i++) {
        const [x, y] = centreCss(s, z, i);
        expect(pointToCell(s, view({ pxPerMm: z }), x, y), `z ${z} bead ${i}`).toBe(i);
      }
    }
  });

  it("a frame showing only the second line gives beads 4-7", () => {
    const z = 10;
    const line2 = s.box(4);
    const top = FRAME_PAD + line2.y * z + 2; // inside line 2, below line 1
    const got = visibleCells(s, view({ pxPerMm: z, scrollLeft: 0, scrollTop: top, frameWidth: 1000, frameHeight: line2.h * z - 4 }));
    expect([...got].sort((a, b) => a - b)).toEqual([4, 5, 6, 7]);
  });

  it("past the end of the strand on the last line gives -1", () => {
    const z = 10;
    const last = s.box(9);
    const x = FRAME_PAD + (last.x + last.w * 1.5) * z;
    const y = FRAME_PAD + (last.y + last.h / 2) * z;
    expect(pointToCell(s, view({ pxPerMm: z }), x, y)).toBe(-1);
  });
});

describe("cursorStep (§3.15.2): the keyboard cell cursor", () => {
  describe("loom 4 × 3", () => {
    //  0  1  2  3
    //  4  5  6  7
    //  8  9 10 11
    const loom = stitchLayout({ stitch: "loom", cols: 4, rows: 3, beadW: 1.3, beadH: 1.6 });

    it("one cell in each direction from a middle cell", () => {
      expect(cursorStep(loom, 5, "up")).toBe(1);
      expect(cursorStep(loom, 5, "down")).toBe(9);
      expect(cursorStep(loom, 5, "left")).toBe(4);
      expect(cursorStep(loom, 5, "right")).toBe(6);
      expect(cursorStep(loom, 6, "right")).toBe(7);
    });

    it("at each edge it stays put", () => {
      expect(cursorStep(loom, 1, "up")).toBe(1);
      expect(cursorStep(loom, 9, "down")).toBe(9);
      expect(cursorStep(loom, 4, "left")).toBe(4);
      expect(cursorStep(loom, 7, "right")).toBe(7);
      // The four corners.
      expect(cursorStep(loom, 0, "up")).toBe(0);
      expect(cursorStep(loom, 0, "left")).toBe(0);
      expect(cursorStep(loom, 3, "up")).toBe(3);
      expect(cursorStep(loom, 3, "right")).toBe(3);
      expect(cursorStep(loom, 8, "down")).toBe(8);
      expect(cursorStep(loom, 8, "left")).toBe(8);
      expect(cursorStep(loom, 11, "down")).toBe(11);
      expect(cursorStep(loom, 11, "right")).toBe(11);
    });

    it("near miss: right from the last column does not go to the next row, left from the first not to the row above", () => {
      expect(cursorStep(loom, 3, "right")).not.toBe(4);
      expect(cursorStep(loom, 7, "right")).not.toBe(8);
      expect(cursorStep(loom, 4, "left")).not.toBe(3);
      expect(cursorStep(loom, 8, "left")).not.toBe(7);
    });

    it("a 150-column loom steps by 150 up and down", () => {
      const wide = stitchLayout({ stitch: "loom", cols: 150, rows: 200, beadW: 1.3, beadH: 1.6 });
      expect(cursorStep(wide, 150 * 5 + 7, "down")).toBe(150 * 6 + 7);
      expect(cursorStep(wide, 150 * 5 + 7, "up")).toBe(150 * 4 + 7);
      expect(cursorStep(wide, 150 * 199 + 149, "down")).toBe(150 * 199 + 149);
    });
  });

  describe("stringing, 10 beads, wrap 4", () => {
    //  0 1 2 3
    //  4 5 6 7
    //  8 9
    const s = stitchLayout({ stitch: "stringing", cols: 1, rows: 10, beadW: 1.5, beadH: 2.2, wrap: 4 });

    it("right from the end of a line goes to the first bead of the next line; left goes back", () => {
      expect(cursorStep(s, 3, "right")).toBe(4);
      expect(cursorStep(s, 7, "right")).toBe(8);
      expect(cursorStep(s, 4, "left")).toBe(3);
      expect(cursorStep(s, 8, "left")).toBe(7);
      expect(cursorStep(s, 5, "right")).toBe(6);
    });

    it("up and down move by the wrap (4)", () => {
      expect(cursorStep(s, 5, "up")).toBe(1);
      expect(cursorStep(s, 5, "down")).toBe(9);
      expect(cursorStep(s, 1, "down")).toBe(5);
      expect(cursorStep(s, 4, "down")).toBe(8);
    });

    it("past the first or last bead it stays put", () => {
      expect(cursorStep(s, 0, "left")).toBe(0);
      expect(cursorStep(s, 9, "right")).toBe(9);
      expect(cursorStep(s, 2, "up")).toBe(2);
      // Bead 6 has no bead below it (10 does not exist): stays put, does not clamp to bead 9.
      expect(cursorStep(s, 6, "down")).toBe(6);
      expect(cursorStep(s, 9, "down")).toBe(9);
    });

    it("near miss: with the default wrap (40) on 10 beads, up and down stay put (one line)", () => {
      const one = stitchLayout({ stitch: "stringing", cols: 1, rows: 10, beadW: 1.5, beadH: 2.2 });
      expect(cursorStep(one, 5, "down")).toBe(5);
      expect(cursorStep(one, 5, "up")).toBe(5);
      expect(cursorStep(one, 5, "right")).toBe(6);
    });
  });
});

// Phase 3a (plan docs/plans/beadbrush-parity-phase-3a.md §3.8; §6 "test/designer-canvas-view.test.ts"; G13).
// Written red first in step 3a.2. cursorStep must use layout.cols and layout.kind, not infer them from width ÷ box(0).w.
describe("cursorStep on peyote and brick (3a, G13)", () => {
  describe("brick 10 × 4", () => {
    // Width = 10·D + D/2, so width ÷ D = 10.5: the old inference reads 11 columns.
    const brick = stitchLayout({ stitch: "brick", cols: 10, rows: 4, beadW: 1.3, beadH: 1.6 });

    it("right from the last column stays put (near miss: the old inference would step to 10, the next row)", () => {
      expect(cursorStep(brick, 9, "right")).toBe(9);
      expect(cursorStep(brick, 19, "right")).toBe(19);
    });
    it("left from the first column stays put", () => {
      expect(cursorStep(brick, 10, "left")).toBe(10);
    });
    it("up and down move one grid row (10 cells)", () => {
      expect(cursorStep(brick, 15, "up")).toBe(5);
      expect(cursorStep(brick, 15, "down")).toBe(25);
      expect(cursorStep(brick, 35, "down")).toBe(35);
      expect(cursorStep(brick, 5, "up")).toBe(5);
    });
    it("one step left and right inside a row", () => {
      expect(cursorStep(brick, 15, "left")).toBe(14);
      expect(cursorStep(brick, 15, "right")).toBe(16);
    });
  });

  describe("peyote 6 × 4", () => {
    const peyote = stitchLayout({ stitch: "peyote", cols: 6, rows: 4, beadW: 1.3, beadH: 1.6 });

    it("moves one grid step and never leaves the grid", () => {
      expect(cursorStep(peyote, 5, "right")).toBe(5);
      expect(cursorStep(peyote, 6, "left")).toBe(6);
      expect(cursorStep(peyote, 7, "right")).toBe(8);
      expect(cursorStep(peyote, 7, "down")).toBe(13);
      expect(cursorStep(peyote, 7, "up")).toBe(1);
      expect(cursorStep(peyote, 1, "up")).toBe(1);
      expect(cursorStep(peyote, 23, "down")).toBe(23);
    });
  });
});

describe("cursorKeyDir (§3.15.6, B13): which key presses move the cell cursor", () => {
  const key = (k: string, mods: Partial<{ shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) => ({
    key: k,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  });

  it("each arrow key moves one way", () => {
    expect(cursorKeyDir(key("ArrowUp"))).toBe("up");
    expect(cursorKeyDir(key("ArrowDown"))).toBe("down");
    expect(cursorKeyDir(key("ArrowLeft"))).toBe("left");
    expect(cursorKeyDir(key("ArrowRight"))).toBe("right");
  });

  it("Shift + arrow moves the cursor the same way as a plain arrow", () => {
    expect(cursorKeyDir(key("ArrowUp", { shiftKey: true }))).toBe("up");
    expect(cursorKeyDir(key("ArrowDown", { shiftKey: true }))).toBe("down");
    expect(cursorKeyDir(key("ArrowLeft", { shiftKey: true }))).toBe("left");
    expect(cursorKeyDir(key("ArrowRight", { shiftKey: true }))).toBe("right");
  });

  it("Alt, Ctrl or Cmd + arrow is left to the browser and the system", () => {
    expect(cursorKeyDir(key("ArrowUp", { altKey: true }))).toBeNull();
    expect(cursorKeyDir(key("ArrowDown", { ctrlKey: true }))).toBeNull();
    expect(cursorKeyDir(key("ArrowLeft", { metaKey: true }))).toBeNull();
    expect(cursorKeyDir(key("ArrowRight", { shiftKey: true, metaKey: true }))).toBeNull();
  });

  it("other keys are not cursor moves", () => {
    expect(cursorKeyDir(key(" "))).toBeNull();
    expect(cursorKeyDir(key("PageDown"))).toBeNull();
    expect(cursorKeyDir(key("Up"))).toBeNull();
  });
});
