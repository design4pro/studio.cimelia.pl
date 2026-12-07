/**
 * The Reference image: one photo shown under a Design's grid in the editor (GLOSSARY.md, ADR 0005). Pure.
 */

/** Where the image lies: its top-left corner in layout millimetres, and the millimetres one image pixel covers. */
export type ReferencePlacement = { x: number; y: number; scale: number };

/** `design.reference_image`. The key is the server's; it never comes from input and never leaves the server. */
export type ReferenceImage = ReferencePlacement & { key: string; opacity: number; locked: boolean };

/** What the editor is given: the image's URL in place of its key. */
export type ReferenceImageView = ReferencePlacement & { url: string; opacity: number; locked: boolean };

export const DEFAULT_REFERENCE_OPACITY = 0.6;

/** The longest side of the picture the browser uploads, in pixels (spec #60, decision U2). */
export const REFERENCE_MAX_SIDE = 1024;

type Size = { width: number; height: number };

/** The size the browser re-encodes a picture to: its own, shrunk until neither side is over REFERENCE_MAX_SIDE. */
export function uploadSize({ width, height }: Size): Size {
  const shrink = Math.min(1, REFERENCE_MAX_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * shrink)), height: Math.max(1, Math.round(height * shrink)) };
}

/** Where a new Reference image goes: as large as it can be inside the drawing (`layout`, mm), and centred. */
export function fitReference(image: Size, layout: Size): ReferencePlacement {
  const scale = Math.min(layout.width / image.width, layout.height / image.height);
  return { x: (layout.width - image.width * scale) / 2, y: (layout.height - image.height * scale) / 2, scale };
}
