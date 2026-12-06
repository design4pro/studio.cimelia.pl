import type { DesignTrackerInput } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { jsonAction, readJsonBody } from "~/server/json-action";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-tracker";

/**
 * `/designs/:id/tracker` (resource route, no UI): Bead Mode Progress (spec #26, ticket #30, ADR 0003). Bead Mode sends
 * a plain `fetch`, not a fetcher, so a save never reloads the page's loaders. Its own route, never `designs/:id/save`:
 * Progress has no revision check (last write wins) and does not touch the design's revision.
 * - POST: JSON body (designTrackerSchema) → `{ progress }`, what was stored (clamped and defaulted by the reducer).
 *   415 unless `application/json` (the cross-site guard, `jsonAction`), 413 over TRACKER_BODY_LIMIT, broken JSON
 *   or a refused Progress 400, `not_found` 404, `conflict` 409 (the design was resized while the Progress was checked).
 * - GET: `{ progress }`, the saved Progress or null; Bead Mode reads it when its tab regains focus.
 */

/** The most this action reads. A Progress is a few hundred bytes (its longest part is a 334-character mask). */
export const TRACKER_BODY_LIMIT = 16 * 1024;

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  try {
    const progress = await inventory(getDb(), user.id).designs.tracker(params.id);
    return Response.json({ progress });
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}

export const action = jsonAction(async ({ userId, request, params }) => {
  const body = await readJsonBody(request, TRACKER_BODY_LIMIT);
  // Unchecked here on purpose: the service parses it with designTrackerSchema first, and drops every key it does not list.
  const progress = await inventory(getDb(), userId).designs.saveTracker(params.id, body as DesignTrackerInput);
  return { progress };
});
