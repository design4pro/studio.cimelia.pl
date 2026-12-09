import { DESIGN_FILE_MAX_BYTES } from "~/lib/design-file-limit";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { readBounded } from "~/server/read-bounded";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-import";

/**
 * `POST /designs/import` (resource route, no UI; spec #42, ticket #47). The browser reads the chosen Design file and
 * posts it as compact JSON. Every rule is in `designs.importDesign`; this route only reads the body and maps the
 * answer.
 * - 200 `{ id, unmatched }`: the new Design, and the colours that did not match one of the user's Beads.
 * - 415 unless `application/json` (the cross-site guard: a JSON POST from another origin needs a CORS preflight, which
 *   this app never grants outside /mcp and /.well-known). 413 over the Design file limit (`bodyLimitFor` gives this route that cap
 *   and the Worker entry refuses it first; this bound holds even if that check moves).
 * - 400 for broken JSON, and for a file the service refuses as `invalid` (`{ error, field, message }`: the message
 *   says what is wrong with the file). `limit` 409 like New design.
 * - 413 `{ error: "too_large", field: DESIGN_SIZE_FIELD }`: the Design the file makes would be over the Design size cap
 *   (ADR 0009). The body-size 413 above has no `field`, which is how the browser tells the two apart.
 */

const tooLarge = () => Response.json({ error: "too_large" }, { status: 413 });

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return Response.json({ error: "unsupported_media_type" }, { status: 415 });
  const declared = Number(request.headers.get("content-length"));
  if (declared > DESIGN_FILE_MAX_BYTES) return tooLarge();
  let body: unknown;
  try {
    const text = await readBounded(request, DESIGN_FILE_MAX_BYTES);
    if (text === null) return tooLarge();
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid", message: "This file is not valid JSON" }, { status: 400 });
  }
  try {
    return Response.json(await inventory(getDb(), user.id).designs.importDesign(body));
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(e.code === "invalid" ? { ...body, message: e.message } : body, { status });
    }
    throw e;
  }
}
