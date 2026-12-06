import { InfoIcon, ListIcon } from "lucide-react";
import { type ReactNode, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "~/components/ui/sheet";
import type { Unit } from "~/lib/domain";
import { countParams, formatNumber, formatQuantity } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { MaterialRow } from "~/server/inventory/design-materials";

/** One colour of the design as the list shows it: the service's row plus the colour's swatch. */
export type BeadListRow = MaterialRow & { hex: string };

export type BeadListProps = {
  rows: readonly BeadListRow[];
  /**
   * Where Subtract, Undo and the shopping-list button go (tickets #34 and #36): under the list, in the side column
   * from `lg` and in the sheet below it. Mounted once, in whichever of the two is in use, so their fetchers, dialogs
   * and live regions are never doubled.
   */
  actions?: ReactNode;
};

/**
 * The bead list of Bead Mode (ticket #33): per colour the count, ≈ grams, the stock, the Shortfall and, when the
 * colour cannot be subtracted, the reason in words. Read-only. From `lg` it fills the top of the side column; below
 * `lg` a "Bead list" button in the bottom panel opens the same list in a sheet, so the chart keeps the screen.
 */
export function BeadList({ rows, actions }: BeadListProps) {
  const { t, i18n } = useTranslation();
  const shortCount = rows.filter((r) => (r.shortfall?.amount ?? 0) > 0).length;
  // null until hydrated: the server renders the actions in the side column, as `lg` would.
  const wide = useMinWidthLg();

  return (
    <>
      <section aria-label={t("beadMode.beadList.title")} className="hidden h-full min-h-0 flex-col gap-3 lg:flex">
        <h2 className="font-heading text-base font-medium">{t("beadMode.beadList.title")}</h2>
        <BeadListRows rows={rows} className="min-h-0 flex-1 overflow-y-auto" />
        {actions && wide !== false && <div className="border-t pt-3">{actions}</div>}
      </section>

      <div className="lg:hidden">
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" className="tap-target w-full justify-between">
              <span className="inline-flex items-center gap-2">
                <ListIcon data-icon="inline-start" />
                {t("beadMode.beadList.open")}
              </span>
              {shortCount > 0 && (
                <span className="text-sm text-warning">{t("beadMode.beadList.shortCount", countParams(shortCount, i18n.language))}</span>
              )}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] gap-0 rounded-t-xl">
            <SheetHeader>
              <SheetTitle>{t("beadMode.beadList.title")}</SheetTitle>
              <SheetDescription>{t("beadMode.beadList.description")}</SheetDescription>
            </SheetHeader>
            <BeadListRows rows={rows} className="min-h-0 flex-1 overflow-y-auto px-4" />
            {actions && wide === false && <div className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{actions}</div>}
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}

function BeadListRows({ rows, className }: { rows: readonly BeadListRow[]; className?: string }) {
  return (
    <ul className={cn("divide-y", className)}>
      {rows.map((row) => (
        <BeadListItem key={`${row.beadId ?? "custom"}:${row.hex}:${row.label}:${row.count}`} row={row} />
      ))}
    </ul>
  );
}

function BeadListItem({ row }: { row: BeadListRow }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const unitLabel = (unit: Unit) => t(`enums.unit.${unit}`);
  const { shortfall } = row;
  const short = shortfall && shortfall.amount > 0 ? shortfall : null;

  return (
    <li className="flex gap-3 py-3 text-sm">
      <span
        aria-hidden
        className="relative mt-0.5 size-7 shrink-0 rounded-md ring-1 ring-swatch-edge ring-inset"
        style={{ backgroundColor: row.hex }}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 font-medium break-words">
            {row.label}
            {row.code && <span className="block font-mono text-xs font-normal break-all text-muted-foreground">{row.code}</span>}
          </p>
          <p className="shrink-0 tabular-nums">{t("beadMode.beadList.beads", countParams(row.count, lang))}</p>
        </div>

        <p className="text-muted-foreground tabular-nums">
          {row.grams == null
            ? t("beadMode.beadList.gramsUnknown")
            : t("beadMode.beadList.grams", { grams: formatNumber(row.grams, lang, 1) })}
          {row.stock != null && row.unit && (
            <>
              {" · "}
              {t("beadMode.beadList.stock", { quantity: formatQuantity(row.stock, row.unit, unitLabel(row.unit), lang) })}
            </>
          )}
        </p>

        {short ? (
          <p className="text-warning tabular-nums">
            {t("beadMode.beadList.short", { amount: formatQuantity(short.amount, short.unit, unitLabel(short.unit), lang) })}
            {short.packs != null && short.packs > 0 && (
              <span className="text-muted-foreground"> · {t("beadMode.beadList.packs", countParams(short.packs, lang))}</span>
            )}
          </p>
        ) : (
          shortfall && <p className="text-muted-foreground">{t("beadMode.beadList.enough")}</p>
        )}

        {row.skipReason && (
          <p className="flex items-start gap-1.5 text-muted-foreground">
            <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>{t(`beadMode.beadList.skip.${row.skipReason}`)}</span>
          </p>
        )}
      </div>
    </li>
  );
}

const LG = "(min-width: 64rem)";

/** Whether the `lg` layout (side column) is in use; null on the server and during hydration. */
function useMinWidthLg(): boolean | null {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(LG);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(LG).matches,
    () => null,
  );
}
