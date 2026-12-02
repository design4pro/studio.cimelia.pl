import { MAX_IMAGE_BYTES } from "./images";

/** Cap for every request body, except the item image upload. */
export const DEFAULT_BODY_LIMIT = 64 * 1024;
/** POST /items/:id takes a photo: the image cap plus room for boundaries and the other fields. */
export const ITEM_BODY_LIMIT = MAX_IMAGE_BYTES + DEFAULT_BODY_LIMIT;

/**
 * Strips the React Router single-fetch suffix (`/x.data`, `/x/_.data`) and a trailing slash,
 * so `/items/abc`, `/items/abc/` and `/items/abc.data` all name the same route.
 */
function routePath(pathname: string) {
  let p = pathname.endsWith("/_.data") ? pathname.slice(0, -"_.data".length) : pathname.replace(/\.data$/, "");
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

function decodeSegment(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The body cap for a request: the image cap for POST /items/:id (not /items/new), 64 KB otherwise. */
export function bodyLimitFor(method: string, pathname: string) {
  if (method !== "POST") return DEFAULT_BODY_LIMIT;
  const match = /^\/items\/([^/]+)$/.exec(routePath(pathname));
  // React Router matches paths case-insensitively and decodes segments, so `/items/NEW` is item-new.
  if (!match || decodeSegment(match[1]).toLowerCase() === "new") return DEFAULT_BODY_LIMIT;
  return ITEM_BODY_LIMIT;
}

const refuse = (status: number, text: string) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/**
 * Checks a request's declared body size before anything reads the body. Returns a refusal
 * (400 bad Content-Length, 411 body without Content-Length, 413 over the cap) or null to go on.
 * GET and HEAD are exempt; a request with no body and no Content-Length passes.
 */
export function checkBodySize(request: Request, pathname: string): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return null;
  const header = request.headers.get("content-length");
  if (header === null) {
    return request.body === null ? null : refuse(411, "Length Required");
  }
  const value = header.trim();
  if (!/^\d+$/.test(value)) return refuse(400, "Bad Request");
  if (Number(value) > bodyLimitFor(method, pathname)) return refuse(413, "Payload Too Large");
  return null;
}
