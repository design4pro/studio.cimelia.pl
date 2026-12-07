// Share image sizing (spec #42, "Share image"): the pixel scale of the PNG drawn from a stitch layout. Pure.
// The drawing itself is canvas work and lives in `share-image.client.ts`.

/** The longest side of the PNG, in pixels. Browsers cap a canvas near 4096² on a phone, and a bigger file helps no one. */
export const SHARE_MAX_SIDE_PX = 4096;
/** A small design is not blown up past this: a 2 mm bead is then 100 px across. */
const MAX_PX_PER_MM = 50;
/** Empty space around the drawing, on every side, in mm. */
const PAD_MM = 2;

/** The PNG's own paint: a white page, grey for an empty bead, a hairline edge. The dialog's preview uses the same values. */
export const IMAGE_BACKGROUND = "#ffffff";
/** An empty cell, as the editor canvas shows it on a light theme. */
export const IMAGE_EMPTY = "#dfdfdf";
export const IMAGE_EDGE = "rgba(0, 0, 0, 0.18)";
/** Same stack as the editor canvas: no web font, so a symbol never waits for one. */
export const SYMBOL_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
/** A bead is its layout box inset by this share of the box's short side, like the editor's sprites. */
export const BEAD_INSET = 0.06;
/** Corner radius as a share of the bead's short side: round beads are rounder than cylinders. */
export const BEAD_CORNER = { round: 0.45, cylinder: 0.14 } as const;
/** Width of the edge line as a share of the box's short side (at least 1 px in the PNG). */
export const BEAD_EDGE_WIDTH = 0.03;
/** A symbol's font size as a share of the bead's height, and the most of its width a symbol may take (the smaller wins). */
export const SYMBOL_HEIGHT_SHARE = 0.62;
export const SYMBOL_WIDTH_SHARE = 0.8;

export type ShareImageSize = {
  /** Whole pixels, margin included. */
  width: number;
  height: number;
  /** Pixels per mm of the stitch layout: one number for both sides, so the aspect is kept. */
  scale: number;
  /** The margin on every side, in pixels (PAD_MM · scale). */
  pad: number;
};

/**
 * Picks the pixel scale for a drawing of `layout.width` × `layout.height` mm so that the image (drawing plus margin)
 * has a long side of at most `SHARE_MAX_SIDE_PX`, never drawing more than 50 px per mm. The scale is shared by both
 * sides, so the aspect holds to the rounding of whole pixels. RangeError for a drawing with no size.
 */
export function shareImageSize(layout: { width: number; height: number }): ShareImageSize {
  const { width, height } = layout;
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new RangeError(`A share image needs a drawing with a size, got ${width} × ${height} mm`);
  }
  const paddedW = width + 2 * PAD_MM;
  const paddedH = height + 2 * PAD_MM;
  const scale = Math.min(MAX_PX_PER_MM, SHARE_MAX_SIDE_PX / Math.max(paddedW, paddedH));
  // Rounding can land half a pixel past the cap on the long side; the clamp keeps the cap exact.
  const side = (mm: number) => Math.min(SHARE_MAX_SIDE_PX, Math.max(1, Math.round(mm * scale)));
  return { width: side(paddedW), height: side(paddedH), scale, pad: PAD_MM * scale };
}
