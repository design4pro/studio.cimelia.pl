import { env } from "cloudflare:workers";
import { MAX_IMAGE_BYTES } from "~/lib/images";
import { ImportError, readCapped, safeFetch } from "./import";

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export class ImageError extends Error {}

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** Detects the image type from its first bytes, or null when the bytes are not a supported image. */
function sniffImageType(bytes: Uint8Array): string | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) return "image/gif";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(b, 8, 12))) return "image/avif";
  return null;
}

function keyFor(userId: string, contentType: string) {
  return `users/${userId}/${crypto.randomUUID()}.${EXT[contentType]}`;
}

/**
 * Stores an image in R2 and returns its key. The type is taken from the bytes, not from
 * what the client or shop claims; anything that is not a PNG, JPEG, GIF, WebP or AVIF is refused.
 */
export async function storeImage(userId: string, body: ArrayBuffer | Uint8Array) {
  const bytes = body instanceof Uint8Array ? body : new Uint8Array(body);
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new ImageError("Image is too large");
  const contentType = sniffImageType(bytes);
  if (!contentType) throw new ImageError("Unsupported image type");
  const key = keyFor(userId, contentType);
  await env.IMAGES.put(key, bytes, { httpMetadata: { contentType, cacheControl: "private, max-age=31536000, immutable" } });
  return key;
}

/** Copies an image from a shop into R2 so the inventory doesn't depend on the shop. Any failure is an ImageError. */
export async function storeRemoteImage(userId: string, url: string) {
  let bytes: Uint8Array;
  // One deadline for the whole download: redirects, headers and the body read.
  const signal = AbortSignal.timeout(10_000);
  try {
    const { response: res } = await safeFetch(url, { signal, headers: { Accept: "image/*" } });
    if (!res.ok) {
      await res.body?.cancel();
      throw new ImageError(`Image download failed (HTTP ${res.status})`);
    }
    bytes = await readCapped(res, MAX_IMAGE_BYTES, signal);
  } catch (e) {
    if (e instanceof ImageError) throw e;
    if (signal.aborted) throw new ImageError("Image download failed");
    if (e instanceof ImportError) {
      throw new ImageError(e.code === "too_large" ? "Image is too large" : "Image URL not allowed");
    }
    throw new ImageError("Image download failed");
  }
  return storeImage(userId, bytes);
}

/**
 * Copies one of the user's stored images to a new key (same content type) and returns that key,
 * so two rows never share an image and deleting one never removes the other's photo.
 * Reads R2 only; it never fetches a URL. A key outside the user's prefix or a missing object is an ImageError.
 */
export async function copyImage(userId: string, key: string) {
  if (!ownsImage(userId, key)) throw new ImageError("Image not found");
  const object = await env.IMAGES.get(key);
  if (!object) throw new ImageError("Image not found");
  const contentType = object.httpMetadata?.contentType ?? "";
  if (!EXT[contentType]) {
    await object.body.cancel();
    throw new ImageError("Unsupported image type");
  }
  const bytes = new Uint8Array(await object.arrayBuffer());
  const copy = keyFor(userId, contentType);
  await env.IMAGES.put(copy, bytes, { httpMetadata: { contentType, cacheControl: "private, max-age=31536000, immutable" } });
  return copy;
}

/** Deletes an image, but only one under the user's own prefix. Other keys and a null key are a no-op. */
export async function deleteImage(userId: string, key: string | null | undefined) {
  if (key && ownsImage(userId, key)) await env.IMAGES.delete(key);
}

/** The photo operations of one user, bound to their id. Inventory modules take this, so tests can fake it. */
export type ImageStore = {
  /** Stores the bytes (type sniffed, size capped) and returns the new key. Refusals are an ImageError. */
  store(body: ArrayBuffer | Uint8Array): Promise<string>;
  /** Downloads a shop image into R2 and returns its key. Any failure is an ImageError. */
  storeRemote(url: string): Promise<string>;
  /** Copies one of the user's images to a new key. A foreign or missing key is an ImageError. */
  copy(key: string): Promise<string>;
  /** Deletes one of the user's images. A foreign key, a null key or a missing object is a no-op. */
  delete(key: string | null | undefined): Promise<void>;
};

export function images(userId: string): ImageStore {
  return {
    store: (body) => storeImage(userId, body),
    storeRemote: (url) => storeRemoteImage(userId, url),
    copy: (key) => copyImage(userId, key),
    delete: (key) => deleteImage(userId, key),
  };
}

export function ownsImage(userId: string, key: string) {
  return key.startsWith(`users/${userId}/`) && !key.includes("..");
}

/** The whole image route: ownership check, R2 read, headers. 404 for no session, a foreign key or a missing object. */
export async function serveImage(userId: string | null, key: string): Promise<Response> {
  const notFound = () => new Response("Not found", { status: 404, headers: imageResponseHeaders() });
  if (!userId || !ownsImage(userId, key)) return notFound();
  const object = await env.IMAGES.get(key);
  if (!object) return notFound();
  const headers = new Headers(imageResponseHeaders());
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "private, max-age=31536000, immutable");
  return new Response(object.body, { headers });
}

/** Headers for serving a stored image: never sniffed or rendered as a document. */
export function imageResponseHeaders(): HeadersInit {
  return {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
}

export const imageUrl = (key: string | null | undefined) => (key ? `/images/${key}` : null);
export { MAX_IMAGE_BYTES };
