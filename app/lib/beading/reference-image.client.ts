// Browser only (Image, createImageBitmap, canvas). The re-encoding of a Reference image before upload (spec #60
// decision U2; research docs/research/2026-12-07-phase-3b-browser-runtime.md §3: one decode, no full-size canvas).
import { uploadSize } from "./reference-image";

const JPEG_QUALITY = 0.85;

/** The picture's size as the browser shows it, its stored rotation applied. */
function naturalSize(file: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("The picture cannot be opened"));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/**
 * `file` as an upright JPEG of at most 1024 px: a new encoding, so it carries no EXIF or GPS. `width` and `height` are
 * its pixels. Null when this browser cannot open the file (HEIC outside Safari, a damaged file, not a picture).
 */
export async function toReferenceJpeg(file: Blob): Promise<{ jpeg: Blob; width: number; height: number } | null> {
  const canvas = document.createElement("canvas");
  let bitmap: ImageBitmap | null = null;
  try {
    const natural = await naturalSize(file);
    const target = uploadSize(natural);
    // Only the long side is named, so the browser keeps the proportions; no imageOrientation (research P18, P20).
    bitmap = await createImageBitmap(file, {
      ...(natural.width >= natural.height ? { resizeWidth: target.width } : { resizeHeight: target.height }),
      resizeQuality: "high",
    });
    // The bitmap is the truth about the size: engines round the short side differently (research P21).
    const { width, height } = bitmap;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // JPEG has no transparency: without this, a transparent part of a PNG turns black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    return jpeg ? { jpeg, width, height } : null;
  } catch {
    return null;
  } finally {
    bitmap?.close();
    // Frees the pixels at once (iOS limits canvas memory).
    canvas.width = 0;
    canvas.height = 0;
  }
}
