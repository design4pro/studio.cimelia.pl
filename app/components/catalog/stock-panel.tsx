import { ChevronsUpDownIcon, ExternalLinkIcon, Link2Icon, UnlinkIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher } from "react-router";
import { ItemThumb } from "~/components/item-thumb";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "~/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import type { BeadUnit } from "~/lib/domain";
import { formatQuantity } from "~/lib/format";
import { AddToStockButton, AddToStockToast, BeadStockBadge } from "./bead-stock";
import type { BeadStockView, LinkCandidate } from "./types";

export type StockPanelProps = {
  beadId: string;
  stock: BeadStockView | null;
  packageSize: number | null;
  unit: BeadUnit;
  /** Unlinked items to offer in "Link existing item". */
  linkCandidates: LinkCandidate[];
  /** Called as the user types in the picker, to load matching items (e.g. `fetcher.load("/catalog/link-candidates?q=…")`). Leave out to filter `linkCandidates` locally. */
  onSearchCandidates?: (q: string) => void;
  /** True while those candidates load. */
  candidatesLoading?: boolean;
};

/** Linked stock item with "Open item" and "Unlink", or "Add to stock" and "Link existing item". */
export function StockPanel({ beadId, stock, packageSize, unit, linkCandidates, onSearchCandidates, candidatesLoading }: StockPanelProps) {
  const { t, i18n } = useTranslation();
  const unlink = useFetcher({ key: "bead-unlink" });
  const amount = packageSize ? formatQuantity(packageSize, unit, t(`enums.unit.${unit}`), i18n.language) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("catalog.stock.title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <AddToStockToast beadId={beadId} />
        {stock ? (
          <>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">{t("catalog.stock.linked")}</span>
              {stock.itemName && (
                <Link to={`/items/${stock.itemId}`} className="leading-snug font-medium hover:underline">
                  {stock.itemName}
                </Link>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <BeadStockBadge stock={stock} />
                {stock.archived && <Badge variant="outline">{t("item.archived")}</Badge>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="tap-target flex-1" asChild>
                <Link to={`/items/${stock.itemId}`}>
                  <ExternalLinkIcon data-icon="inline-start" />
                  {t("catalog.actions.openItem")}
                </Link>
              </Button>
              <unlink.Form method="post" className="flex-1">
                <input type="hidden" name="intent" value="unlinkItem" />
                <Button type="submit" variant="ghost" size="sm" className="tap-target w-full" disabled={unlink.state !== "idle"}>
                  {unlink.state !== "idle" ? <Spinner data-icon="inline-start" /> : <UnlinkIcon data-icon="inline-start" />}
                  {t("catalog.actions.unlinkItem")}
                </Button>
              </unlink.Form>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("catalog.stock.notLinked")}</p>
            <div className="flex flex-col gap-1.5">
              <AddToStockButton beadId={beadId} variant="default" />
              <p className="text-xs text-muted-foreground">
                {amount ? t("catalog.stock.addsPackage", { amount }) : t("catalog.stock.addsNothing")}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
              <span className="h-px flex-1 bg-border" />
              {t("catalog.stock.or")}
              <span className="h-px flex-1 bg-border" />
            </div>
            <ItemLinkPicker candidates={linkCandidates} onSearch={onSearchCandidates} loading={candidatesLoading} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Popover + Command list of unlinked items. Picking one posts `intent=linkItem&itemId=…` to the current route. */
export function ItemLinkPicker({
  candidates,
  onSearch,
  loading,
}: {
  candidates: LinkCandidate[];
  onSearch?: (q: string) => void;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const link = useFetcher({ key: "bead-link-item" });
  const busy = link.state !== "idle";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-expanded={open}
          aria-label={t("catalog.actions.linkItem")}
          className="tap-target w-full justify-between"
          disabled={busy}
        >
          <span className="flex items-center gap-1.5">
            {busy ? <Spinner data-icon="inline-start" /> : <Link2Icon data-icon="inline-start" />}
            {t("catalog.actions.linkItem")}
          </span>
          <ChevronsUpDownIcon data-icon="inline-end" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command shouldFilter={!onSearch}>
          <CommandInput placeholder={t("catalog.actions.linkItemPlaceholder")} onValueChange={onSearch} />
          <CommandList>
            {loading ? (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            ) : (
              <CommandEmpty>{t("catalog.actions.linkItemEmpty")}</CommandEmpty>
            )}
            <CommandGroup>
              {candidates.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.name} ${item.manufacturerCode ?? ""} ${item.id}`}
                  className="pointer-coarse:min-h-11"
                  onSelect={() => {
                    setOpen(false);
                    link.submit({ intent: "linkItem", itemId: item.id }, { method: "post" });
                  }}
                >
                  <ItemThumb imageKey={item.imageKey} alt="" className="size-7 shrink-0" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{item.name}</span>
                    {item.manufacturerCode && <span className="text-xs text-muted-foreground tabular-nums">{item.manufacturerCode}</span>}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
