// Bulk actions on the stock list (spec #76): the selection, the checkbox of one Item and the bar above the list. The
// bar posts to the /inventory action.
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FolderIcon,
  type LucideIcon,
  MapPinIcon,
  PackagePlusIcon,
  SwatchBookIcon,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import type { Option } from "~/components/option-select";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Label } from "~/components/ui/label";
import { capMessage } from "~/lib/cap-message";
import { stockLimitParams } from "~/lib/format";
import type { BulkAction } from "~/lib/schemas";
import { cn } from "~/lib/utils";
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

export function ItemCheckbox({
  item,
  selection,
  className,
}: {
  item: { id: string; name: string };
  selection: ItemSelection;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Checkbox
      className={cn("bg-background", className)}
      aria-label={t("inventory.bulk.selectItem", { name: item.name })}
      checked={selection.ids.has(item.id)}
      onCheckedChange={(checked) => selection.set(item.id, checked === true)}
    />
  );
}

/** What the page's action answers. */
type BulkAnswer = ({ ok: true; type: BulkAction["type"] } & BulkResult) | { error: string };

type Target = { icon: LucideIcon; label: string; noneLabel: string; options: Option[]; onPick: (id: string | null) => void };

/** Long lists of Locations or Categories scroll inside the menu instead of running off the screen. */
const TARGET_LIST = "w-56 max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto";

/** The places the selected Items can go: "none" first, then each option. Names wrap, so a long one is read in full. */
function TargetItems({ noneLabel, options, onPick }: Target) {
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuItem onSelect={() => onPick(null)}>{noneLabel}</DropdownMenuItem>
      </DropdownMenuGroup>
      {options.length > 0 && <DropdownMenuSeparator />}
      <DropdownMenuGroup>
        {options.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => onPick(option.value)}>
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </>
  );
}

/** A button that opens the places the selected Items can go. */
function TargetMenu({ disabled, ...target }: Target & { disabled: boolean }) {
  const { icon: Icon, label } = target;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          <Icon data-icon="inline-start" />
          {label}
          <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className={TARGET_LIST}>
        <TargetItems {...target} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The phone's one "Actions" menu. Location and Category open in place (a submenu has no room beside a 375 px menu and
 * would open off the screen): the list replaces the actions, under a "‹ Move to location" row that goes back.
 */
function ActionsMenu({
  count,
  disabled,
  targets,
  children,
}: {
  count: number;
  disabled: boolean;
  targets: Record<"location" | "category", Target>;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [level, setLevel] = useState<"root" | "location" | "category">("root");
  // The list last opened, so going back lands on its row.
  const [from, setFrom] = useState<"location" | "category">("location");
  const back = useRef<HTMLDivElement>(null);
  const opened = useRef<HTMLDivElement>(null);
  // The focused row goes with its level: focus the Back row of a list, or the row a list was opened from.
  const go = (next: typeof level) => {
    setLevel(next);
    if (next !== "root") setFrom(next);
    requestAnimationFrame(() => (next === "root" ? opened : back).current?.focus());
  };
  const target = level === "root" ? null : targets[level];

  return (
    <DropdownMenu onOpenChange={(open) => !open && setLevel("root")}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          {t("inventory.bulk.actions", { n: count })}
          <ChevronDownIcon data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn(TARGET_LIST, "w-64")}>
        {target ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem
                ref={back}
                onSelect={(e) => {
                  e.preventDefault();
                  go("root");
                }}
              >
                <ChevronLeftIcon />
                {target.label}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <TargetItems {...target} />
          </>
        ) : (
          <>
            <DropdownMenuGroup>
              {(["location", "category"] as const).map((key) => {
                const { icon: Icon, label } = targets[key];
                return (
                  <DropdownMenuItem
                    key={key}
                    ref={key === from ? opened : undefined}
                    onSelect={(e) => {
                      e.preventDefault();
                      go(key);
                    }}
                  >
                    <Icon />
                    {label}
                    <ChevronRightIcon className="ml-auto text-muted-foreground" />
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {children}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Select all shown", the selected count and the actions. Keep it mounted while the list is empty: an action that
 * archives every shown Item empties the list, and its answer still has to be told.
 *
 * With a selection the bar sticks to the top of the screen, so the actions stay in reach down a long list. From `sm`
 * the frequent actions are buttons (move, category, archive, restore) and the rest sit in "⋯"; on a phone every action
 * is in one "Actions" menu, so the bar stays one row.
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
  const { t, i18n } = useTranslation();
  const fetcher = useFetcher<BulkAnswer>();
  const { ids, shownCount, clear } = selection;

  const told = useRef<BulkAnswer>(undefined);
  useEffect(() => {
    const answer = fetcher.data;
    if (fetcher.state !== "idle" || !answer || told.current === answer) return;
    told.current = answer;
    if ("error" in answer) {
      toast.error(capMessage(t, i18n.language, answer) ?? t("inventory.bulk.error"));
      return;
    }
    clear();
    const skipped = answer.skipped.map(({ reason, count }) =>
      t(`inventory.bulk.skipped.${reason}`, { count, ...stockLimitParams(i18n.language) }),
    );
    toast.success(t(`inventory.bulk.done.${answer.type}`, { count: answer.changed }), { description: skipped.join(" · ") || undefined });
  }, [fetcher.state, fetcher.data, clear, t, i18n.language]);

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
  const selected = ids.size > 0;
  const moveTo: Target = {
    icon: MapPinIcon,
    label: t("inventory.bulk.moveToLocation"),
    noneLabel: t("inventory.bulk.noLocation"),
    options: locations,
    onPick: (locationId) => run({ type: "moveToLocation", locationId }),
  };
  const setCategory: Target = {
    icon: FolderIcon,
    label: t("inventory.bulk.setCategory"),
    noneLabel: t("inventory.bulk.noCategory"),
    options: categories,
    onPick: (categoryId) => run({ type: "setCategory", categoryId }),
  };
  const more = (
    <DropdownMenuGroup>
      <DropdownMenuItem onSelect={() => run({ type: "topUpOnePackage" })}>
        <PackagePlusIcon />
        {t("inventory.bulk.topUp")}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => run({ type: "markSwatchMade" })}>
        <SwatchBookIcon />
        {t("inventory.bulk.markSwatchMade")}
      </DropdownMenuItem>
    </DropdownMenuGroup>
  );

  return (
    <section
      aria-label={t("inventory.bulk.label")}
      className={cn(
        // Edge to edge of the page column, so the sticky bar covers the list scrolling under it.
        "-mx-4 -my-3 flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 md:-mx-6 md:px-6",
        selected &&
          "sticky top-0 z-20 border-b bg-background/95 supports-backdrop-filter:bg-background/80 supports-backdrop-filter:backdrop-blur",
      )}
    >
      {/* On a phone the label takes what the Actions button leaves and wraps (Polish runs long), so the bar stays one row. */}
      <Label className="tap-target min-w-0 flex-1 gap-2 px-1 text-sm leading-snug font-normal sm:flex-none">
        <Checkbox
          checked={ids.size === shownCount ? true : selected ? "indeterminate" : false}
          onCheckedChange={(checked) => (checked ? selection.selectAll() : clear())}
        />
        {t("inventory.bulk.selectAll")}
      </Label>
      {/* On a phone the count is on the Actions button; this line still announces it. */}
      <span role="status" className="text-sm text-muted-foreground tabular-nums max-sm:sr-only">
        {selected && t("inventory.bulk.selected", { count: ids.size })}
      </span>
      {selected && (
        <>
          <div className="hidden flex-wrap items-center gap-2 sm:flex">
            <TargetMenu {...moveTo} disabled={busy} />
            <TargetMenu {...setCategory} disabled={busy} />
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
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon-sm" disabled={busy} aria-label={t("inventory.bulk.more")}>
                  <EllipsisIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {more}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="ml-auto sm:hidden">
            <ActionsMenu count={ids.size} disabled={busy} targets={{ location: moveTo, category: setCategory }}>
              {more}
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onSelect={() => run({ type: "archive" })}>
                  <ArchiveIcon />
                  {t("item.archive")}
                </DropdownMenuItem>
                {showArchived && (
                  <DropdownMenuItem onSelect={() => run({ type: "unarchive" })}>
                    <ArchiveRestoreIcon />
                    {t("item.unarchive")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </ActionsMenu>
          </div>
        </>
      )}
    </section>
  );
}
