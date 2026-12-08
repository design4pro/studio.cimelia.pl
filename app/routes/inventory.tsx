import { LayoutGridIcon, ListIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Form, Link, useSearchParams, useSubmit } from "react-router";
import { ItemThumb } from "~/components/item-thumb";
import { categoryOptions, OptionSelect } from "~/components/option-select";
import { PageHeader } from "~/components/page-header";
import { StockBadge } from "~/components/stock-badge";
import { StockImportDialog } from "~/components/stock-import/stock-import-dialog";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { COLOR_FAMILIES, FINISHES } from "~/lib/domain";
import { itemFilterSchema, SORTS } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/inventory";
import { PackageIcon } from "lucide-react";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "inventory") }];

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filter = itemFilterSchema.safeParse(params);
  const inv = inventory(getDb(), user.id);
  const [result, categories, locations] = await Promise.all([
    inv.items.search(filter.success ? filter.data : itemFilterSchema.parse({})),
    inv.categories.list(),
    inv.locations.list(),
  ]);
  return { ...result, categories, locations, limit: filter.success ? filter.data.limit : 60 };
}

const FILTER_KEYS = ["q", "categoryId", "locationId", "colorFamily", "finish", "lowStock"];

export default function Inventory({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const submit = useSubmit();
  const view = params.get("view") === "table" ? "table" : "grid";
  const hasFilters = FILTER_KEYS.some((k) => params.get(k));
  const { items, total, categories, locations, limit } = loaderData;

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (!value || value === "__none") next.delete(key);
    else next.set(key, value);
    if (key !== "limit") next.delete("limit");
    submit(next, { replace: true, preventScrollReset: true });
  };

  return (
    <>
      <PageHeader
        title={t("inventory.title")}
        description={t("inventory.count", { count: total })}
        actions={
          <>
            <StockImportDialog />
            <Button asChild>
              <Link to="/items/new">
                <PlusIcon data-icon="inline-start" />
                {t("nav.addItem")}
              </Link>
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Form method="get" className="min-w-56 flex-1" onChange={(e) => submit(e.currentTarget, { replace: true })}>
          {[...params]
            .filter(([k]) => k !== "q" && k !== "limit")
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput type="search" name="q" defaultValue={params.get("q") ?? ""} placeholder={t("inventory.searchPlaceholder")} />
          </InputGroup>
        </Form>
        <OptionSelect
          className="w-44"
          value={params.get("categoryId") ?? "__none"}
          onValueChange={(v) => update("categoryId", v)}
          noneLabel={t("inventory.allCategories")}
          options={categoryOptions(categories)}
        />
        <OptionSelect
          className="w-40"
          value={params.get("locationId") ?? "__none"}
          onValueChange={(v) => update("locationId", v)}
          noneLabel={t("inventory.allLocations")}
          options={locations.map((l) => ({ value: l.id, label: l.name }))}
        />
        <OptionSelect
          className="w-36"
          value={params.get("colorFamily") ?? "__none"}
          onValueChange={(v) => update("colorFamily", v)}
          noneLabel={t("inventory.anyColor")}
          options={COLOR_FAMILIES.map((c) => ({ value: c, label: t(`enums.colorFamily.${c}`) }))}
        />
        <OptionSelect
          className="w-40"
          value={params.get("finish") ?? "__none"}
          onValueChange={(v) => update("finish", v)}
          noneLabel={t("inventory.anyFinish")}
          options={FINISHES.map((f) => ({ value: f, label: t(`enums.finish.${f}`) }))}
        />
        <Label className="flex items-center gap-2 px-1 text-sm font-normal">
          <Checkbox checked={params.get("lowStock") === "1"} onCheckedChange={(c) => update("lowStock", c ? "1" : null)} />
          {t("inventory.lowStockOnly")}
        </Label>
        <OptionSelect
          className="w-44"
          value={params.get("sort") ?? "name"}
          onValueChange={(v) => update("sort", v === "name" ? null : v)}
          options={SORTS.map((s) => ({ value: s, label: `${t("inventory.sort.label")}: ${t(`inventory.sort.${s}`)}` }))}
        />
        <ToggleGroup type="single" variant="outline" value={view} onValueChange={(v) => v && update("view", v === "grid" ? null : v)}>
          <ToggleGroupItem value="grid" aria-label={t("inventory.view.grid")}>
            <LayoutGridIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="table" aria-label={t("inventory.view.table")}>
            <ListIcon />
          </ToggleGroupItem>
        </ToggleGroup>
        {hasFilters && (
          <Button variant="ghost" size="sm" asChild>
            <Link to={view === "table" ? "?view=table" : "."}>
              <XIcon data-icon="inline-start" />
              {t("inventory.clearFilters")}
            </Link>
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageIcon />
            </EmptyMedia>
            <EmptyTitle>{hasFilters ? t("inventory.noResults") : t("inventory.emptyTitle")}</EmptyTitle>
            {!hasFilters && <EmptyDescription>{t("inventory.emptyDescription")}</EmptyDescription>}
          </EmptyHeader>
          {!hasFilters && (
            <EmptyContent>
              <Button asChild>
                <Link to="/items/new">{t("nav.addItem")}</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {items.map((item) => (
            <Link key={item.id} to={`/items/${item.id}`} className="group">
              <Card className="h-full gap-3 py-3 transition-colors group-hover:border-primary/40">
                <CardContent className="flex flex-col gap-2 px-3">
                  <ItemThumb imageKey={item.imageKey} alt={item.name} />
                  <div className="flex flex-col gap-0.5">
                    <span className="line-clamp-2 text-sm font-medium leading-snug">{item.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {[item.manufacturerCode, item.sizeLabel].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  <StockBadge quantity={item.quantity} minQuantity={item.minQuantity} unit={item.unit} />
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12" />
                <TableHead>{t("item.fields.name")}</TableHead>
                <TableHead>{t("item.fields.manufacturerCode")}</TableHead>
                <TableHead>{t("item.fields.sizeLabel")}</TableHead>
                <TableHead>{t("item.fields.category")}</TableHead>
                <TableHead>{t("item.fields.location")}</TableHead>
                <TableHead className="text-right">{t("item.stock")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <ItemThumb imageKey={item.imageKey} alt="" className="size-9" />
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link to={`/items/${item.id}`} className="hover:underline">
                      {item.name}
                    </Link>
                  </TableCell>
                  <TableCell>{item.manufacturerCode}</TableCell>
                  <TableCell>{item.sizeLabel}</TableCell>
                  <TableCell>{item.categoryName}</TableCell>
                  <TableCell>{item.locationName}</TableCell>
                  <TableCell className="text-right">
                    <StockBadge quantity={item.quantity} minQuantity={item.minQuantity} unit={item.unit} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {items.length < total && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => update("limit", String(Math.min(200, limit + 60)))}>
            {t("inventory.loadMore")}
          </Button>
        </div>
      )}
    </>
  );
}
