import { DESIGN_FILE_MAX_BYTES } from "~/lib/design-file-limit";
import { DESIGN_SAVE_MAX_BYTES } from "~/lib/design-save-limit";
import { STOCK_IMPORT_MAX_BYTES } from "~/lib/stock-import";
import { MAX_IMAGE_BYTES } from "./images";

/** Cap for every request body, except the photo uploads (see UPLOAD_ROUTES). */
export const DEFAULT_BODY_LIMIT = 64 * 1024;
/** A POST that takes a photo: the image cap plus room for boundaries and the other fields. */
export const IMAGE_BODY_LIMIT = MAX_IMAGE_BYTES + DEFAULT_BODY_LIMIT;

/** The one route that takes a Design file: POST /designs/import. */
const DESIGN_IMPORT_PATH = "/designs/import";
/** The Stock import list, a plain fetch: POST /stock-import. */
const STOCK_IMPORT_PATH = "/stock-import";
/** The editor's autosave, a plain fetch: POST /designs/:id/save. */
const DESIGN_SAVE_PATH = /^\/designs\/[^/]+\/save$/;
/** The Reference image upload, a plain fetch: POST /designs/:id/reference-image. */
const REFERENCE_IMAGE_PATH = /^\/designs\/[^/]+\/reference-image$/;

/**
 * Routes `/<prefix>/:id` whose POST may carry a photo. `reserved` lists the static sibling routes
 * (`/items/new`, `/catalog/new`, ...) that keep the default cap. A new static POST route under one of
 * these prefixes must be added to its `reserved` list, or it gets the image cap by mistake.
 */
const UPLOAD_ROUTES: { prefix: string; reserved: string[] }[] = [
  { prefix: "items", reserved: ["new"] },
  { prefix: "catalog", reserved: ["new", "link-candidates"] },
];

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

/**
 * The body cap for a request: the image cap for POST /items/:id and /catalog/:id (not their static siblings) and for
 * POST /designs/:id/reference-image, the Design file cap for POST /designs/import, 256 KiB for POST /designs/:id/save
 * and for POST /stock-import, 64 KB otherwise. The three design routes and /stock-import match exactly: another casing
 * or suffix keeps the default, which is safe.
 */
export function bodyLimitFor(method: string, pathname: string) {
  if (method !== "POST") return DEFAULT_BODY_LIMIT;
  if (pathname === DESIGN_IMPORT_PATH) return DESIGN_FILE_MAX_BYTES;
  if (pathname === STOCK_IMPORT_PATH) return STOCK_IMPORT_MAX_BYTES;
  if (DESIGN_SAVE_PATH.test(pathname)) return DESIGN_SAVE_MAX_BYTES;
  if (REFERENCE_IMAGE_PATH.test(pathname)) return IMAGE_BODY_LIMIT;
  const match = /^\/([^/]+)\/([^/]+)$/.exec(routePath(pathname));
  if (!match) return DEFAULT_BODY_LIMIT;
  const route = UPLOAD_ROUTES.find((r) => r.prefix === match[1]);
  // React Router matches paths case-insensitively and decodes segments, so `/items/NEW` is item-new.
  if (!route || route.reserved.includes(decodeSegment(match[2]).toLowerCase())) return DEFAULT_BODY_LIMIT;
  return IMAGE_BODY_LIMIT;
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
