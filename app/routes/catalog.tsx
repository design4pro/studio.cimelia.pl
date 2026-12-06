import { data } from "react-router";
import { CatalogListView } from "~/components/catalog/catalog-list-view";
import { beadFilterSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/catalog";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "catalog") }];

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = beadFilterSchema.safeParse(params);
  const filter = parsed.success ? parsed.data : beadFilterSchema.parse({});
  const inv = inventory(getDb(), user.id);
  const [{ beads, total }, { brands, sizes, archivedCount }] = await Promise.all([inv.beads.search(filter), inv.beads.facets()]);
  return { beads, total, facets: { brands, sizes }, archivedCount, limit: filter.limit };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const form = await request.formData();
  const id = form.get("id");
  if (form.get("intent") !== "addToStock" || typeof id !== "string" || !id) {
    return data({ error: "invalid" }, { status: 400 });
  }
  try {
    const { item, created } = await inventory(getDb(), user.id).beads.addToStock(id);
    return { itemId: item.id, created };
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return data(body, { status });
    }
    throw e;
  }
}

export default function Catalog({ loaderData }: Route.ComponentProps) {
  return <CatalogListView {...loaderData} />;
}
