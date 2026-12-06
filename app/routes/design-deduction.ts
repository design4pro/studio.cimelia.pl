import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-deduction";

/**
 * `/designs/:id/deduction` (resource route, no UI): "Subtract from stock" in Bead Mode (spec #26, ticket #34, ADR 0001).
 * - POST, no body: `designs.deductStock` → `{ deduction: { createdAt, lines } }`. `conflict` 409 (the design already
 *   has a Deduction), `not_found` 404, `invalid` 400 (nothing would be subtracted). Another method 405.
 * Its own route, apart from `deduction/undo`: each action has one verb and one status table. A write from another
 * origin is refused by the Worker's origin check before it gets here (`app/server/origin-check.ts`).
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
  try {
    const { createdAt, lines } = await inventory(getDb(), user.id).designs.deductStock(params.id);
    return Response.json({ deduction: { createdAt, lines } });
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}
