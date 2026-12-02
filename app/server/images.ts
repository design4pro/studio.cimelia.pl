import { env } from "cloudflare:workers";
import { assertImportableUrl } from "./import";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export class ImageError extends Error {}

function keyFor(userId: string, contentType: string) {
  return `users/${userId}/${crypto.randomUUID()}.${EXT[contentType] ?? "bin"}`;
}

/** Stores an uploaded image in R2 and returns its key. */
export async function storeImage(userId: string, body: ArrayBuffer | ReadableStream, contentType: string) {
  if (!EXT[contentType]) throw new ImageError("Unsupported image type");
  const key = keyFor(userId, contentType);
  await env.IMAGES.put(key, body, { httpMetadata: { contentType, cacheControl: "private, max-age=31536000, immutable" } });
  return key;
}

/** Copies an image from a shop into R2 so the inventory doesn't depend on the shop. */
export async function storeRemoteImage(userId: string, url: string) {
  try {
    assertImportableUrl(url);
  } catch {
    throw new ImageError("Image URL not allowed");
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { Accept: "image/*" } });
  if (!res.ok) throw new ImageError(`Image download failed (HTTP ${res.status})`);
  const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_IMAGE_BYTES) throw new ImageError("Image is too large");
  return storeImage(userId, buf, contentType);
}

export async function deleteImage(key: string | null | undefined) {
  if (key) await env.IMAGES.delete(key);
}

export function ownsImage(userId: string, key: string) {
  return key.startsWith(`users/${userId}/`) && !key.includes("..");
}

export const imageUrl = (key: string | null | undefined) => (key ? `/images/${key}` : null);
export { MAX_IMAGE_BYTES };
