// Framing a photo for Photo to pattern (spec #60, decision 5): quarter turns, a flip and a crop, on RGBA pixels.
// Pure, so the wizard draws and samples exactly the same picture.
import type { Pixels } from "./color";

/** A rectangle in fractions (0 to 1) of the photo as it is shown, turned and flipped. */
export type Crop = { x: number; y: number; w: number; h: number };

/** `turns` are quarter turns clockwise; `flipped` mirrors the turned photo left to right. */
export type Framing = { turns: 0 | 1 | 2 | 3; flipped: boolean; crop: Crop };

export const CROP_SHAPES = ["free", "1:1", "4:5", "3:2", "16:9"] as const;
/** A fixed width : height, or any box. */
export type CropShape = (typeof CROP_SHAPES)[number];

export type CropCorner = "nw" | "ne" | "sw" | "se";

/** The narrowest a dragged box gets, as a share of the photo's side. */
const MIN_CROP = 0.05;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The shape's width / height in crop fractions of a photo shown `width` × `height`; null when free. */
function fractionRatio(shape: CropShape, width: number, height: number): number | null {
  if (shape === "free") return null;
  const [w, h] = shape.split(":").map(Number);
  return (w / h) * (height / width);
}

/** The largest box of the shape, in the middle of a photo shown `width` × `height`. */
export function shapeCrop(shape: CropShape, width: number, height: number): Crop {
  const ratio = fractionRatio(shape, width, height) ?? 1;
  const w = Math.min(1, ratio);
  const h = Math.min(1, 1 / ratio);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

export function moveCrop(crop: Crop, dx: number, dy: number): Crop {
  return { ...crop, x: clamp(crop.x + dx, 0, 1 - crop.w), y: clamp(crop.y + dy, 0, 1 - crop.h) };
}

/** The box with `corner` dragged to `to` (fractions); the opposite corner stays, and so does a fixed shape. */
export function resizeCrop(
  crop: Crop,
  corner: CropCorner,
  to: { x: number; y: number },
  shape: CropShape,
  width: number,
  height: number,
): Crop {
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  const anchorX = west ? crop.x + crop.w : crop.x;
  const anchorY = north ? crop.y + crop.h : crop.y;
  const roomW = west ? anchorX : 1 - anchorX;
  const roomH = north ? anchorY : 1 - anchorY;
  let w = clamp(west ? anchorX - to.x : to.x - anchorX, Math.min(MIN_CROP, roomW), roomW);
  let h = clamp(north ? anchorY - to.y : to.y - anchorY, Math.min(MIN_CROP, roomH), roomH);
  const ratio = fractionRatio(shape, width, height);
  if (ratio !== null) {
    // The side dragged further sets the size; the photo's edges limit it.
    w = Math.min(Math.max(w, h * ratio), roomW, roomH * ratio);
    h = w / ratio;
  }
  return { x: west ? anchorX - w : anchorX, y: north ? anchorY - h : anchorY, w, h };
}

/** The framing with what it shows mirrored left to right. */
export function flipFraming({ turns, flipped, crop }: Framing): Framing {
  return { turns, flipped: !flipped, crop: { ...crop, x: 1 - crop.x - crop.w } };
}

/**
 * The framing with what it shows turned a quarter clockwise; `width` and `height` are the photo's own. A free box
 * turns with the picture. A fixed shape would turn into another shape, so it starts again as the shape's largest box.
 */
export function turnFraming({ turns, flipped, crop }: Framing, shape: CropShape, width: number, height: number): Framing {
  // A flipped photo is mirrored after it is turned, so turning what is shown goes the other way underneath.
  const next = ((turns + (flipped ? 3 : 1)) % 4) as Framing["turns"];
  const [shownW, shownH] = next % 2 ? [height, width] : [width, height];
  const turned = shape === "free" ? { x: 1 - crop.y - crop.h, y: crop.x, w: crop.h, h: crop.w } : shapeCrop(shape, shownW, shownH);
  return { turns: next, flipped, crop: turned };
}

/** The photo turned and flipped, as the wizard shows it under the crop box. */
export function orientPhoto(image: Pixels, turns: Framing["turns"], flipped: boolean): Pixels {
  if (turns === 0 && !flipped) return image;
  const { data, width: w, height: h } = image;
  const [width, height] = turns % 2 ? [h, w] : [w, h];
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = flipped ? width - 1 - x : x;
      const [sx, sy] = turns === 0 ? [u, y] : turns === 1 ? [y, h - 1 - u] : turns === 2 ? [w - 1 - u, h - 1 - y] : [w - 1 - y, u];
      const from = (sy * w + sx) * 4;
      out.set(data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { data: out, width, height };
}

/** The long side of a fitted picture: a very long design would otherwise ask for millions of margin pixels. */
const MAX_FITTED_SIDE = 2048;

/** The average of the source pixels [x0, x1) × [y0, y1), transparent ones adding no colour. */
function averagePixel({ data, width }: Pixels, x0: number, x1: number, y0: number, y1: number, out: Uint8ClampedArray, at: number) {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * width + x) * 4;
      const alpha = data[p + 3];
      r += data[p] * alpha;
      g += data[p + 1] * alpha;
      b += data[p + 2] * alpha;
      a += alpha;
    }
  }
  if (a === 0) return;
  out[at] = r / a;
  out[at + 1] = g / a;
  out[at + 2] = b / a;
  out[at + 3] = a / ((x1 - x0) * (y1 - y0));
}

/**
 * The picture centred in a transparent margin, so that the whole has `aspect` (width / height). `photoToPattern`
 * stretches what it gets over the grid's drawing; fitted to the drawing's aspect first, the photo keeps its shape
 * and the margin's cells stay empty.
 */
export function fitPhoto(image: Pixels, aspect: number): Pixels {
  const { width: w, height: h } = image;
  const sides = w / h < aspect; // the margin goes left and right
  const fullW = sides ? h * aspect : w;
  const fullH = sides ? h : w / aspect;
  const scale = Math.min(1, MAX_FITTED_SIDE / Math.max(fullW, fullH));
  const width = Math.max(1, Math.round(fullW * scale));
  const height = Math.max(1, Math.round(fullH * scale));
  if (width === w && height === h) return image;
  const innerW = Math.min(width, Math.max(1, Math.round(w * scale)));
  const innerH = Math.min(height, Math.max(1, Math.round(h * scale)));
  const left = Math.floor((width - innerW) / 2);
  const top = Math.floor((height - innerH) / 2);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < innerH; y++) {
    const y0 = Math.floor((y * h) / innerH);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / innerH));
    for (let x = 0; x < innerW; x++) {
      const x0 = Math.floor((x * w) / innerW);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / innerW));
      averagePixel(image, x0, x1, y0, y1, data, ((top + y) * width + left + x) * 4);
    }
  }
  return { data, width, height };
}

/** The pixels [first, end) a crop keeps of one side; at least one. */
function cropSpan(from: number, length: number, size: number): [number, number] {
  const first = Math.min(size - 1, Math.max(0, Math.round(from * size)));
  return [first, Math.min(size, Math.max(first + 1, Math.round((from + length) * size)))];
}

/** The part of the photo to bead: turned, flipped and cropped. */
export function framePhoto(image: Pixels, { turns, flipped, crop }: Framing): Pixels {
  const turned = orientPhoto(image, turns, flipped);
  const [x0, x1] = cropSpan(crop.x, crop.w, turned.width);
  const [y0, y1] = cropSpan(crop.y, crop.h, turned.height);
  if (x1 - x0 === turned.width && y1 - y0 === turned.height) return turned;
  const width = x1 - x0;
  const data = new Uint8ClampedArray(width * (y1 - y0) * 4);
  for (let y = y0; y < y1; y++) {
    const from = (y * turned.width + x0) * 4;
    data.set(turned.data.subarray(from, from + width * 4), (y - y0) * width * 4);
  }
  return { data, width, height: y1 - y0 };
}
