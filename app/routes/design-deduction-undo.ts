import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { jsonAction } from "~/server/json-action";

/**
 * `/designs/:id/deduction/undo` (resource route, no UI): "Undo" of a Deduction in Bead Mode (spec #26, ticket #34, ADR 0001).
 * - POST, `application/json` (`{}`; the body is not read): `designs.undoDeduction` → `{ ok: true }`. `not_found` 404
 *   (unknown design, or no Deduction to undo), `limit` 409 (the cap on stock movements, issue #229), another content type
 *   415, another method 405. Undo never refuses for the stock: it only adds.
 * A write from another origin is refused by the Worker's origin check before it gets here (`app/server/origin-check.ts`).
 */
export const action = jsonAction(async ({ userId, params }) => {
  await inventory(getDb(), userId).designs.undoDeduction(params.id);
  return { ok: true };
});
