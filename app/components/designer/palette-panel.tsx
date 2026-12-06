import { PaletteIcon, PlusIcon, SwatchBookIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { countParams, formatNumber, formatQuantity } from "~/lib/format";
import { cn } from "~/lib/utils";
import { MAX_COLORS } from "~/lib/beading/grid";
import { normalizeSizeLabel } from "~/lib/beading/geometry";
import { PaletteSwatch } from "./palette-swatch";
import { SymbolPicker } from "./symbol-picker";
import type { ColorStat, PaletteView } from "./types";

export type PalettePanelProps = {
  palette: PaletteView[];
  /** From `designStats`, same order as `palette`. May lag a frame behind while painting (deferred). */
  stats: ColorStat[];
  active: number;
  /** The design's bead size, e.g. "11/0", for the "other size" hint. */
  designSize: string;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
  onAddBead: () => void;
  onAddCustom: () => void;
  /** Change a colour's chart symbol (`setSymbol`). Each row gets a symbol picker only when this is passed (2b.6). */
  onSymbol?: (index: number, symbol: string) => void;
};

/** Plan §3.12 palette panel: pick the colour to paint with, see need against stock, add and remove colours. */
export function PalettePanel({
  palette,
  stats,
  active,
  designSize,
  onSelect,
  onRemove,
  onAddBead,
  onAddCustom,
  onSymbol,
}: PalettePanelProps) {
  const { t, i18n } = useTranslation();
  const [removing, setRemoving] = useState<number | null>(null);
  const full = palette.length >= MAX_COLORS;
  const removingEntry = removing == null ? null : palette[removing];
  const removingCount = removing == null ? 0 : (stats[removing]?.count ?? 0);

  const askRemove = (i: number) => {
    if ((stats[i]?.count ?? 0) > 0) setRemoving(i);
    else onRemove(i);
  };

  const addButtons = (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" size="sm" className="tap-target" onClick={onAddBead} disabled={full}>
        <SwatchBookIcon data-icon="inline-start" />
        <span className="truncate">{t("designs.palette.addBead")}</span>
      </Button>
      <Button variant="outline" size="sm" className="tap-target" onClick={onAddCustom} disabled={full}>
        <PlusIcon data-icon="inline-start" />
        <span className="truncate">{t("designs.palette.addCustom")}</span>
      </Button>
    </div>
  );

  if (palette.length === 0) {
    return (
      <Empty className="border border-dashed p-6">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PaletteIcon />
          </EmptyMedia>
          <EmptyTitle>{t("designs.palette.empty.title")}</EmptyTitle>
          <EmptyDescription>{t("designs.palette.empty.description")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{addButtons}</EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {addButtons}
      <ul role="radiogroup" aria-label={t("designs.palette.title")} className="-mx-1 flex flex-col">
        {palette.map((entry, i) => (
          <PaletteRow
            key={entry.kind === "bead" ? entry.beadId : `c-${entry.symbol}`}
            entry={entry}
            stat={stats[i]}
            active={i === active}
            designSize={designSize}
            onSelect={() => onSelect(i)}
            onRemove={() => askRemove(i)}
            symbolPicker={onSymbol && <SymbolPicker palette={palette} index={i} onPick={(symbol) => onSymbol(i, symbol)} />}
          />
        ))}
      </ul>
      <p className="text-xs text-muted-foreground tabular-nums">
        {full ? t("designs.palette.full") : t("designs.palette.colors", { count: palette.length })}
      </p>

      <AlertDialog open={removing != null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("designs.palette.removeTitle", { name: removingEntry?.label ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("designs.palette.removeConfirm", countParams(removingCount, i18n.language))}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap-target">{t("designs.settings.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="tap-target"
              onClick={() => {
                if (removing != null) onRemove(removing);
                setRemoving(null);
              }}
            >
              {t("designs.palette.removeAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PaletteRow({
  entry,
  stat,
  active,
  designSize,
  onSelect,
  onRemove,
  symbolPicker,
}: {
  entry: PaletteView;
  stat: ColorStat | undefined;
  active: boolean;
  designSize: string;
  onSelect: () => void;
  onRemove: () => void;
  /** Sits between the row's radio and its remove button (a button can't hold another button). */
  symbolPicker?: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const count = stat?.count ?? 0;
  const archived = entry.bead?.archived ?? false;
  const beadSize = entry.bead?.sizeLabel ? (normalizeSizeLabel(entry.bead.sizeLabel) ?? entry.bead.sizeLabel) : null;
  const otherSize = beadSize && beadSize !== designSize ? beadSize : null;
  const meta = [
    entry.kind === "bead" ? entry.code : t("designs.palette.custom"),
    stat?.grams != null && count > 0 ? `≈ ${formatNumber(stat.grams, lang, 1)} g` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li
      className={cn(
        "group/row relative flex items-center gap-1 rounded-lg px-1 transition-colors",
        active ? "bg-accent ring-1 ring-foreground/15" : "hover:bg-muted/60",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-2 pl-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-14"
      >
        <PaletteSwatch
          hex={entry.hex}
          symbol={entry.symbol}
          className={cn(active && "ring-2 ring-foreground ring-offset-2 ring-offset-accent")}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{entry.label}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">{meta}</span>
          {archived || otherSize ? (
            <span className="flex flex-wrap gap-1 pt-0.5">
              {archived && <Badge variant="outline">{t("designs.palette.archived")}</Badge>}
              {otherSize && (
                <Badge variant="outline" title={t("designs.palette.otherSizeHint", { size: otherSize, design: designSize })}>
                  {t("designs.palette.otherSize")} · {otherSize}
                </Badge>
              )}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          <span className="text-sm font-medium tabular-nums">{formatNumber(count, lang, 0)}</span>
          <StockLine stat={stat} />
        </span>
      </button>
      {symbolPicker}
      <Button
        variant="ghost"
        size="icon-sm"
        className="tap-target shrink-0 text-muted-foreground opacity-70 group-hover/row:opacity-100 hover:text-foreground"
        aria-label={t("designs.palette.remove", { name: entry.label })}
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </li>
  );
}

/** Need against stock in one short line: the stock amount, "Short", or a dash when it can't be compared. */
function StockLine({ stat }: { stat: ColorStat | undefined }) {
  const { t, i18n } = useTranslation();
  if (!stat || stat.count === 0) return null;
  if (stat.stockState === "short") {
    return (
      <Badge variant="destructive" className="tabular-nums">
        {t("designs.stats.short")}
      </Badge>
    );
  }
  if (stat.stockState === "ok" && stat.stock) {
    const q = formatQuantity(stat.stock.quantity, stat.stock.unit, t(`enums.unit.${stat.stock.unit}`), i18n.language);
    return (
      <span className="text-xs text-muted-foreground tabular-nums">
        <span className="sr-only">{t("designs.stats.inStock")}: </span>
        {q}
      </span>
    );
  }
  return (
    <span className="text-xs text-muted-foreground" title={stat.stock ? t("designs.stats.unknownHint") : t("designs.stats.noStock")}>
      <span className="sr-only">{stat.stock ? t("designs.stats.unknown") : t("designs.stats.noStock")}</span>
      <span aria-hidden>–</span>
    </span>
  );
}
