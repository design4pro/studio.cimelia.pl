import { DEFAULT_BODY_LIMIT } from "~/server/body-limit";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { jsonAction, readJsonBody } from "~/server/json-action";

/**
 * `POST /stamps/:id` (resource route, no UI; issue #254), `application/json`, for the signed-in user's own Stamp:
 * - `{ intent: "rename", name }` → `{ stamp }`
 * - `{ intent: "delete" }` → `{ ok: true }`
 * Another user's Stamp is `not_found` (404), like one that is gone.
 */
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
