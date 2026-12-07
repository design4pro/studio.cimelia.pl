// Browser only (canvas, Web Worker). The `.client.ts` suffix keeps it out of the server bundle; load it with
// `import("~/lib/beading/photo-pattern.client")` and call it from an event handler or an effect.
import type { CandidateBead, PatternInput, PhotoPattern } from "./photo-pattern";
import type { PatternReply } from "./photo-pattern.worker";

/** The long side a photo is decoded to (spec #60). Rotating, flipping and cropping work on this copy. */
const MAX_PHOTO_SIDE = 1024;

/** The browser cannot open the file: it is damaged, or in a format it does not decode (HEIC outside Safari). */
export class PhotoDecodeError extends Error {
  constructor(cause: unknown) {
    super("The photo could not be decoded", { cause });
    this.name = "PhotoDecodeError";
  }
}

/** The photo's size as it is shown, EXIF orientation applied. */
function shownSize(file: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("The image did not load"));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/**
 * The photo as RGBA pixels: upright, in sRGB, transparency kept, the long side at most 1024 px.
 * Throws PhotoDecodeError when the browser cannot open it.
 */
export async function decodePhoto(file: Blob): Promise<ImageData> {
  let bitmap: ImageBitmap;
  try {
    const { width, height } = await shownSize(file);
    const side = Math.min(MAX_PHOTO_SIDE, Math.max(width, height));
    // One side given, the other follows. No imageOrientation and the default colour conversion (research P18–P21, P34, P36).
    bitmap = await createImageBitmap(file, {
      ...(width >= height ? { resizeWidth: side } : { resizeHeight: side }),
      resizeQuality: "high",
    });
  } catch (error) {
    throw new PhotoDecodeError(error);
  }
  const canvas = document.createElement("canvas");
  try {
    // The bitmap's size is the truth: engines round the other side differently.
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("No 2D canvas context");
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
    // iOS counts canvas memory until the canvas is emptied.
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * `photoToPattern` in a module worker, so the page stays responsive: one worker per run, ended with it. The input
 * is copied, so the same photo can be used again; the palette comes back as copies of the candidates.
 */
export function runPhotoToPattern<B extends CandidateBead>(input: PatternInput<B>): Promise<PhotoPattern<B>> {
  return new Promise((resolve, reject) => {
    // Keep this exact form, inside a function: Vite builds the worker from it, and the server bundle would leave
    // it untransformed (research P27, P29).
    const worker = new Worker(new URL("./photo-pattern.worker.ts", import.meta.url), { type: "module" });
    const fail = (message: string) => {
      worker.terminate();
      reject(new Error(message));
    };
    worker.onmessage = (event: MessageEvent<PatternReply>) => {
      const reply = event.data;
      if (!reply.ok) return fail(reply.message);
      worker.terminate();
      resolve(reply.pattern as PhotoPattern<B>);
    };
    worker.onerror = (event) => fail(event.message || "The pattern worker failed");
    worker.onmessageerror = () => fail("The pattern worker's reply could not be read");
    worker.postMessage(input);
  });
}
