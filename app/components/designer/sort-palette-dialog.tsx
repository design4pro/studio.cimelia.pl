import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { PaletteSortBy, SortDirection } from "~/lib/beading/palette";
import { returnFocusToPaletteMenu } from "./palette-menu";

export type PaletteSort = { by: PaletteSortBy; direction: SortDirection; reassignSymbols: boolean };

/** Picking an order also sets its usual direction: the most used colour first, codes counting up. */
const OPTIONS: readonly { by: PaletteSortBy; usual: SortDirection }[] = [
  { by: "count", usual: "desc" },
  { by: "code", usual: "asc" },
  { by: "keep", usual: "asc" },
];
const START: PaletteSort = { by: "count", direction: "desc", reassignSymbols: false };

/** "Sort…" in the palette tools menu (spec #75). It starts afresh each time, so re-assigning symbols is always opt-in. */
export function SortPaletteDialog({
  open,
  onOpenChange,
  onSort,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSort: (sort: PaletteSort) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [sort, setSort] = useState(START);
  // Keeping the order without re-assigning would change nothing.
  const idle = sort.by === "keep" && !sort.reassignSymbols;

  useEffect(() => {
    if (open) setSort(START);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-md" onCloseAutoFocus={returnFocusToPaletteMenu}>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (idle) return;
            onSort(sort);
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("designs.palette.sortDialog.title")}</DialogTitle>
            <DialogDescription>{t("designs.palette.sortDialog.description")}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">{t("designs.palette.sortDialog.by")}</FieldLegend>
              <RadioGroup
                value={sort.by}
                onValueChange={(v) => {
                  const option = OPTIONS.find((o) => o.by === v);
                  if (option) setSort((s) => ({ ...s, by: option.by, direction: option.usual }));
                }}
              >
                {OPTIONS.map(({ by }) => (
                  <Field key={by} orientation="horizontal" touchRow>
                    <RadioGroupItem value={by} id={`${id}-${by}`} />
                    {/* A row with a hint lines up with its first line; one without stays centred in its 44 px touch
                        row, so the three labels sit evenly apart. */}
                    {by === "code" ? (
                      <FieldContent>
                        <FieldLabel htmlFor={`${id}-${by}`}>{t(`designs.palette.sortDialog.${by}`)}</FieldLabel>
                        <FieldDescription>{t("designs.palette.sortDialog.codeHint")}</FieldDescription>
                      </FieldContent>
                    ) : (
                      <FieldLabel htmlFor={`${id}-${by}`} className="items-center pointer-coarse:min-h-11">
                        {t(`designs.palette.sortDialog.${by}`)}
                      </FieldLabel>
                    )}
                  </Field>
                ))}
              </RadioGroup>
            </FieldSet>
            {sort.by !== "keep" && (
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={1}
                value={sort.direction}
                onValueChange={(v) => v && setSort((s) => ({ ...s, direction: v as SortDirection }))}
                aria-label={t("designs.palette.sortDialog.direction")}
              >
                {(["asc", "desc"] as const).map((direction) => (
                  <ToggleGroupItem key={direction} value={direction} className="pointer-coarse:h-11">
                    {t(`designs.palette.sortDialog.${direction}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
            <Field orientation="horizontal" touchRow>
              <Checkbox
                id={`${id}-reassign`}
                checked={sort.reassignSymbols}
                onCheckedChange={(v) => setSort((s) => ({ ...s, reassignSymbols: v === true }))}
              />
              <FieldContent>
                <FieldLabel htmlFor={`${id}-reassign`}>{t("designs.palette.sortDialog.reassign")}</FieldLabel>
                <FieldDescription>{t("designs.palette.sortDialog.reassignHint")}</FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
          <DialogFooter>
            {idle && (
              <p id={`${id}-idle`} className="order-last self-center text-sm text-pretty text-muted-foreground sm:order-none sm:mr-auto">
                {t("designs.palette.sortDialog.needTick")}
              </p>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit" disabled={idle} aria-describedby={idle ? `${id}-idle` : undefined}>
              {t("designs.palette.sortDialog.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
