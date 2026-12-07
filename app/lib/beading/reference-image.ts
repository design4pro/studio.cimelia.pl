/**
 * The Reference image: one photo shown under a Design's grid in the editor (GLOSSARY.md, ADR 0005). Pure.
 */

/** Where the image lies: its top-left corner in layout millimetres, and the millimetres one image pixel covers. */
export type ReferencePlacement = { x: number; y: number; scale: number };

/** Everything the user sets on the image after the upload: its place, its opacity (0–1) and whether it is locked. */
export type ReferenceSettings = ReferencePlacement & { opacity: number; locked: boolean };

/** `design.reference_image`. The key is the server's; it never comes from input and never leaves the server. */
export type ReferenceImage = ReferenceSettings & { key: string };

/** What the editor is given: the image's URL in place of its key. */
export type ReferenceImageView = ReferenceSettings & { url: string };

export const DEFAULT_REFERENCE_OPACITY = 0.6;

/**
 * The sane ranges of the settings: far beyond the largest drawing (a few metres) both ways, and wide enough for any
 * first fit of a picture of 1 to 1024 px. They only keep nonsense out of the row.
 */
export const REFERENCE_LIMITS = {
  x: [-10_000, 10_000],
  y: [-10_000, 10_000],
  scale: [0.0001, 1_000],
  opacity: [0, 1],
} as const;

const within = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));

/** `settings` with every number brought into its range. */
export function clampReference(settings: ReferenceSettings): ReferenceSettings {
  return {
    x: within(settings.x, REFERENCE_LIMITS.x),
    y: within(settings.y, REFERENCE_LIMITS.y),
    scale: within(settings.scale, REFERENCE_LIMITS.scale),
    opacity: within(settings.opacity, REFERENCE_LIMITS.opacity),
    locked: settings.locked,
  };
}

/** `placement` moved by `dx`, `dy` layout millimetres. */
export function moveReference({ x, y, scale }: ReferencePlacement, dx: number, dy: number): ReferencePlacement {
  return { x: x + dx, y: y + dy, scale };
}

/** `placement` made `factor` times as large, with the picture's pixel at `anchor` (layout mm) staying there. */
export function scaleReference({ x, y, scale }: ReferencePlacement, factor: number, anchor: { x: number; y: number }): ReferencePlacement {
  const next = within(scale * factor, REFERENCE_LIMITS.scale);
  // What the scale could really take, so a picture at a limit does not slide.
  const taken = next / scale;
  return { x: anchor.x - (anchor.x - x) * taken, y: anchor.y - (anchor.y - y) * taken, scale: next };
}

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
