import { SwatchBookIcon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Empty, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { Skeleton } from "~/components/ui/skeleton";
import { similarColors } from "~/lib/beading/similar";
import type { PaletteView } from "~/lib/designer/editor-state";
import { formatDeltaE } from "~/lib/format";
import { InStockOnlyFilter, useBeadSource } from "./bead-source";
import { type PaletteMenuAction, returnFocusToPaletteMenu } from "./palette-menu";
import { PaletteSwatch } from "./palette-swatch";
import type { PickerBead } from "./types";

/**
 * "Similar colours…" (spec #75): its item in a palette row's menu, and the dialog that item opens. Picking a Bead is
 * `onReplace` of that row, and closes the dialog.
 */
export function useSimilarColors(
  designId: string,
  palette: readonly PaletteView[],
  onReplace: (index: number, bead: PickerBead) => void,
): { action: (index: number) => PaletteMenuAction; dialog: React.ReactNode } {
  const { t } = useTranslation();
  // The entry itself is kept, not its index, so the dialog keeps its title while it closes.
  const [target, setTarget] = useState<PaletteView | null>(null);
  const [open, setOpen] = useState(false);
  const paletteBeadIds = useMemo(() => new Set(palette.flatMap((p) => (p.kind === "bead" ? [p.beadId] : []))), [palette]);

  const action = useCallback(
    (index: number): PaletteMenuAction => {
      const entry = palette[index];
      const item = {
        id: "similar",
        group: "colour" as const,
        label: t("designs.palette.actions.similar"),
        icon: SwatchBookIcon,
        onSelect: () => {
          setTarget(entry);
          setOpen(true);
        },
      };
      // A Bead with no colour shows as grey: there is nothing true to compare with.
      return entry.kind === "bead" && entry.bead?.colorHex === null
        ? { ...item, disabled: true, hint: t("designs.palette.actions.similarNoColor") }
        : item;
    },
    [palette, t],
  );

  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="flex max-h-[min(44rem,calc(100svh-2rem))] flex-col gap-4 sm:max-w-lg"
        onCloseAutoFocus={returnFocusToPaletteMenu}
      >
        <DialogHeader>
          <DialogTitle>{t("designs.palette.similarDialog.title", { name: target?.label })}</DialogTitle>
          <DialogDescription>{t("designs.palette.similarDialog.description")}</DialogDescription>
        </DialogHeader>
        {target && (
          <SimilarList
            designId={designId}
            target={target}
            paletteBeadIds={paletteBeadIds}
            onPick={(bead) => {
              onReplace(palette.indexOf(target), bead);
              setOpen(false);
            }}
          />
        )}
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );

  return { action, dialog };
}

/** The filter and the list. It lives inside the dialog's content, so each opening starts fresh. */
function SimilarList({
  designId,
  target,
  paletteBeadIds,
  onPick,
}: {
  designId: string;
  target: PaletteView;
  paletteBeadIds: ReadonlySet<string>;
  onPick: (bead: PickerBead) => void;
}) {
  const { t, i18n } = useTranslation();
  const { inStockOnly, setInStockOnly, beads } = useBeadSource(designId);
  // The Bead's colour as the catalog has it now; a Custom colour has only its own.
  const hex = (target.kind === "bead" ? target.bead?.colorHex : null) ?? target.hex;
  const ownBeadId = target.kind === "bead" ? target.beadId : null;
  const groups = useMemo(() => beads && similarColors(hex, beads, ownBeadId), [beads, hex, ownBeadId]);

  return (
    <>
      <InStockOnlyFilter checked={inStockOnly} onCheckedChange={setInStockOnly} />
      <div className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4" aria-busy={beads === undefined}>
        {beads === null ? (
          <p role="alert" className="text-destructive">
            {t("designs.palette.similarDialog.error")}
          </p>
        ) : !groups ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-11" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <Empty className="border border-dashed py-10">
            <EmptyHeader>
              <EmptyTitle className="text-sm font-normal text-muted-foreground">{t("designs.palette.similarDialog.empty")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-3 pb-1">
            {groups.map((group) => (
              <section key={group.band} className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-muted-foreground">{t(`designs.palette.similarDialog.bands.${group.band}`)}</h3>
                <ul className="flex flex-col">
                  {group.matches.map(({ bead, deltaE }) => (
                    <li key={bead.id}>
                      <button
                        type="button"
                        onClick={() => onPick(bead)}
                        className="flex w-full items-center gap-3 rounded-lg p-1.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11"
                      >
                        <PaletteSwatch hex={bead.colorHex ?? hex} className="size-8" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium">{bead.name}</span>
                          <span className="truncate text-xs text-muted-foreground tabular-nums">{bead.code}</span>
                        </span>
                        {paletteBeadIds.has(bead.id) && <Badge variant="outline">{t("designs.palette.replaceDialog.inPalette")}</Badge>}
                        <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                          {formatDeltaE(deltaE, i18n.language)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
