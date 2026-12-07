// Browser only (canvas). The re-encoding of a Reference image before upload (spec #60 decision U2; research
// docs/research/2026-12-07-phase-3b-browser-runtime.md §3: one decode, no full-size canvas).
import { decodeBitmap } from "./decode-bitmap.client";

const JPEG_QUALITY = 0.85;

/**
 * `file` as an upright JPEG of at most 1024 px: a new encoding, so it carries no EXIF or GPS. `width` and `height` are
 * its pixels. Null when this browser cannot open the file (HEIC outside Safari, a damaged file, not a picture).
 */
export async function toReferenceJpeg(file: Blob): Promise<{ jpeg: Blob; width: number; height: number } | null> {
  const canvas = document.createElement("canvas");
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await decodeBitmap(file);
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
