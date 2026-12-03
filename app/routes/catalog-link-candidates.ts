import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/catalog-link-candidates";

/**
 * GET /catalog/link-candidates?q= (resource route, no UI): the signed-in user's active items that have
 * no catalog bead yet, for the "Link existing item" combobox on `/catalog/:id`.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return inventory(getDb(), user.id).beads.linkCandidates(q.slice(0, 200));
}
