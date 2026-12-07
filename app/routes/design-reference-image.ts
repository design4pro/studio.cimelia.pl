import { formInput } from "~/lib/form-input";
import { formObject } from "~/lib/format";
import { referencePlacementSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { ImageError, MAX_IMAGE_BYTES } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-reference-image";

/**
 * `/designs/:id/reference-image` (resource route, no UI; spec #60 decision U2, ticket #61). The editor calls it with a
 * plain `fetch`: a fetcher would post to the `.data` path, which keeps the 64 KB body cap.
 * - POST, multipart: `image` (the browser's JPEG) and its first placement `x`, `y`, `scale`. Sets or replaces.
 * - DELETE: removes.
 * - 200 `{ ok: true }`; 413 `too_large` over the image cap; 400 `not_image` for bytes that are no supported image, 400
 *   `invalid` for a missing file or placement; 404 for a design that is not the user's.
 * A write from another origin never gets here (`origin-check`).
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  if (request.method !== "POST" && request.method !== "DELETE") {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST, DELETE" } });
  }
  const designs = inventory(getDb(), user.id).designs;
  try {
    if (request.method === "DELETE") {
      await designs.removeReferenceImage(params.id);
    } else {
      const form = await request.formData().catch(() => null);
      const file = form?.get("image");
      if (!form || !(file instanceof File)) return Response.json({ error: "invalid" }, { status: 400 });
      if (file.size > MAX_IMAGE_BYTES) return Response.json({ error: "too_large" }, { status: 413 });
      const placement = formInput(referencePlacementSchema, formObject(form));
      await designs.setReferenceImage(params.id, await file.arrayBuffer(), placement);
    }
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof ImageError) return Response.json({ error: "not_image" }, { status: 400 });
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}
