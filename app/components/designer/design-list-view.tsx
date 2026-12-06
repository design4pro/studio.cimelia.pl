import { FolderIcon, GridIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Form, Link, useSearchParams } from "react-router";
import { PageHeader } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "~/components/ui/select";
import { DesignCard } from "./design-card";
import { ImportDesignButton } from "./import-design-button";
import type { DesignListItem } from "./types";

export type DesignListViewProps = {
  designs: DesignListItem[];
  total: number;
  /** Current page size; "Show more" raises it by 24 up to 100 (`designFilterSchema.limit`). */
  limit: number;
  onDuplicate: (design: DesignListItem) => void;
  onDelete: (design: DesignListItem) => void;
  /** The user's collections (`designs.collections()`), for the filter menu. The menu shows only when there is one. */
  collections?: string[];
  /** The current `?collection=` filter, or null for all. Matched exactly, case included (R21). */
  collection?: string | null;
};

/** The "All collections" value. A real collection name can't start with a NUL character. */
const ALL = "\u0000all";

/** `/designs` (plan §3.12). Pass the loader's `designs.list` result; the route owns the duplicate and delete fetchers. */
export function DesignListView({ designs, total, limit, onDuplicate, onDelete, collections = [], collection = null }: DesignListViewProps) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const libraryEmpty = total === 0 && !q && !collection;
  // A filter from an old link that no longer exists still shows as the selected value.
  const options = collection && !collections.includes(collection) ? [...collections, collection] : collections;
  const setCollection = (value: string) =>
    setParams(
      (p) => {
        if (value === ALL) p.delete("collection");
        else p.set("collection", value);
        p.delete("limit");
        return p;
      },
      { preventScrollReset: true },
    );

  const newButton = (
    <Button asChild>
      <Link to="/designs/new">
        <PlusIcon data-icon="inline-start" />
        {t("designs.list.new")}
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader
        title={t("designs.list.title")}
        description={libraryEmpty ? t("designs.list.description") : t("designs.list.count", { count: total })}
        actions={
          <>
            <ImportDesignButton />
            {!libraryEmpty && newButton}
          </>
        }
      />

      {libraryEmpty ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GridIcon />
            </EmptyMedia>
            <EmptyTitle>{t("designs.list.empty.title")}</EmptyTitle>
            <EmptyDescription>{t("designs.list.empty.description")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newButton}</EmptyContent>
        </Empty>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Form method="get" role="search" className="w-full sm:max-w-xs">
              <InputGroup className="pointer-coarse:h-11">
                <InputGroupAddon>
                  <SearchIcon />
                </InputGroupAddon>
                {/* The input itself is the tap target: 44 px on touch, centred over the group's 1 px border. */}
                <InputGroupInput
                  className="pointer-coarse:h-11"
                  type="search"
                  name="q"
                  defaultValue={q}
                  key={q}
                  aria-label={t("designs.list.search")}
                  placeholder={t("designs.list.searchPlaceholder")}
                />
              </InputGroup>
              {/* Keep the collection filter when searching. */}
              {collection && <input type="hidden" name="collection" value={collection} />}
            </Form>
            {options.length > 0 && (
              <Select value={collection ?? ALL} onValueChange={setCollection}>
                <SelectTrigger aria-label={t("designs.list.collection")} className="w-full sm:w-56">
                  <FolderIcon className="text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectGroup>
                    <SelectItem value={ALL}>{t("designs.list.allCollections")}</SelectItem>
                  </SelectGroup>
                  <SelectSeparator />
                  <SelectGroup>
                    {options.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </div>

          {designs.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>{t("designs.list.noResults")}</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" asChild>
                  <Link to="/designs" replace>
                    <XIcon data-icon="inline-start" />
                    {t("designs.list.clearSearch")}
                  </Link>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
              {designs.map((d) => (
                <li key={d.id} className="min-w-0">
                  <DesignCard design={d} onDuplicate={onDuplicate} onDelete={onDelete} />
                </li>
              ))}
            </ul>
          )}
          {designs.length < total && (
            <div className="flex justify-center">
              <Button
                variant="outline"
                onClick={() =>
                  setParams(
                    (p) => {
                      p.set("limit", String(Math.min(100, limit + 24)));
                      return p;
                    },
                    { preventScrollReset: true },
                  )
                }
              >
                {t("designs.list.showMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
