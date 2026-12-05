import { ArrowDownToLineIcon, ArrowLeftToLineIcon, ArrowRightToLineIcon, ArrowUpToLineIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { MAX_CELLS, MAX_COLS, MAX_ROWS, type Edges } from "~/lib/beading/grid";
import { minCols, stitchRules } from "~/lib/beading/stitches";
import type { Stitch } from "~/lib/domain";
import { countParams, formatNumber } from "~/lib/format";

type Edge = keyof Edges;
type Change = "add" | "remove";

/** Why a resize can't be applied, or null when it can. "pairs": an odd count on peyote's left or brick's top edge. */
type Problem = "count" | "pairs" | "tooBig" | "tooSmall" | null;

/** The edge where peyote (left) or brick (top) changes only in pairs, so the stagger stays put; else null. */
function pairedEdge(stitch: Stitch): Edge | null {
  return stitch === "peyote" ? "left" : stitch === "brick" ? "top" : null;
}

/** The edges for one resize: `count` rows or columns added (positive) or removed (negative) at one edge. */
export function resizeEdges(edge: Edge, change: Change, count: number): Edges {
  const edges: Edges = { top: 0, bottom: 0, left: 0, right: 0 };
  edges[edge] = change === "add" ? count : -count;
  return edges;
}

function check(stitch: Stitch, cols: number, rows: number, countText: string, edge: Edge, change: Change) {
  const count = Number(countText);
  if (!/^\d+$/.test(countText.trim()) || !Number.isInteger(count) || count < 1) return { next: null, problem: "count" as Problem };
  const edges = resizeEdges(edge, change, count);
  const next = { cols: cols + edges.left + edges.right, rows: rows + edges.top + edges.bottom };
  if (next.cols < minCols(stitch) || next.rows < 1) return { next, problem: "tooSmall" as Problem };
  if (!stitchRules(stitch, cols, rows).resizeAllowed(edges)) return { next, problem: "pairs" as Problem };
  if (next.cols > MAX_COLS || next.rows > MAX_ROWS || next.cols * next.rows > MAX_CELLS) return { next, problem: "tooBig" as Problem };
  return { next, problem: null as Problem };
}

export type ResizeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The design's stitch: loom, peyote, brick or stringing. */
  stitch: Stitch;
  /** The current size, from `state.doc.grid` (not the loader's design, which is stale after a resize). */
  cols: number;
  rows: number;
  /** One resize. The dialog closes itself after calling this; the reducer's `resize` action makes it one undo step. */
  onApply: (edges: Edges) => void;
};

/**
 * "Resize grid" (plan §3.15.7, B6): pick an edge (stringing: start or end), add or remove, and how many. The new
 * size shows live, with the limit message instead when it is out of range; "Resize" is disabled until it fits.
 * Peyote's left edge and brick's top edge change only in pairs (`stitchRules(…).resizeAllowed`, plan 3a §3.2):
 * there the steppers move by 2, an odd count is shown as the reason, and the pair rule is noted under the size.
 * The size reads "columns × rows" with rows as a beader counts them (peyote: 2 per grid row).
 */
export function ResizeDialog({ open, onOpenChange, stitch, cols, rows, onApply }: ResizeDialogProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const strand = stitch === "stringing";
  const paired = pairedEdge(stitch);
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

  const { next, problem } = check(stitch, cols, rows, countText, edge, change);
  const pairs = edge === paired;
  const pairHint = stitch === "peyote" ? t("designs.resize.peyotePairs") : t("designs.resize.brickPairs");
  const rowsEdge = edge === "top" || edge === "bottom";
  const countLabel = strand
    ? t("designs.editor.resize.countBeads")
    : rowsEdge
      ? stitch === "peyote"
        ? t("designs.resize.countRowPairs")
        : t("designs.editor.resize.countRows")
      : t("designs.editor.resize.countCols");
  const message =
    problem === "count"
      ? t("designs.editor.resize.countInvalid")
      : problem === "tooBig"
        ? t(strand ? "designs.editor.resize.tooBigStrand" : "designs.editor.resize.tooBig")
        : problem === "tooSmall"
          ? t(strand ? "designs.editor.resize.tooSmallStrand" : "designs.editor.resize.tooSmall")
          : problem === "pairs"
            ? pairHint
            : null;
  const size = (c: number, r: number) =>
    strand
      ? t("designs.palette.beads", countParams(r, lang))
      : `${formatNumber(c, lang, 0)} × ${formatNumber(stitchRules(stitch, c, r).chartRowCount, lang, 0)}`;
  const minCount = pairs ? 2 : 1;
  /** On a paired edge the steppers move by 2 and land on even counts (3 → 4 up, 3 → 2 down). */
  const step = (dir: 1 | -1) => {
    const raw = Number(countText);
    const n = Number.isInteger(raw) ? raw : minCount;
    const next = pairs ? (n % 2 === 1 ? n + dir : n + 2 * dir) : n + dir;
    setCountText(String(Math.max(minCount, next)));
  };
  const pickEdge = (v: Edge) => {
    setEdge(v);
    // A paired edge starts from an even count, so switching to it never lands on a refused resize.
    const n = Number(countText);
    if (v === paired && Number.isInteger(n) && n % 2 === 1) setCountText(String(n + 1));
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
                  <ToggleGroupItem key={id} value={id} className="tap-target w-full justify-start pointer-coarse:min-h-11">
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
                <ToggleGroupItem value="add" className="tap-target w-full pointer-coarse:min-h-11">
                  <PlusIcon data-icon="inline-start" />
                  {t("designs.editor.resize.add")}
                </ToggleGroupItem>
                <ToggleGroupItem value="remove" className="tap-target w-full pointer-coarse:min-h-11">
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
                    className="tap-target"
                    aria-label={t("designs.editor.resize.decrease")}
                    onClick={() => step(-1)}
                    disabled={Number(countText) <= minCount}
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
                  <InputGroupButton
                    size="icon-xs"
                    className="tap-target"
                    aria-label={t("designs.editor.resize.increase")}
                    onClick={() => step(1)}
                  >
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
                  <span className="text-muted-foreground">{size(cols, rows)}</span>
                  <span aria-hidden className="text-muted-foreground">
                    →
                  </span>
                  <span className="font-medium">{next && size(next.cols, next.rows)}</span>
                </span>
                {pairs && <span className="text-xs text-muted-foreground">{pairHint}</span>}
              </>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" className="tap-target" onClick={() => onOpenChange(false)}>
              {t("designs.settings.cancel")}
            </Button>
            <Button type="submit" className="tap-target" disabled={!!problem}>
              {t("designs.editor.resize.apply")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
