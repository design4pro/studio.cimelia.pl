// Browser only (canvas). The `.client.ts` suffix keeps it out of the server bundle; routes load it
// lazily with `import("~/lib/beading/sample-image.client")`.
import { sampleBeadColor, type ColorSample } from "./color";

/** Long side of the downsampled image the sampler reads (research §6.1 step 1). */
const SAMPLE_SIZE = 200;

/**
 * Samples a bead colour from one of the app's own stored photos. Only a relative `/images/...` URL
 * is accepted: a shop image would taint the canvas, and the `/images` route already checks the owner.
 */
export async function sampleImageColor(src: string): Promise<ColorSample | null> {
  if (!/^\/images\/[^/]/.test(src) || src.includes("..") || src.startsWith("//")) {
    throw new Error("Only stored /images/ photos can be sampled");
  }
  const res = await fetch(src, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Image request failed (HTTP ${res.status})`);
  const bitmap = await createImageBitmap(await res.blob());
  try {
    const scale = Math.min(1, SAMPLE_SIZE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    return sampleBeadColor({ data, width, height });
  } finally {
    bitmap.close();
  }
}
