import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { jsonAction } from "~/server/json-action";

/**
 * `/designs/:id/deduction` (resource route, no UI): "Subtract from stock" in Bead Mode (spec #26, ticket #34, ADR 0001).
 * - POST, `application/json` (`{}`; the body is not read): `designs.deductStock` → `{ deduction: { createdAt, lines } }`.
 *   `conflict` 409 (the design already has a Deduction), `not_found` 404, `invalid` 400 (nothing would be subtracted),
 *   `limit` 409 (the cap on stock movements, issue #229).
 *   Another content type 415 and another method 405, both before anything is touched (`jsonAction`).
 * Its own route, apart from `deduction/undo`: each action has one verb and one status table. A write from another
 * origin is refused by the Worker's origin check before it gets here (`app/server/origin-check.ts`).
 */
export const action = jsonAction(async ({ userId, params }) => {
  const { createdAt, lines } = await inventory(getDb(), userId).designs.deductStock(params.id);
  return { deduction: { createdAt, lines } };
});
