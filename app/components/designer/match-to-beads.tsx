import { ArrowRightIcon, ReplaceAllIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldLabel } from "~/components/ui/field";
import { paletteBeadIds } from "~/lib/beading/palette";
import { type MatchSuggestion, matchSuggestions } from "~/lib/beading/similar";
import type { PaletteView } from "~/lib/designer/editor-state";
import { formatDeltaE } from "~/lib/format";
import { BeadSourceBody, InStockOnlyFilter, useBeadSource } from "./bead-source";
import { type PaletteMenuAction, returnFocusToPaletteMenu } from "./palette-menu";
import { PaletteSwatch } from "./palette-swatch";
import type { PickerBead } from "./types";

type Suggestion = MatchSuggestion<PaletteView, PickerBead>;

/**
 * "Match to beads…" (spec #75): its item in the palette tools menu, and the dialog that item opens. Apply gives
 * `onApply` the ticked rows, each a Palette index and the Bead for it, and closes the dialog. `joins`: whether colours
 * that end up on one Bead become one entry (only with one Colourway).
 */
export function useMatchToBeads(
  designId: string,
  palette: readonly PaletteView[],
  onApply: (rows: { index: number; bead: PickerBead }[]) => void,
  joins: boolean,
): { action: PaletteMenuAction; dialog: React.ReactNode } {
  const { t } = useTranslation();
  // The Palette as it was asked about, so the rows do not change while the dialog closes.
  const [asked, setAsked] = useState<readonly PaletteView[]>([]);
  const [open, setOpen] = useState(false);

  const action = useMemo((): PaletteMenuAction => {
    const item = {
      id: "matchToBeads",
      group: "colour" as const,
      label: t("designs.palette.actions.matchToBeads"),
      icon: ReplaceAllIcon,
      onSelect: () => {
        setAsked(palette);
        setOpen(true);
      },
    };
    return palette.some((p) => p.kind === "custom") ? item : { ...item, disabled: true, hint: t("designs.palette.actions.noCustom") };
  }, [palette, t]);

  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="flex max-h-[min(44rem,calc(100svh-2rem))] flex-col gap-4 sm:max-w-lg"
        onCloseAutoFocus={returnFocusToPaletteMenu}
      >
        <DialogHeader>
          <DialogTitle>{t("designs.palette.matchDialog.title")}</DialogTitle>
          <DialogDescription>
            {t(joins ? "designs.palette.matchDialog.description" : "designs.palette.matchDialog.descriptionColourways")}
          </DialogDescription>
        </DialogHeader>
        <MatchForm
          designId={designId}
          palette={asked}
          onApply={(ticked) => {
            onApply(ticked.map(({ entry, bead }) => ({ index: palette.indexOf(entry), bead })));
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );

  return { action, dialog };
}

/** The filter, the rows and the footer. It lives inside the dialog's content, so each opening starts fresh. */
function MatchForm({
  designId,
  palette,
  onApply,
}: {
  designId: string;
  palette: readonly PaletteView[];
  onApply: (ticked: Suggestion[]) => void;
}) {
  const { t } = useTranslation();
  const tickAllId = useId();
  const hintId = useId();
  const { inStockOnly, setInStockOnly, beads } = useBeadSource(designId);
  const suggestions = useMemo(() => beads && matchSuggestions(palette, beads), [beads, palette]);
  const inPaletteIds = useMemo(() => paletteBeadIds(palette), [palette]);
  // The Bead ticked for each entry: a row that offers another Bead (In stock only) is not ticked.
  const [ticks, setTicks] = useState<ReadonlyMap<PaletteView, string>>(new Map());
  const isTicked = ({ entry, bead }: Suggestion) => ticks.get(entry) === bead.id;
  const ticked = suggestions?.filter(isTicked) ?? [];

  const tick = (rows: readonly Suggestion[], on: boolean) =>
    setTicks((previous) => {
      const next = new Map(previous);
      for (const { entry, bead } of rows) {
        if (on) next.set(entry, bead.id);
        else next.delete(entry);
      }
      return next;
    });

  return (
    <>
      <InStockOnlyFilter checked={inStockOnly} onCheckedChange={setInStockOnly} />
      {suggestions && suggestions.length > 0 && (
        <Field orientation="horizontal" touchRow className="w-auto border-b pb-2 pl-1.5">
          <Checkbox
            className="pointer-coarse:after:-inset-y-3.5"
            id={tickAllId}
            checked={ticked.length === suggestions.length}
            onCheckedChange={(c) => tick(suggestions, c === true)}
          />
          <FieldLabel htmlFor={tickAllId} className="font-normal pointer-coarse:min-h-11">
            {t("designs.palette.matchDialog.tickAll")}
          </FieldLabel>
        </Field>
      )}
      <BeadSourceBody found={suggestions} empty={t("designs.palette.matchDialog.empty")}>
        {(rows) => (
          <ul className="flex flex-col pb-1">
            {rows.map((suggestion) => (
              <li key={suggestion.entry.symbol}>
                <MatchRow
                  {...suggestion}
                  inPalette={inPaletteIds.has(suggestion.bead.id)}
                  checked={isTicked(suggestion)}
                  onCheckedChange={(on) => tick([suggestion], on)}
                />
              </li>
            ))}
          </ul>
        )}
      </BeadSourceBody>
      <DialogFooter className="sm:items-center">
        {/* The footer stacks in reverse on phones: order-last puts the reason on top, right above Apply. */}
        {ticked.length === 0 && (
          <p id={hintId} className="order-last text-pretty text-muted-foreground sm:order-none sm:mr-auto">
            {t("designs.palette.matchDialog.tickHint")}
          </p>
        )}
        <DialogClose asChild>
          <Button variant="outline">{t("designs.settings.cancel")}</Button>
        </DialogClose>
        <Button disabled={ticked.length === 0} aria-describedby={ticked.length === 0 ? hintId : undefined} onClick={() => onApply(ticked)}>
          {t("designs.palette.matchDialog.apply", { number: ticked.length })}
        </Button>
      </DialogFooter>
    </>
  );
}

/** One Custom colour and the Bead nearest to it. The whole row ticks. */
function MatchRow({
  entry,
  bead,
  deltaE,
  inPalette,
  checked,
  onCheckedChange,
}: Suggestion & { inPalette: boolean; checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  return (
    <label htmlFor={id} className="flex w-full cursor-pointer items-center gap-2 rounded-lg p-1.5 hover:bg-muted pointer-coarse:min-h-11">
      <Checkbox id={id} checked={checked} onCheckedChange={(c) => onCheckedChange(c === true)} />
      <PaletteSwatch hex={entry.hex} symbol={entry.symbol} className="ml-1 size-8" />
      <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
      <PaletteSwatch hex={bead.colorHex ?? entry.hex} className="size-8" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-xs text-muted-foreground">{entry.label}</span>
        <span className="truncate font-medium">{bead.name}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="truncate tabular-nums">{bead.code}</span>
          {inPalette && <Badge variant="outline">{t("designs.palette.replaceDialog.inPalette")}</Badge>}
        </span>
      </span>
      <span className="shrink-0 text-right text-muted-foreground tabular-nums">{formatDeltaE(deltaE, i18n.language)}</span>
    </label>
  );
}
