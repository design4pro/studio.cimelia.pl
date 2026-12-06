import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { jsonAction } from "~/server/json-action";

/**
 * `/designs/:id/shopping` (resource route, no UI): puts the design's Shortfalls on the shopping list (spec #26, ticket
 * #36, ADR 0002). POST, `application/json` (`{}`; the body is not read) → `AddShortfallsResult`: what was added, and the
 * colours that were not, with why. The beads come from the stored design on the server; the request names only the
 * design. `not_found` is a 404, another content type 415, another method 405 (`jsonAction`).
 * Bead Mode sends it from the bead list's button (`ShoppingActions`).
 */
export const action = jsonAction(({ userId, params }) => inventory(getDb(), userId).shopping.addShortfalls(params.id));
