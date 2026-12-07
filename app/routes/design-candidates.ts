import type { PickerBead } from "~/components/designer/types";
import { beadFilterSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { toPickerBead } from "~/server/picker-bead";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-candidates";

/** What `/designs/:id/candidates` answers with. */
export type CandidateBeads = { beads: PickerBead[] };

/**
 * `GET /designs/:id/candidates?inStock=1` (resource route, no UI): the Bead source of a Design for Photo to pattern
 * (spec #60, ticket #62). `{ beads }`: every candidate, by name, with no page cap; `inStock=1` (or `true`) keeps those
 * In stock. An empty list is a 200. A design that is not the user's is a 404 `{ error: "not_found" }`; signed out is a
 * redirect to /login.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const { inStock } = beadFilterSchema.pick({ inStock: true }).parse({
    inStock: new URL(request.url).searchParams.get("inStock"),
  });
  const { designs, beads } = inventory(getDb(), user.id);
  const design = await designs.get(params.id);
  if (!design) {
    const { status, body } = toHttp(new InventoryError("not_found", "Design not found"));
    return Response.json(body, { status });
  }
  const found = await beads.candidates(design, { inStockOnly: inStock });
  return Response.json({ beads: found.map(toPickerBead) } satisfies CandidateBeads);
}
