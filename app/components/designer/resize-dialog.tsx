import { ArrowDownToLineIcon, ArrowLeftToLineIcon, ArrowRightToLineIcon, ArrowUpToLineIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { Edges } from "~/lib/beading/grid";
import { checkResize, resizeEdges, resizeStep, snapCount, type Change, type Edge } from "~/lib/designer/resize";
import { stitchRules } from "~/lib/beading/stitches";
import type { Stitch } from "~/lib/domain";
import { countParams } from "~/lib/format";
import { sizeLabel } from "./size-label";

export type ResizeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The design's stitch: loom, peyote, brick or stringing. */
  stitch: Stitch;
  /** The design's Drop count (peyote and brick; 1 for the other stitches). Fixed for the life of the design. */
  drop: number;
  /** The current size, from `state.doc.grid` (not the loader's design, which is stale after a resize). */
  cols: number;
  rows: number;
  /** The brick design's Fringe length, from `state.doc` (default 0): the bottom edge changes it (ADR 0010). */
  fringeRows?: number;
  /** One resize. The dialog closes itself after calling this; the reducer's `resize` action makes it one undo step. */
  onApply: (edges: Edges) => void;
};

/**
 * "Resize grid" (plan §3.15.7, B6): pick an edge (stringing: start or end), add or remove, and how many. The new
 * size shows live, with the limit message instead when it is out of range; "Resize" is disabled until it fits.
 * Peyote's left edge and brick's top edge change only in pairs, and a multi-drop peyote or brick keeps whole Stitch groups
 * (`resizeStep`, `stitchRules(…).resizeAllowed`, plan 3a §3.2, ADR 0010): on such an edge the steppers move by the
 * edge's step, a count that is not a multiple of it is shown as the reason, and the step is noted under the size.
 * The size reads "columns × rows" with rows as a beader counts them (peyote: 2 per grid row).
 */
export function ResizeDialog({ open, onOpenChange, stitch, drop, cols, rows, fringeRows = 0, onApply }: ResizeDialogProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const strand = stitch === "stringing";
  const [edge, setEdge] = useState<Edge>("bottom");
  const [change, setChange] = useState<Change>("add");
  const [countText, setCountText] = useState("1");
  const countId = useId();
  const errorId = useId();

  // Each opening starts from the same defaults: add 1 at the bottom (the end of a strand).
  useEffect(() => {
    if (!open) return;
    setEdge("bottom");
    setChange("add");
    setCountText("1");
  }, [open]);

  const { next, problem } = checkResize({ stitch, drop, cols, rows, fringeRows, countText, edge, change });
  // The bottom edge of a brick design with Fringe: its rows are Fringe rows, so it changes the Fringe length (ADR 0010).
  const bottomIsFringe = stitch === "brick" && fringeRows > 0 && edge === "bottom";
  const step = resizeStep(stitch, drop, edge);
  const stepped = step > 1;
  // What the edge's step is for: peyote's left edge keeps the stagger, its right edge keeps whole Stitch groups, and
  // brick's top edge keeps the row pairs while its left and right edges keep whole Stitch groups.
  const stepHint =
    stitch === "brick"
      ? edge === "top"
        ? t(drop > 1 ? "designs.resize.brickPairsGroup" : "designs.resize.brickPairs")
        : t("designs.resize.brickStep", { count: step })
      : drop === 1
        ? t("designs.resize.peyotePairs")
        : edge === "left"
          ? t("designs.resize.peyoteStepLeft", { count: step })
          : t("designs.resize.peyoteStepRight", { count: step });
  const rowsEdge = edge === "top" || edge === "bottom";
  const countLabel = strand
    ? t("designs.editor.resize.countBeads")
    : rowsEdge
      ? stitch === "peyote"
        ? t("designs.resize.countRowPairs")
        : t("designs.editor.resize.countRows")
      : t("designs.editor.resize.countCols");
  const tooSmall = strand
    ? t("designs.editor.resize.tooSmallStrand")
    : drop > 1
      ? t("designs.resize.tooSmallGroups", { count: drop })
      : t("designs.editor.resize.tooSmall");
  const message =
    problem === "count"
      ? t("designs.editor.resize.countInvalid")
      : problem === "tooBig"
        ? t(strand ? "designs.editor.resize.tooBigStrand" : "designs.editor.resize.tooBig")
        : problem === "tooSmall"
          ? tooSmall
          : problem === "noBody"
            ? t("designs.resize.noBody")
            : problem === "pairs"
              ? stepHint
              : null;
  const size = (c: number, r: number, fringe: number) =>
    strand
      ? t("designs.palette.beads", countParams(r, lang))
      : sizeLabel(t, lang, stitchRules({ stitch, cols: c, rows: r, drop, fringeRows: fringe }));
  /** On a stepped edge the steppers move by the step and land on its multiples (3 → 4 up, 3 → 2 down for a step of 2). */
  const stepCount = (dir: 1 | -1) => {
    const raw = Number(countText);
    setCountText(String(snapCount(Number.isInteger(raw) ? raw : step, step, dir)));
  };
  const pickEdge = (v: Edge) => {
    setEdge(v);
    // A stepped edge starts from a multiple of its step, so switching to it never lands on a refused resize.
    const n = Number(countText);
    const to = resizeStep(stitch, drop, v);
    if (Number.isInteger(n) && n % to !== 0) setCountText(String(Math.ceil(n / to) * to));
  };

  const edges: { id: Edge; label: string; icon: typeof ArrowUpToLineIcon }[] = strand
    ? [
        { id: "top", label: t("designs.editor.resize.start"), icon: ArrowLeftToLineIcon },
        { id: "bottom", label: t("designs.editor.resize.end"), icon: ArrowRightToLineIcon },
      ]
    : [
        { id: "top", label: t("designs.editor.resize.top"), icon: ArrowUpToLineIcon },
        { id: "bottom", label: t("designs.editor.resize.bottom"), icon: ArrowDownToLineIcon },
        { id: "left", label: t("designs.editor.resize.left"), icon: ArrowLeftToLineIcon },
        { id: "right", label: t("designs.editor.resize.right"), icon: ArrowRightToLineIcon },
      ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (problem) return;
            onApply(resizeEdges(edge, change, Number(countText)));
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("designs.editor.resize.title")}</DialogTitle>
            <DialogDescription>
              {t(strand ? "designs.editor.resize.descriptionStrand" : "designs.editor.resize.description")}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">{t("designs.editor.resize.edge")}</FieldLegend>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={1}
                value={edge}
                onValueChange={(v) => v && pickEdge(v as Edge)}
                aria-label={t("designs.editor.resize.edge")}
                className="grid w-full grid-cols-2 sm:auto-cols-fr sm:grid-flow-col"
              >
                {edges.map(({ id, label, icon: Icon }) => (
                  <ToggleGroupItem key={id} value={id} className="w-full justify-start pointer-coarse:min-h-11">
                    <Icon data-icon="inline-start" />
                    {label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </FieldSet>
            <FieldSet>
              <FieldLegend variant="label">{t("designs.editor.resize.change")}</FieldLegend>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={1}
                value={change}
                onValueChange={(v) => v && setChange(v as Change)}
                aria-label={t("designs.editor.resize.change")}
                className="grid w-full grid-cols-2"
              >
                <ToggleGroupItem value="add" className="w-full pointer-coarse:min-h-11">
                  <PlusIcon data-icon="inline-start" />
                  {t("designs.editor.resize.add")}
                </ToggleGroupItem>
                <ToggleGroupItem value="remove" className="w-full pointer-coarse:min-h-11">
                  <MinusIcon data-icon="inline-start" />
                  {t("designs.editor.resize.remove")}
                </ToggleGroupItem>
              </ToggleGroup>
            </FieldSet>
            <Field data-invalid={problem === "count" || problem === "pairs" || undefined}>
              <FieldLabel htmlFor={countId}>{countLabel}</FieldLabel>
              <InputGroup className="pointer-coarse:h-11">
                <InputGroupAddon>
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={t("designs.editor.resize.decrease")}
                    onClick={() => stepCount(-1)}
                    disabled={Number(countText) <= step}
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
                  aria-invalid={problem === "count" || problem === "pairs" || undefined}
                  aria-describedby={errorId}
                  className="text-center tabular-nums"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton size="icon-xs" aria-label={t("designs.editor.resize.increase")} onClick={() => stepCount(1)}>
                    <PlusIcon />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
          </FieldGroup>

          {/* Live result: old size → new size, or the reason it can't be done. */}
          <div id={errorId} aria-live="polite" className="flex min-h-12 flex-col justify-center gap-0.5 rounded-lg bg-muted px-3 py-2">
            {message ? (
              <FieldError className="text-sm">{message}</FieldError>
            ) : (
              <>
                <span className="text-xs text-muted-foreground">
                  {t(strand ? "designs.editor.resize.summaryStrand" : "designs.editor.resize.summary")}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                  <span className="text-muted-foreground">{size(cols, rows, fringeRows)}</span>
                  <span aria-hidden className="text-muted-foreground">
                    →
                  </span>
                  <span className="font-medium">{next && size(next.cols, next.rows, next.fringeRows)}</span>
                </span>
                {stepped && <span className="text-xs text-muted-foreground">{stepHint}</span>}
                {bottomIsFringe && <span className="text-xs text-muted-foreground">{t("designs.resize.fringeBottom")}</span>}
              </>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit" disabled={!!problem}>
              {t("designs.editor.resize.apply")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
