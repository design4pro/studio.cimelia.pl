import type { StampCreateInput, StampMatchInput } from "~/lib/schemas";
import { DEFAULT_BODY_LIMIT } from "~/server/body-limit";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { jsonAction, readJsonBody } from "~/server/json-action";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/stamps";

/**
 * `/stamps` (resource route, no UI; issue #254). The user is the signed-in one (`requireUser`, `jsonAction`), never
 * one the request names; signed out is a redirect to /login.
 * - GET `?stitch=&drop=` → `{ stamps }`: the Stamps usable on such a Design, newest first.
 * - POST, `application/json` (stampCreateSchema) → `{ stamp }`. 415 for another content type, 400 `invalid`,
 *   409 `limit` at the cap, 413 over the default body limit.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const query = new URL(request.url).searchParams;
  // Unchecked here on purpose: the service parses it with stampMatchSchema.
  const match = { stitch: query.get("stitch"), drop: Number(query.get("drop")) } as StampMatchInput;
  try {
    return Response.json({ stamps: await inventory(getDb(), user.id).stamps.list(match) });
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}

export const action = jsonAction(async ({ userId, request }) => {
  const body = await readJsonBody(request, DEFAULT_BODY_LIMIT);
  // Unchecked here on purpose: the service parses it with stampCreateSchema, and drops every key it does not list.
  return { stamp: await inventory(getDb(), userId).stamps.create(body as StampCreateInput) };
});
