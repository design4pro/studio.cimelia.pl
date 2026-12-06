import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-deduction-undo";

/**
 * `/designs/:id/deduction/undo` (resource route, no UI): "Undo" of a Deduction in Bead Mode (spec #26, ticket #34, ADR 0001).
 * - POST, no body: `designs.undoDeduction` → `{ ok: true }`. `not_found` 404 (unknown design, or no Deduction to undo),
 *   another method 405. Undo never refuses for the stock: it only adds.
 * A write from another origin is refused by the Worker's origin check before it gets here (`app/server/origin-check.ts`).
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
  try {
    await inventory(getDb(), user.id).designs.undoDeduction(params.id);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}
