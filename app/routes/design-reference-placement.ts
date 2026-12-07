import type { ReferenceSettings } from "~/lib/beading/reference-image";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { jsonAction, readJsonBody } from "~/server/json-action";

/**
 * `/designs/:id/reference-image/placement` (resource route, no UI; spec #60 decision 10, ticket #65): where the
 * Reference image lies, how faded it is and whether it is locked. The editor sends a plain `fetch`, debounced, so a
 * save never reloads the page's loaders. Its own route, never `designs/:id/save`: no revision check (last write wins),
 * and the design's revision is not touched.
 * - POST: JSON body (referenceSettingsSchema) → `{ ok: true }`; the service clamps each number.
 *   415 unless `application/json` (the cross-site guard, `jsonAction`), 413 over PLACEMENT_BODY_LIMIT, broken JSON
 *   or a refused body 400, `not_found` 404 (not the user's design, or one with no Reference image).
 */

/** The most this action reads. The five settings are about a hundred bytes. */
const PLACEMENT_BODY_LIMIT = 4 * 1024;

export const action = jsonAction(async ({ userId, request, params }) => {
  const body = await readJsonBody(request, PLACEMENT_BODY_LIMIT);
  // Unchecked here on purpose: the service parses it with referenceSettingsSchema first, and drops every other key.
  await inventory(getDb(), userId).designs.placeReferenceImage(params.id, body as ReferenceSettings);
  return { ok: true };
});
