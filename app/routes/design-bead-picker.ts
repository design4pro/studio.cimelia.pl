import type { PickerBead } from "~/components/designer/types";
import { beadFilterSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-bead-picker";

/**
 * GET /designs/bead-picker?q=&size=&showArchived= (resource route, no UI): the signed-in user's catalog
 * beads for the editor's "Add bead" dialog, at most 40, trimmed to what the picker shows (plan §3.12).
 * The dialog calls it with `useFetcher().load`, so the editor's loaders do not run again.
 */
export async function loader({ request, context }: Route.LoaderArgs): Promise<PickerBead[]> {
  const user = requireUser(context);
  const params = new URL(request.url).searchParams;
  const parsed = beadFilterSchema.safeParse({
    q: params.get("q") ?? undefined,
    sizeLabel: params.get("size") ?? undefined,
    showArchived: params.get("showArchived") ?? undefined,
    limit: 40,
  });
  if (!parsed.success) return [];
  const { beads } = await inventory(getDb(), user.id).beads.search(parsed.data);
  return beads.map((b) => ({
    id: b.id,
    name: b.name,
    code: b.manufacturerCode,
    colorHex: b.colorHex,
    imageKey: b.imageKey,
    sizeLabel: b.sizeLabel,
    archived: b.archivedAt != null,
    beadsPerGram: b.geometry.beadsPerGram,
    stock: b.stock,
    geometry: b.geometry,
  }));
}
