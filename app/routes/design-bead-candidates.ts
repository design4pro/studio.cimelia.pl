import { z } from "zod";
import { DESIGN_BEAD_KEYS, DESIGN_BEADS } from "~/lib/beading/sizing";
import { beadFilterSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { toPickerBead } from "~/server/picker-bead";
import { requireUser } from "~/server/session";
import type { CandidateBeads } from "./design-candidates";
import type { Route } from "./+types/design-bead-candidates";

const querySchema = beadFilterSchema.pick({ inStock: true }).extend({ bead: z.enum(DESIGN_BEAD_KEYS) });

/**
 * `GET /designs/candidates?bead=cyl-11&inStock=1` (resource route, no UI): the Bead source of a Design that does not
 * exist yet, for Photo to pattern on /designs/new (spec #60, ticket #67). Like `/designs/:id/candidates`, with the size
 * and shape taken from a design bead key: `{ beads }`, an empty list a 200. A key that is not one of DESIGN_BEADS is a
 * 400 `{ error: "invalid" }`; signed out is a redirect to /login.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const search = new URL(request.url).searchParams;
  const query = querySchema.safeParse({ bead: search.get("bead"), inStock: search.get("inStock") });
  if (!query.success) return Response.json({ error: "invalid" }, { status: 400 });
  const { bead, inStock } = query.data;
  const found = await inventory(getDb(), user.id).beads.candidates(DESIGN_BEADS[bead], { inStockOnly: inStock });
  return Response.json({ beads: found.map(toPickerBead) } satisfies CandidateBeads);
}
