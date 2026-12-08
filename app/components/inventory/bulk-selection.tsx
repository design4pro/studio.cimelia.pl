// Bulk actions on the stock list (spec #76): the selection, the checkbox of one Item and the bar above the list. The
// bar posts to the /inventory action.
import { ArchiveIcon, ArchiveRestoreIcon, FolderIcon, type LucideIcon, MapPinIcon, PackagePlusIcon, SwatchBookIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import type { Option } from "~/components/option-select";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "~/components/ui/dropdown-menu";
import { Label } from "~/components/ui/label";
import type { BulkAction } from "~/lib/schemas";
import type { BulkResult } from "~/server/inventory/bulk";

/** The selected Items of the shown list. */
export function useItemSelection(items: readonly { id: string }[]) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set<string>());
  const shown = new Set(items.map((item) => item.id));
  // Only shown Items stay selected: one that a filter hides drops out, so no action reaches an Item unseen.
  if ([...ids].some((id) => !shown.has(id))) setIds(new Set([...ids].filter((id) => shown.has(id))));
  const clear = useCallback(() => setIds(new Set<string>()), []);
  return {
    ids,
    shownCount: shown.size,
    clear,
    selectAll: () => setIds(shown),
    set: (id: string, selected: boolean) =>
      setIds((before) => {
        const next = new Set(before);
        if (selected) next.add(id);
        else next.delete(id);
        return next;
      }),
  };
}
export type ItemSelection = ReturnType<typeof useItemSelection>;

export function ItemCheckbox({ item, selection }: { item: { id: string; name: string }; selection: ItemSelection }) {
  const { t } = useTranslation();
  return (
    <Checkbox
      className="bg-background"
      aria-label={t("inventory.bulk.selectItem", { name: item.name })}
      checked={selection.ids.has(item.id)}
      onCheckedChange={(checked) => selection.set(item.id, checked === true)}
    />
  );
}

/** What the page's action answers. */
type BulkAnswer = ({ ok: true; type: BulkAction["type"] } & BulkResult) | { error: string };

/** A button that opens the places the selected Items can go: "none" first, then each of `options`. */
function TargetMenu({
  icon: Icon,
  label,
  noneLabel,
  options,
  disabled,
  onPick,
}: {
  icon: LucideIcon;
  label: string;
  noneLabel: string;
  options: Option[];
  disabled: boolean;
  onPick: (id: string | null) => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          <Icon data-icon="inline-start" />
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuItem onSelect={() => onPick(null)}>{noneLabel}</DropdownMenuItem>
        {options.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => onPick(option.value)}>
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Select all shown", the selected count and the actions. Keep it mounted while the list is empty: an action that
 * archives every shown Item empties the list, and its answer still has to be told.
 */
export function BulkBar({
  selection,
  showArchived,
  categories,
  locations,
}: {
  selection: ItemSelection;
  showArchived: boolean;
  categories: Option[];
  locations: Option[];
}) {
  const { t } = useTranslation();
  const fetcher = useFetcher<BulkAnswer>();
  const { ids, shownCount, clear } = selection;

  const told = useRef<BulkAnswer>(undefined);
  useEffect(() => {
    const answer = fetcher.data;
    if (fetcher.state !== "idle" || !answer || told.current === answer) return;
    told.current = answer;
    if ("error" in answer) {
      toast.error(t("inventory.bulk.error"));
      return;
    }
    clear();
    const skipped = answer.skipped.map(({ reason, count }) => t(`inventory.bulk.skipped.${reason}`, { count }));
    toast.success(t(`inventory.bulk.done.${answer.type}`, { count: answer.changed }), { description: skipped.join(" · ") || undefined });
  }, [fetcher.state, fetcher.data, clear, t]);

  const run = ({ type, ...target }: BulkAction) => {
    const form = new FormData();
    form.set("intent", type);
    // A target of none is posted empty.
    for (const [field, value] of Object.entries(target)) form.set(field, value ?? "");
    for (const id of ids) form.append("id", id);
    fetcher.submit(form, { method: "post" });
  };
  const busy = fetcher.state !== "idle";

  if (shownCount === 0) return null;
  return (
    <section aria-label={t("inventory.bulk.label")} className="flex min-h-9 flex-wrap items-center gap-3">
      <Label className="flex items-center gap-2 px-1 text-sm font-normal">
        <Checkbox checked={ids.size === shownCount} onCheckedChange={(checked) => (checked ? selection.selectAll() : clear())} />
        {t("inventory.bulk.selectAll")}
      </Label>
      <span role="status" className="text-sm text-muted-foreground tabular-nums">
        {ids.size > 0 && t("inventory.bulk.selected", { count: ids.size })}
      </span>
      {ids.size > 0 && (
        <>
          <TargetMenu
            icon={MapPinIcon}
            label={t("inventory.bulk.moveToLocation")}
            noneLabel={t("inventory.bulk.noLocation")}
            options={locations}
            disabled={busy}
            onPick={(locationId) => run({ type: "moveToLocation", locationId })}
          />
          <TargetMenu
            icon={FolderIcon}
            label={t("inventory.bulk.setCategory")}
            noneLabel={t("inventory.bulk.noCategory")}
            options={categories}
            disabled={busy}
            onPick={(categoryId) => run({ type: "setCategory", categoryId })}
          />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run({ type: "topUpOnePackage" })}>
            <PackagePlusIcon data-icon="inline-start" />
            {t("inventory.bulk.topUp")}
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run({ type: "markSwatchMade" })}>
            <SwatchBookIcon data-icon="inline-start" />
            {t("inventory.bulk.markSwatchMade")}
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run({ type: "archive" })}>
            <ArchiveIcon data-icon="inline-start" />
            {t("item.archive")}
          </Button>
          {showArchived && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => run({ type: "unarchive" })}>
              <ArchiveRestoreIcon data-icon="inline-start" />
              {t("item.unarchive")}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
