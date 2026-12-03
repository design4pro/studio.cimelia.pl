import type { DesignSaveInput } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-save";

/**
 * `/designs/:id/save` (resource route, no UI; plan §3.12). The editor's autosave sends a plain `fetch`,
 * not a fetcher, so a save never reloads the page's loaders.
 * - POST: JSON body (designSaveSchema) → `{ revision, updatedAt }`. 415 unless `application/json` (the
 *   cross-site guard: a JSON POST from another origin needs a CORS preflight, which this app never grants
 *   outside /mcp and /.well-known). 413 over SAVE_BODY_LIMIT. Broken JSON or invalid input 400, `conflict` 409,
 *   `not_found` 404.
 * - GET: `{ revision }`, for "Keep mine".
 */

/**
 * The most this action reads. The largest valid save is about 48 KB (plan 2b, B14), and the Worker entry
 * already refuses bodies over 64 KB (`app/server/body-limit.ts`); this bound holds even if that check moves.
 */
export const SAVE_BODY_LIMIT = 256 * 1024;

const tooLarge = () => Response.json({ error: "too_large" }, { status: 413 });

/** The body as text, or null when it is over `limit` bytes. Reads chunk by chunk and stops past the limit. */
async function readBounded(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const revision = await inventory(getDb(), user.id).designs.revision(params.id);
  if (!revision) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ revision });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return Response.json({ error: "unsupported_media_type" }, { status: 415 });
  const declared = Number(request.headers.get("content-length"));
  if (declared > SAVE_BODY_LIMIT) return tooLarge();
  let body: unknown;
  try {
    const text = await readBounded(request, SAVE_BODY_LIMIT);
    if (text === null) return tooLarge();
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  try {
    // Unchecked here on purpose: the service parses it with designSaveSchema first, and drops every key it does not list.
    const { revision, updatedAt } = await inventory(getDb(), user.id).designs.save(params.id, body as DesignSaveInput);
    return Response.json({ revision, updatedAt });
  } catch (e) {
    if (e instanceof InventoryError) {
      const status = e.code === "not_found" ? 404 : e.code === "conflict" ? 409 : 400;
      return Response.json(e.field ? { error: e.code, field: e.field } : { error: e.code }, { status });
    }
    throw e;
  }
}
