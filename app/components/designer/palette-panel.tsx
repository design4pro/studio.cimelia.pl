import {
  ArchiveIcon,
  DiameterIcon,
  EllipsisIcon,
  EllipsisVerticalIcon,
  type LucideIcon,
  PaletteIcon,
  PlusIcon,
  SwatchBookIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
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
import { Button } from "~/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import type { Bead3dDesign } from "~/lib/beading/bead-3d";
import { countParams, formatNumber } from "~/lib/format";
import { cn } from "~/lib/utils";
import { MAX_COLORS } from "~/lib/beading/grid";
import { BeadPreviewButton, BeadPreviewRow } from "./bead-preview";
import { PALETTE_TOOLS_MENU, PaletteMenu, type PaletteMenuAction } from "./palette-menu";
import { usePaletteReorder, type RowDrag } from "./palette-reorder";
import { PaletteSwatch } from "./palette-swatch";
import {
  type PaletteState,
  type PaletteStateIcon,
  paletteStateLabel,
  paletteStates,
  paletteStatus,
  rowStatusState,
} from "./palette-status";
import { SymbolPicker } from "./symbol-picker";
import type { ColorStat, PaletteView } from "./types";

export type PalettePanelProps = {
  palette: PaletteView[];
  /** From `designStats`, same order as `palette`. May lag a frame behind while painting (deferred). */
  stats: ColorStat[];
  active: number;
  /** The design's bead size, e.g. "11/0", for the "other size" hint, and its shape, for the 3D view of a bead whose own is neither round nor cylinder. */
  design: Bead3dDesign;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
  onAddBead: () => void;
  onAddCustom: () => void;
  /** Change a colour's chart symbol (`setSymbol`). Each row gets a symbol picker only when this is passed (2b.6). */
  onSymbol?: (index: number, symbol: string) => void;
  /** Items of one row's "⋯" menu (Replace…, Similar colours…, Move up, Move down). No items, no menu. */
  rowActions?: (index: number) => readonly PaletteMenuAction[];
  /** Items of the palette tools "⋯" menu beside the add buttons (Match to beads…, Sort…, Remove unused…). No items, no menu. */
  toolActions?: readonly PaletteMenuAction[];
  /** Move a colour to another place (`moveColor`). Each row gets a drag handle only when this is passed. */
  onMove?: (from: number, to: number) => void;
};

/** Plan §3.12 palette panel: pick the colour to paint with, see need against stock, add and remove colours. */
export function PalettePanel({
  palette,
  stats,
  active,
  design,
  onSelect,
  onRemove,
  onAddBead,
  onAddCustom,
  onSymbol,
  rowActions,
  toolActions = [],
  onMove,
}: PalettePanelProps) {
  const { t, i18n } = useTranslation();
  const [removing, setRemoving] = useState<number | null>(null);
  const reorder = usePaletteReorder(palette, onMove);
  const keys = rowKeys(palette);
  const full = palette.length >= MAX_COLORS;
  const removingEntry = removing == null ? null : palette[removing];
  const removingCount = removing == null ? 0 : (stats[removing]?.count ?? 0);

  const askRemove = (i: number) => {
    if ((stats[i]?.count ?? 0) > 0) setRemoving(i);
    else onRemove(i);
  };

  const addButtons = (
    <>
      <Button variant="outline" size="sm" className="min-w-0 flex-1" onClick={onAddBead} disabled={full}>
        <SwatchBookIcon data-icon="inline-start" />
        <span className="truncate">{t("designs.palette.addBead")}</span>
      </Button>
      <Button variant="outline" size="sm" className="min-w-0 flex-1" onClick={onAddCustom} disabled={full}>
        <PlusIcon data-icon="inline-start" />
        <span className="truncate">{t("designs.palette.addCustom")}</span>
      </Button>
    </>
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
        <EmptyContent>
          <div className="flex w-full gap-2">{addButtons}</div>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {addButtons}
        <PaletteMenu
          id={PALETTE_TOOLS_MENU}
          actions={toolActions}
          trigger={
            <Button
              variant="outline"
              size="icon-sm"
              className="shrink-0"
              aria-label={t("designs.palette.toolsMenu")}
              title={t("designs.palette.toolsMenu")}
            >
              <EllipsisIcon />
            </Button>
          }
        />
      </div>
      <ul ref={reorder.listRef} role="radiogroup" aria-label={t("designs.palette.title")} className="-mx-1 flex flex-col">
        {palette.map((entry, i) => (
          <PaletteRow
            key={keys[i]}
            entry={entry}
            stat={stats[i]}
            active={i === active}
            design={design}
            onSelect={() => onSelect(i)}
            onRemove={() => askRemove(i)}
            symbolPicker={onSymbol && <SymbolPicker palette={palette} index={i} onPick={(symbol) => onSymbol(i, symbol)} />}
            menu={
              rowActions && (
                <PaletteMenu
                  id={`row-${i}`}
                  actions={rowActions(i)}
                  label={entry.label}
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="shrink-0 text-muted-foreground opacity-70 group-hover/row:opacity-100 hover:text-foreground aria-expanded:opacity-100"
                      aria-label={t("designs.palette.rowMenu", { name: entry.label, symbol: entry.symbol })}
                    >
                      <EllipsisVerticalIcon />
                    </Button>
                  }
                />
              )
            }
            dragHandle={reorder.handle(i)}
            drag={reorder.row(i)}
          />
        ))}
      </ul>
      {reorder.announcement}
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
            <AlertDialogCancel>{t("designs.settings.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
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

/**
 * A React key per row that stays with its colour through a reorder and a new symbol, so a row (and the focus in it) is
 * never handed to another colour. Entries that look the same (one Bead twice, or Custom colours of one hex and name)
 * are told apart by which comes first.
 */
function rowKeys(palette: readonly PaletteView[]): string[] {
  const seen = new Map<string, number>();
  return palette.map((entry) => {
    const look = entry.kind === "bead" ? `b-${entry.beadId}` : `c-${entry.hex}-${entry.label}`;
    const n = seen.get(look) ?? 0;
    seen.set(look, n + 1);
    return `${look}-${n}`;
  });
}

function PaletteRow({
  entry,
  stat,
  active,
  design,
  onSelect,
  onRemove,
  symbolPicker,
  menu,
  dragHandle,
  drag,
}: {
  entry: PaletteView;
  stat: ColorStat | undefined;
  active: boolean;
  design: Bead3dDesign;
  onSelect: () => void;
  onRemove: () => void;
  /** Sits between the row's radio and its remove button (a button can't hold another button). */
  symbolPicker?: React.ReactNode;
  /** The row's "⋯" menu (`PaletteMenu`), between the symbol picker and the remove button. */
  menu?: React.ReactNode;
  /** First in the row, before the radio. */
  dragHandle?: React.ReactNode;
  drag: RowDrag;
}) {
  const { t, i18n } = useTranslation();
  const count = stat?.count ?? 0;
  const states = paletteStates(paletteStatus(entry, stat, design.beadSize));
  // Every state, in words, for the radio's accessible name and the icon's tooltip; the popover spells them out too.
  const words = states.map((state) => paletteStateLabel(state, t));

  return (
    <BeadPreviewRow
      entry={entry}
      stat={stat}
      design={design}
      className={cn(
        // The controls touch each other (28 px with a mouse, 44 px on touch), leaving the name more room; the radio keeps
        // `pr-2` before the symbol picker.
        "group/row relative flex items-center rounded-lg px-1 transition-colors",
        active ? "bg-accent ring-1 ring-foreground/15" : "hover:bg-muted/60",
        drag.dragged && "bg-muted",
      )}
    >
      {drag.line && (
        <span
          aria-hidden
          data-drop-line
          className={cn("pointer-events-none absolute inset-x-1 z-10 h-0.5 bg-primary", drag.line === "before" ? "-top-px" : "-bottom-px")}
        />
      )}
      {dragHandle}
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-2 pr-2 pl-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-14"
      >
        <PaletteSwatch
          hex={entry.hex}
          symbol={entry.symbol}
          className={cn(active && "ring-2 ring-foreground ring-offset-2 ring-offset-accent")}
        />
        {/* Two lines before it is cut: the side column leaves the name little width beside five controls. */}
        <span data-palette-name className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-medium break-words">
          {entry.label}
        </span>
        {/* The count, with the one status icon under it: no wider than the count, so it never takes the name's room. */}
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span data-palette-count className="text-sm font-medium tabular-nums">
            {formatNumber(count, i18n.language, 0)}
          </span>
          <StatusIcon state={rowStatusState(states)} title={words.join("\n")} />
        </span>
        {words.length > 0 && <span className="sr-only">{words.join(", ")}</span>}
      </button>
      {symbolPicker}
      <BeadPreviewButton />
      {menu}
      <Button
        variant="ghost"
        size="icon-sm"
        className="shrink-0 text-muted-foreground opacity-70 group-hover/row:opacity-100 hover:text-foreground"
        aria-label={t("designs.palette.remove", { name: entry.label, symbol: entry.symbol })}
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </BeadPreviewRow>
  );
}

const STATE_ICONS: Record<PaletteStateIcon, LucideIcon> = {
  alert: TriangleAlertIcon,
  diameter: DiameterIcon,
  archive: ArchiveIcon,
};

/**
 * The row's one status mark: the state `rowStatusState` picks (short of stock first, then another size, then archived).
 * Decorative to a screen reader (the radio says the states in words); the preview popover spells them out.
 */
function StatusIcon({ state, title }: { state: PaletteState | null; title: string }) {
  if (!state?.icon) return null;
  const Icon = STATE_ICONS[state.icon];
  return (
    <span
      aria-hidden
      title={title}
      data-palette-status
      className={cn("flex", state.tone === "warning" ? "text-warning" : "text-muted-foreground")}
    >
      <Icon className="size-3.5" />
    </span>
  );
}
