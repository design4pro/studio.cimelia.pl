import { MinusIcon, PlusIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { stitchRules } from "~/lib/beading/stitches";
import { checkFringeLength } from "~/lib/designer/resize";
import { sizeLabel } from "./size-label";

export type FringeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The Drop count of the brick design (its Fringe is one strand per column at any Drop count). */
  drop: number;
  /** The current size and Fringe length, from `state.doc` (not the loader's design, which is stale after a change). */
  cols: number;
  rows: number;
  fringeRows: number;
  /** The wanted Fringe length. The dialog closes itself after calling this; the reducer's `setFringe` makes it one undo step. */
  onApply: (fringeRows: number) => void;
};

/**
 * "Fringe length" (ADR 0010, ticket #148): brick only, 0 for none, set here and not in the settings. The Fringe is set by
 * adding or removing rows at the bottom, so the body keeps its rows; the new size shows live, with the reason instead when
 * it cannot be done. The apply button is disabled until the length is a whole number that fits.
 */
export function FringeDialog({ open, onOpenChange, drop, cols, rows, fringeRows, onApply }: FringeDialogProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [countText, setCountText] = useState(String(fringeRows));
  const countId = useId();
  const errorId = useId();

  // Each opening starts from the current length.
  useEffect(() => {
    if (open) setCountText(String(fringeRows));
  }, [open, fringeRows]);

  const { next, problem } = checkFringeLength({ cols, rows, fringeRows, countText });
  const size = (r: number, fringe: number) => sizeLabel(t, lang, stitchRules({ stitch: "brick", cols, rows: r, drop, fringeRows: fringe }));
  const message =
    problem === "count" ? t("designs.editor.fringe.countInvalid") : problem === "tooBig" ? t("designs.editor.fringe.tooBig") : null;
  const stepBy = (dir: 1 | -1) => {
    const raw = Number(countText);
    setCountText(String(Math.max(0, (Number.isInteger(raw) ? raw : fringeRows) + dir)));
  };
  const unchanged = next != null && next.fringeRows === fringeRows;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (problem || !next) return;
            if (!unchanged) onApply(next.fringeRows);
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("designs.editor.fringe.title")}</DialogTitle>
            <DialogDescription>{t("designs.editor.fringe.description")}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={problem === "count" || undefined}>
              <FieldLabel htmlFor={countId}>{t("designs.editor.fringe.count")}</FieldLabel>
              {/* At least 44 px high on every screen (spec #137, story 52), not only on touch. */}
              <InputGroup className="h-11">
                <InputGroupAddon>
                  <InputGroupButton
                    size="icon-sm"
                    aria-label={t("designs.editor.fringe.decrease")}
                    onClick={() => stepBy(-1)}
                    disabled={Number(countText) <= 0}
                    className="size-10"
                  >
                    <MinusIcon />
                  </InputGroupButton>
                </InputGroupAddon>
                <InputGroupInput
                  id={countId}
                  inputMode="numeric"
                  autoComplete="off"
                  value={countText}
                  onChange={(e) => setCountText(e.target.value)}
                  aria-invalid={problem === "count" || undefined}
                  aria-describedby={errorId}
                  className="h-11 text-center tabular-nums"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-sm"
                    aria-label={t("designs.editor.fringe.increase")}
                    onClick={() => stepBy(1)}
                    className="size-10"
                  >
                    <PlusIcon />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
          </FieldGroup>

          {/* Live result: old size → new size, or the reason it can't be done. */}
          <div id={errorId} aria-live="polite" className="flex min-h-12 flex-col justify-center gap-0.5 rounded-lg bg-muted px-3 py-2">
            {message || !next ? (
              <FieldError className="text-sm">{message}</FieldError>
            ) : (
              <>
                <span className="text-xs text-muted-foreground">{t("designs.editor.fringe.summary")}</span>
                <span className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                  <span className="text-muted-foreground">{size(rows, fringeRows)}</span>
                  <span aria-hidden className="text-muted-foreground">
                    →
                  </span>
                  <span className="font-medium">{size(next.rows, next.fringeRows)}</span>
                </span>
              </>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="min-h-11">
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit" disabled={!!problem} className="min-h-11">
              {t("designs.editor.fringe.apply")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
