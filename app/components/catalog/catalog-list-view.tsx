import { DownloadIcon, PencilLineIcon, SwatchBookIcon, XIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigation } from "react-router";
import { PageHeader } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { cn } from "~/lib/utils";
import { BeadCard } from "./bead-card";
import { BeadTable } from "./bead-table";
import { CatalogToolbar, useCatalogParams } from "./catalog-toolbar";
import type { BeadListItem, CatalogFacets } from "./types";

export type CatalogListViewProps = {
  beads: BeadListItem[];
  total: number;
  facets: CatalogFacets;
  /** Current page size; "Show more" raises it by 60 up to 200. */
  limit: number;
  /**
   * How many archived beads the user has. Keeps the toolbar (and "Show archived") on screen when every bead
   * is archived, instead of the "catalog is empty" state. Not in `beads.search` yet: see the return note.
   */
  archivedCount?: number;
};

/** `/catalog`. Pass the loader result straight in: `{ total, beads }` from `beads.search`, `facets`, and `limit`. */
export function CatalogListView({ beads, total, facets, limit, archivedCount = 0 }: CatalogListViewProps) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { view, hasFilters, update, clearHref } = useCatalogParams();
  // Navigation within the list keeps the old results on screen, dimmed.
  const busy = navigation.state === "loading" && navigation.location?.pathname === "/catalog";
  const catalogEmpty = total === 0 && !hasFilters && archivedCount === 0;

  return (
    <>
      <PageHeader
        title={t("catalog.title")}
        description={catalogEmpty ? t("catalog.description") : t("catalog.count", { count: total })}
        actions={
          <>
            <Button variant="outline" className="tap-target" asChild>
              <Link to="/catalog/new?tab=manual">
                <PencilLineIcon data-icon="inline-start" />
                {t("catalog.actions.addManual")}
              </Link>
            </Button>
            <Button className="tap-target" asChild>
              <Link to="/catalog/new">
                <DownloadIcon data-icon="inline-start" />
                {t("catalog.actions.import")}
              </Link>
            </Button>
          </>
        }
      />

      {catalogEmpty ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SwatchBookIcon />
            </EmptyMedia>
            <EmptyTitle>{t("catalog.empty.title")}</EmptyTitle>
            <EmptyDescription>{t("catalog.empty.description")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">
            <Button className="tap-target" asChild>
              <Link to="/catalog/new">
                <DownloadIcon data-icon="inline-start" />
                {t("catalog.actions.import")}
              </Link>
            </Button>
            <Button variant="outline" className="tap-target" asChild>
              <Link to="/catalog/new?tab=manual">{t("catalog.actions.addManual")}</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <CatalogToolbar facets={facets} />
          <div
            aria-busy={busy}
            className={cn("flex flex-col gap-6 transition-opacity", busy && "pointer-events-none opacity-60")}
          >
            {beads.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyTitle>{t("catalog.noResults")}</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <Button variant="outline" className="tap-target" asChild>
                    <Link to={clearHref} replace>
                      <XIcon data-icon="inline-start" />
                      {t("catalog.clearFilters")}
                    </Link>
                  </Button>
                </EmptyContent>
              </Empty>
            ) : view === "grid" ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {beads.map((bead) => (
                  <li key={bead.id} className="min-w-0">
                    <BeadCard bead={bead} addToStockAction="/catalog" />
                  </li>
                ))}
              </ul>
            ) : (
              <BeadTable beads={beads} addToStockAction="/catalog" />
            )}
            {beads.length < total && (
              <div className="flex justify-center">
                <Button variant="outline" className="tap-target" onClick={() => update("limit", String(Math.min(200, limit + 60)))}>
                  {t("catalog.showMore")}
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
