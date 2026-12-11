import { env } from "cloudflare:workers";
import { MAX_IMAGE_BYTES } from "~/lib/images";
import { USER_CAPS } from "~/lib/user-caps";
import { ImportError, readCapped, safeFetch } from "./import";
import { capError } from "./inventory/caps";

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

const prefixOf = (userId: string) => `users/${userId}/`;

function keyFor(userId: string, contentType: string) {
  return `${prefixOf(userId)}${crypto.randomUUID()}.${EXT[contentType]}`;
}

/**
 * The per-user cap on images (issue #229), checked before every new object is put: `InventoryError("limit")` at the cap.
 * `replacing`: the key the new image takes the place of, which the caller then deletes. While that object is there the
 * count does not grow, so nothing is refused.
 *
 * Images are counted by listing the user's prefix in R2. They have no table of their own, and counting the keys that
 * Item, Bead and Design rows name would miss an object no row names any more (an edit can clear an Item's `imageKey`
 * and leave the object), so a user could fill the bucket while under the cap.
 */
async function assertImageRoom(userId: string, max: number, replacing?: string | null) {
  if (replacing && ownsImage(userId, replacing) && (await env.IMAGES.head(replacing))) return;
  let stored = 0;
  let cursor: string | undefined;
  do {
    // A list may hold fewer objects than there are, so `truncated` says whether to go on.
    const page = await env.IMAGES.list({ prefix: prefixOf(userId), cursor });
    stored += page.objects.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && stored < max);
  if (stored >= max) throw capError("images", max);
}

/**
 * Stores an image in R2 and returns its key. The type is taken from the bytes, not from
 * what the client or shop claims; anything that is not a PNG, JPEG, GIF, WebP or AVIF is refused.
 */
export async function storeImage(
  userId: string,
  body: ArrayBuffer | Uint8Array,
  { max = USER_CAPS.images, replacing }: { max?: number; replacing?: string | null } = {},
) {
  const bytes = body instanceof Uint8Array ? body : new Uint8Array(body);
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new ImageError("Image is too large");
  const contentType = sniffImageType(bytes);
  if (!contentType) throw new ImageError("Unsupported image type");
  await assertImageRoom(userId, max, replacing);
  const key = keyFor(userId, contentType);
  await env.IMAGES.put(key, bytes, { httpMetadata: { contentType, cacheControl: "private, max-age=31536000, immutable" } });
  return key;
}

/**
 * Copies an image from a shop into R2 so the inventory doesn't depend on the shop. Any failure is an ImageError, except
 * the cap on images (`storeImage`).
 */
export async function storeRemoteImage(userId: string, url: string, max?: number) {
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
  return storeImage(userId, bytes, { max });
}

/**
 * Copies one of the user's stored images to a new key (same content type) and returns that key,
 * so two rows never share an image and deleting one never removes the other's photo.
 * Reads R2 only; it never fetches a URL. A key outside the user's prefix or a missing object is an ImageError; at the
 * cap on images it is refused like `storeImage`.
 */
export async function copyImage(userId: string, key: string, max: number = USER_CAPS.images) {
  if (!ownsImage(userId, key)) throw new ImageError("Image not found");
  const object = await env.IMAGES.get(key);
  if (!object) throw new ImageError("Image not found");
  const contentType = object.httpMetadata?.contentType ?? "";
  if (!EXT[contentType]) {
    await object.body.cancel();
    throw new ImageError("Unsupported image type");
  }
  const bytes = new Uint8Array(await object.arrayBuffer());
  await assertImageRoom(userId, max);
  const copy = keyFor(userId, contentType);
  await env.IMAGES.put(copy, bytes, { httpMetadata: { contentType, cacheControl: "private, max-age=31536000, immutable" } });
  return copy;
}

/** Deletes an image, but only one under the user's own prefix. Other keys and a null key are a no-op. */
export async function deleteImage(userId: string, key: string | null | undefined) {
  if (key && ownsImage(userId, key)) await env.IMAGES.delete(key);
}

/**
 * The photo operations of one user, bound to their id. Inventory modules take this, so tests can fake it. `store`,
 * `storeRemote` and `copy` make a new image, so at the user's cap on images each throws `InventoryError("limit")`.
 */
export type ImageStore = {
  /**
   * Stores the bytes (type sniffed, size capped) and returns the new key. Refusals are an ImageError. `replacing`: the
   * key this image takes the place of, which does not count twice; the caller deletes it.
   */
  store(body: ArrayBuffer | Uint8Array, replacing?: string | null): Promise<string>;
  /** Downloads a shop image into R2 and returns its key. Any failure is an ImageError. */
  storeRemote(url: string): Promise<string>;
  /** Copies one of the user's images to a new key. A foreign or missing key is an ImageError. */
  copy(key: string): Promise<string>;
  /** Deletes one of the user's images. A foreign key, a null key or a missing object is a no-op. */
  delete(key: string | null | undefined): Promise<void>;
};

/** `maxImages`: a smaller cap than `USER_CAPS.images`, for tests. */
export function images(userId: string, maxImages?: number): ImageStore {
  return {
    store: (body, replacing) => storeImage(userId, body, { max: maxImages, replacing }),
    storeRemote: (url) => storeRemoteImage(userId, url, maxImages),
    copy: (key) => copyImage(userId, key, maxImages),
    delete: (key) => deleteImage(userId, key),
  };
}

export function ownsImage(userId: string, key: string) {
  return key.startsWith(prefixOf(userId)) && !key.includes("..");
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
