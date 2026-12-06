import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-shopping";

/**
 * `/designs/:id/shopping` (resource route, no UI): puts the design's Shortfalls on the shopping list (spec #26, ticket
 * #36, ADR 0002). POST with no body → `AddShortfallsResult`: what was added, and the colours that were not, with why.
 * The beads come from the stored design on the server; the request names only the design. `not_found` is a 404.
 * Bead Mode sends it from the bead list's button (`ShoppingActions`).
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
  try {
    return Response.json(await inventory(getDb(), user.id).shopping.addShortfalls(params.id));
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}
