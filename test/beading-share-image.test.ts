/**
 * Share image sizing (spec #42, ticket #48; seam B, pure module): the pixel scale of the PNG drawn from a stitch layout.
 *
 * Expected values are literals worked by hand from the sizing rule, never read back from the module:
 * - The image is the drawing plus a 2 mm margin on every side (4 mm added to each side of the drawing).
 * - One pixel scale (px per mm) serves both sides, so the aspect is kept. It is the smaller of 50 px/mm (a tiny design
 *   is not blown up) and 4096 / (the padded long side in mm).
 * - Width and height are the padded sides times the scale, rounded to whole pixels; the margin is 2 mm times the scale.
 * - Bead used with real layouts: H (beadW, along the hole) 1.3 mm, D (beadH, diameter) 1.6 mm, as in beading-stitches.test.ts.
 *
 * Spec decisions covered: Q11 and story 51 (long side at most about 4096 px, aspect kept).
 */
import { describe, expect, it } from "vitest";
import { SHARE_MAX_SIDE_PX, shareImageSize } from "~/lib/beading/share-image";
import { stitchLayout } from "~/lib/beading/stitches";

const H = 1.3;
const D = 1.6;
const layout = (stitch: "loom" | "peyote" | "brick" | "stringing", cols: number, rows: number) =>
  stitchLayout({ stitch, cols, rows, beadW: H, beadH: D });

describe("shareImageSize", () => {
  it("story 51: a small design is drawn at the 50 px/mm ceiling, margin included", () => {
    // Loom 6 × 4: drawing 7.8 × 6.4 mm, padded 11.8 × 10.4 mm; 4096 / 11.8 is far above 50, so 50 px/mm.
    expect(shareImageSize(layout("loom", 6, 4))).toEqual({ width: 590, height: 520, scale: 50, pad: 100 });
    // Peyote 6 × 4: width 7.8 mm, height 4 · 1.6 + 0.8 = 7.2 mm (odd columns drop half a bead).
    expect(shareImageSize(layout("peyote", 6, 4))).toMatchObject({ width: 590, height: 560, scale: 50 });
    // Stringing 1 × 100 in lines of 40: 52 mm wide, 2 gaps of 2.56 mm plus a bead is 6.72 mm tall (a strand, not a column).
    expect(shareImageSize(layout("stringing", 1, 100))).toMatchObject({ width: 2800, height: 536, scale: 50 });
  });

  it("decision Q11: a tall design (30 cols × 1 000 rows) gets a long side of 4096 and keeps its aspect", () => {
    // Drawing 39 × 1600 mm, padded 43 × 1604 mm; scale 4096 / 1604; width 43 · 4096 / 1604 = 109.8 → 110.
    const size = shareImageSize({ width: 39, height: 1600 });
    expect(size.height).toBe(4096);
    expect(size.width).toBe(110);
  });

  it("decision Q11: a wide design (150 cols × 200 rows) gets a long side of 4096", () => {
    // Drawing 195 × 320 mm, padded 199 × 324 mm; width 199 · 4096 / 324 = 2515.75 → 2516.
    expect(shareImageSize({ width: 195, height: 320 })).toMatchObject({ width: 2516, height: 4096 });
    // The same turned on its side: the long side is the width.
    expect(shareImageSize({ width: 320, height: 195 })).toMatchObject({ width: 4096, height: 2516 });
  });

  it("decision Q11: the ceiling scale and the 4096 cap meet at a 77.92 mm side, and one more millimetre is capped", () => {
    // Padded 81.92 mm · 50 px/mm = 4096 px exactly.
    expect(shareImageSize({ width: 77.92, height: 10 })).toMatchObject({ width: 4096, height: 700, scale: 50 });
    // Padded 82.92 mm would be 4146 px at 50 px/mm, so the scale drops: 14 · 4096 / 82.92 = 691.5 → 692.
    const capped = shareImageSize({ width: 78.92, height: 10 });
    expect(capped.width).toBe(4096);
    expect(capped.height).toBe(692);
    expect(capped.scale).toBeLessThan(50);
  });

  it("story 51: the long side never passes 4096 and the aspect is kept, for every limit-sized design shape", () => {
    // The largest designs by shape: 30 000 cells as 150 × 200, 30 × 1 000, a 1 000-bead strand, and 1 × 1.
    const shapes = [
      layout("loom", 150, 200),
      layout("loom", 30, 1000),
      layout("peyote", 150, 200),
      layout("brick", 30, 1000),
      layout("stringing", 1, 1000),
      layout("loom", 1, 1),
    ];
    for (const l of shapes) {
      const label = `${l.stitch} ${l.cols}x${l.rows}`;
      const { width, height } = shareImageSize(l);
      expect(Math.max(width, height), label).toBeLessThanOrEqual(SHARE_MAX_SIDE_PX);
      // Each side is within half a pixel of the padded drawing times one scale: the aspect, to rounding.
      const ratio = width / height / ((l.width + 4) / (l.height + 4));
      expect(Math.abs(ratio - 1), label).toBeLessThanOrEqual(1 / Math.min(width, height));
    }
  });

  it("refuses a drawing with no size", () => {
    expect(() => shareImageSize({ width: 0, height: 5 })).toThrow(RangeError);
    expect(() => shareImageSize({ width: 5, height: -1 })).toThrow(RangeError);
    expect(() => shareImageSize({ width: Number.NaN, height: 5 })).toThrow(RangeError);
  });
});
