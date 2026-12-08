import { LayoutGridIcon, ListIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Form, Link, useSearchParams, useSubmit } from "react-router";
import { OptionSelect } from "~/components/option-select";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { COLOR_FAMILIES, FINISHES } from "~/lib/domain";
import type { CatalogFacets } from "./types";

/** URL keys the toolbar writes. The loader parses the same keys with `beadFilterSchema`. */
export const CATALOG_FILTER_KEYS = ["brand", "sizeLabel", "finish", "colorFamily", "swatchMade", "inStock", "showArchived"] as const;

export function useCatalogParams() {
  const [params] = useSearchParams();
  const submit = useSubmit();
  const view: "grid" | "table" = params.get("view") === "table" ? "table" : "grid";
  const activeCount = CATALOG_FILTER_KEYS.filter((k) => params.get(k)).length;
  const hasFilters = activeCount > 0 || !!params.get("q");
  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (!value || value === "__none") next.delete(key);
    else next.set(key, value);
    if (key !== "limit") next.delete("limit");
    submit(next, { replace: true, preventScrollReset: true });
  };
  const clearHref = view === "table" ? "?view=table" : ".";
  return { params, view, activeCount, hasFilters, update, clearHref };
}

/**
 * Search, filters, view toggle. Everything lives in the URL, like the inventory list.
 * From `md` up the filters sit inline; below `md` they move into a bottom sheet behind "Filters (n)".
 */
export function CatalogToolbar({ facets }: { facets: CatalogFacets }) {
  const { t } = useTranslation();
  const { params, view, activeCount, hasFilters, update, clearHref } = useCatalogParams();
  const submit = useSubmit();
  const q = params.get("q") ?? "";
  const searchRef = useRef<HTMLInputElement>(null);

  // The search box is uncontrolled because it submits on every keystroke. When `q` changes from outside
  // (Clear filters, back/forward), copy it in, but never while the user is typing in it.
  useEffect(() => {
    const input = searchRef.current;
    if (input && input !== document.activeElement && input.value !== q) input.value = q;
  }, [q]);

  const selects = (inSheet: boolean) => {
    const cls = inSheet ? "w-full" : undefined;
    const defs = [
      {
        key: "brand",
        label: t("catalog.columns.brand"),
        none: t("catalog.allBrands"),
        options: facets.brands.map((b) => ({ value: b, label: b })),
      },
      {
        key: "sizeLabel",
        label: t("catalog.columns.size"),
        none: t("catalog.allSizes"),
        options: facets.sizes.map((s) => ({ value: s, label: s })),
      },
      {
        key: "finish",
        label: t("catalog.columns.finish"),
        none: t("catalog.allFinishes"),
        options: FINISHES.map((f) => ({ value: f, label: t(`enums.finish.${f}`) })),
      },
      {
        key: "colorFamily",
        label: t("item.fields.colorFamily"),
        none: t("catalog.allColors"),
        options: COLOR_FAMILIES.map((c) => ({ value: c, label: t(`enums.colorFamily.${c}`) })),
      },
      {
        key: "swatchMade",
        label: t("catalog.swatchMade.label"),
        none: t("catalog.swatchMade.any"),
        options: [
          { value: "yes", label: t("catalog.swatchMade.label") },
          { value: "no", label: t("catalog.swatchMade.notMade") },
        ],
      },
    ];
    return defs.map((d) =>
      inSheet ? (
        <Field key={d.key}>
          <FieldLabel htmlFor={`sheet-${d.key}`}>{d.label}</FieldLabel>
          <OptionSelect
            id={`sheet-${d.key}`}
            className={cls}
            value={params.get(d.key) ?? "__none"}
            onValueChange={(v) => update(d.key, v)}
            noneLabel={d.none}
            options={d.options}
          />
        </Field>
      ) : (
        <OptionSelect
          key={d.key}
          ariaLabel={d.label}
          className="w-fit max-w-60"
          value={params.get(d.key) ?? "__none"}
          onValueChange={(v) => update(d.key, v)}
          noneLabel={d.none}
          options={d.options}
        />
      ),
    );
  };

  const toggles = (inSheet: boolean) =>
    (
      [
        ["inStock", t("catalog.inStockOnly")],
        ["showArchived", t("catalog.showArchived")],
      ] as const
    ).map(([key, label]) => (
      <Label
        key={key}
        className={
          inSheet
            ? "tap-target flex items-center gap-3 font-normal"
            : "tap-target flex items-center gap-2 px-1 font-normal whitespace-nowrap"
        }
      >
        <Checkbox checked={params.get(key) === "1"} onCheckedChange={(c) => update(key, c ? "1" : null)} />
        {label}
      </Label>
    ));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Form method="get" role="search" className="min-w-0 flex-1" onChange={(e) => submit(e.currentTarget, { replace: true })}>
          {[...params]
            .filter(([k]) => k !== "q" && k !== "limit")
            .map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
          <InputGroup className="pointer-coarse:h-11">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              name="q"
              aria-label={t("catalog.searchPlaceholder")}
              ref={searchRef}
              defaultValue={q}
              placeholder={t("catalog.searchPlaceholder")}
            />
          </InputGroup>
        </Form>

        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="outline"
              className="md:hidden"
              aria-label={activeCount ? `${t("catalog.filters")}, ${t("catalog.activeFilters", { count: activeCount })}` : undefined}
            >
              <SlidersHorizontalIcon data-icon="inline-start" />
              {t("catalog.filters")}
              {activeCount > 0 && <Badge className="ml-0.5 tabular-nums">{activeCount}</Badge>}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto rounded-t-xl">
            <SheetHeader>
              <SheetTitle>{t("catalog.filters")}</SheetTitle>
              <SheetDescription className="sr-only">{t("catalog.description")}</SheetDescription>
            </SheetHeader>
            <FieldGroup className="px-4">
              {selects(true)}
              <div className="flex flex-col">{toggles(true)}</div>
            </FieldGroup>
            <SheetFooter className="flex-row">
              <Button variant="outline" className="flex-1" asChild>
                <Link to={clearHref} replace>
                  {t("catalog.clearFilters")}
                </Link>
              </Button>
              <SheetClose asChild>
                <Button className="flex-1">{t("catalog.showResults")}</Button>
              </SheetClose>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        <ToggleGroup
          type="single"
          variant="outline"
          value={view}
          onValueChange={(v) => v && update("view", v === "grid" ? null : v)}
          aria-label={`${t("catalog.viewGrid")} / ${t("catalog.viewTable")}`}
        >
          <ToggleGroupItem value="grid" aria-label={t("catalog.viewGrid")}>
            <LayoutGridIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="table" aria-label={t("catalog.viewTable")}>
            <ListIcon />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="hidden flex-wrap items-center gap-2 md:flex">
        {selects(false)}
        {/* The toggles and Clear filters wrap as one group, so "Show archived" never sits alone on a second row. */}
        <div className="flex items-center gap-2">
          {toggles(false)}
          {hasFilters && (
            <Button variant="ghost" size="sm" asChild>
              <Link to={clearHref} replace>
                <XIcon data-icon="inline-start" />
                {t("catalog.clearFilters")}
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
