import { fileSlug } from "~/lib/file-slug";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-export";

/**
 * `/designs/:id/export` (resource route, no UI): the Design file of the saved design (spec #42, ticket #46, ADR 0011).
 * GET → the compact JSON file as an attachment named `<slug>.cimelia.json` (`fileSlug`: plain ASCII, so the quoted
 * name needs no escaping). The editor flushes its autosave first, so the file is what the user sees. `not_found` is a
 * 404 with a JSON error and no attachment header; signed out is a redirect to /login. Another method is a 405 (no action).
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  try {
    const file = await inventory(getDb(), user.id).designs.exportDesign(params.id);
    return new Response(JSON.stringify(file), {
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="${fileSlug(file.name)}.cimelia.json"`,
        // A copy of a user's pattern: never kept by a shared cache.
        "cache-control": "private, no-store",
        // The file is user text: a browser must not guess another type for it (as app/server/images.ts does for photos).
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return Response.json(body, { status });
    }
    throw e;
  }
}
