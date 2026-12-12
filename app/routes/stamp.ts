import { DEFAULT_BODY_LIMIT } from "~/server/body-limit";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { jsonAction, readJsonBody } from "~/server/json-action";
import { toPickerBead } from "~/server/picker-bead";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/stamp";

/**
 * `/stamps/:id` (resource route, no UI; issues #254, #255), for the signed-in user's own Stamp:
 * - GET → `{ stamp, beads }`: the Stamp to place, and the Beads of its colours as the bead picker shows them.
 * - POST, `application/json`: `{ intent: "rename", name }` → `{ stamp }`; `{ intent: "delete" }` → `{ ok: true }`.
 * Another user's Stamp is `not_found` (404), like one that is gone.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  try {
    const { stamp, beads } = await inventory(getDb(), user.id).stamps.get(params.id);
    return Response.json({ stamp, beads: beads.map(toPickerBead) });
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}

export const action = jsonAction(async ({ userId, request, params }) => {
  const { intent, name } = ((await readJsonBody(request, DEFAULT_BODY_LIMIT)) ?? {}) as { intent?: unknown; name?: string };
  const { stamps } = inventory(getDb(), userId);
  if (intent === "rename") return { stamp: await stamps.rename(params.id, { name: name as string }) };
  if (intent === "delete") {
    await stamps.remove(params.id);
    return { ok: true };
  }
  throw Response.json({ error: "invalid" }, { status: 400 });
});
