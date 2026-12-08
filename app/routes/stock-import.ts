import { STOCK_IMPORT_MAX_BYTES } from "~/lib/stock-import";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { readBounded } from "~/server/read-bounded";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/stock-import";

/**
 * `POST /stock-import` (resource route, no UI; spec #76, ADR 0007). The browser parses the pasted list or CSV file and
 * posts it as compact JSON with an `intent`. Every rule is in the `stockImport` service; this route only reads the body
 * and maps the answer.
 * - 200 for `intent: "preview"`: `{ rows, counts }`. Nothing is written.
 * - 200 for `intent: "apply"`: `{ changed, created, unmatched }`. The same body; the rows are matched again.
 *   409 `conflict` when the stock changed under the apply, with nothing written.
 * - 415 unless `application/json` (the cross-site guard, as on /designs/import). 413 over 256 KiB (`bodyLimitFor` gives
 *   this route that cap and the Worker entry refuses it first; this bound holds even if that check moves).
 * - 400 for broken JSON, an unknown intent, and rows the service refuses as `invalid`.
 */

const tooLarge = () => Response.json({ error: "too_large" }, { status: 413 });
const invalid = () => Response.json({ error: "invalid" }, { status: 400 });

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return Response.json({ error: "unsupported_media_type" }, { status: 415 });
  const declared = Number(request.headers.get("content-length"));
  if (declared > STOCK_IMPORT_MAX_BYTES) return tooLarge();
  let body: { intent?: unknown } | null;
  try {
    const text = await readBounded(request, STOCK_IMPORT_MAX_BYTES);
    if (text === null) return tooLarge();
    body = JSON.parse(text);
  } catch {
    return invalid();
  }
  const intent = body?.intent;
  if (intent !== "preview" && intent !== "apply") return invalid();
  try {
    return Response.json(await inventory(getDb(), user.id).stockImport[intent](body));
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}
