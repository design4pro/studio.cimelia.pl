import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { CatalogListView } from "~/components/catalog/catalog-list-view";
import { mockCatalogList } from "~/components/catalog/mock-data";
import type { Route } from "./+types/catalog";

export const meta: Route.MetaFunction = () => [{ title: "Catalog · Cimelia" }];

// TODO(implementer, plan §3.8): add `loader` (beadFilterSchema → beads.search + beads.facets, plus `limit`
// and `archivedCount`) and `action` (intent addToStock → { itemId, created }), then render
// <CatalogListView {...loaderData} /> and delete the mock.
export default function Catalog() {
  const [params] = useSearchParams();
  const data = useMemo(() => mockCatalogList(params), [params]);
  return <CatalogListView {...data} />;
}
