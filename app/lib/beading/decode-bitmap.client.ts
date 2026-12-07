// Browser only (Image, createImageBitmap): the one decode behind Photo to pattern and the Reference image (spec #60,
// decisions 13 and U2).
import { uploadSize } from "./reference-image";

/** The picture's size as the browser shows it, its stored rotation applied. */
function shownSize(file: Blob): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  return new Promise<{ width: number; height: number }>((resolve, reject) => {
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("The picture cannot be opened"));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/**
 * `file` as an upright bitmap in sRGB, transparency kept, the long side at most 1024 px. Rejects when this browser
 * cannot open the file (HEIC outside Safari, a damaged file, not a picture). The caller closes the bitmap, and reads its
 * size from it: engines round the short side differently (research P21).
 */
export async function decodeBitmap(file: Blob): Promise<ImageBitmap> {
  const shown = await shownSize(file);
  const target = uploadSize(shown);
  // Only the long side is named, so the browser keeps the proportions. No imageOrientation and the default colour
  // conversion (research P18–P21, P34, P36).
  return createImageBitmap(file, {
    ...(shown.width >= shown.height ? { resizeWidth: target.width } : { resizeHeight: target.height }),
    resizeQuality: "high",
  });
}
