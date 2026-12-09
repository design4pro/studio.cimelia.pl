import { ArrowDownLeftIcon, ArrowDownRightIcon, ArrowUpLeftIcon, ArrowUpRightIcon, CopyIcon } from "lucide-react";
import { useId, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { FieldDescription, FieldLegend, FieldSet } from "~/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { stitchRules, type Corner, type StartMethod } from "~/lib/beading/stitches";
import { formatWordChart, wordChart, type WordChartWords } from "~/lib/beading/word-chart";
import type { Stitch } from "~/lib/domain";
import { formatNumber } from "~/lib/format";
import { PaletteSwatch } from "./palette-swatch";

const CORNER_ICON: Record<Corner, typeof ArrowUpLeftIcon> = {
  "top-left": ArrowUpLeftIcon,
  "top-right": ArrowUpRightIcon,
  "bottom-left": ArrowDownLeftIcon,
  "bottom-right": ArrowDownRightIcon,
};

/** What the legend needs of a palette entry (`PaletteView` fits). `code` is absent on a custom colour. */
export type WordChartPaletteEntry = { symbol: string; hex: string; label: string; code?: string | null };

export type WordChartDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The design's name: the first line of the copied text. */
  name: string;
  /** The design's stitch: loom, peyote, brick or stringing. */
  stitch: Stitch;
  /** The design's Drop count (1 for every stitch but a multi-drop peyote or brick). */
  drop: number;
  /** The design's Fringe rows (brick only, 0 for none): its strands are read after the body, one Line each (D14). */
  fringeRows?: number;
  /** The current grid (`state.doc.grid`), unsaved edits included. */
  cols: number;
  rows: number;
  cells: Int8Array;
  /** `state.doc.palette`, in palette order (cell value v is entry v). */
  palette: readonly WordChartPaletteEntry[];
  /**
   * The start corner, held by the editor for the session (plan 3a §3.5): default `stitchRules(…).startCorners[0]`,
   * reset to it when a resize makes it invalid. A corner that is not valid here is shown as that default.
   */
  corner: Corner;
  onCornerChange: (corner: Corner) => void;
  /**
   * The control that opened the dialog; focus goes back to it on close (Esc, Close, the X, a click outside).
   * Needed because the dialog has no `DialogTrigger`: Radix would otherwise drop focus to `<body>`.
   */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Word chart (plan beadbrush-parity-phase-3a §3.8): the bead list row by row, read from a start corner.
 * Start-corner picker (only the valid corners; none for a strand), a Start-method picker with a hint (peyote and
 * brick only; today's start is selected first, #145), the legend
 * with swatches, then the exact text Copy puts on the clipboard, in a `<pre>` that scrolls inside the dialog
 * (never wider than the dialog at 375 px). Built only while open, from the editor's current grid.
 * Copy: `navigator.clipboard.writeText`; on success a toast, on refusal an error toast and the text is selected
 * so the user can copy it by hand.
 */
export function WordChartDialog({
  open,
  onOpenChange,
  name,
  stitch,
  drop,
  fringeRows,
  cols,
  rows,
  cells,
  palette,
  corner,
  onCornerChange,
  returnFocusRef,
}: WordChartDialogProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const preRef = useRef<HTMLPreElement>(null);
  const legendId = useId();
  const chartId = useId();

  const rules = useMemo(() => stitchRules({ stitch, cols, rows, drop, fringeRows }), [stitch, cols, rows, drop, fringeRows]);
  const start = rules.startCorners.includes(corner) ? corner : rules.startCorners[0];
  // The Start method is kept for the session, here: nothing outside the dialog reads it yet (#146 stores it in
  // Progress). A stitch with none (loom, stringing) reads with no method; a pick the stitch does not have is today's start.
  const [pickedMethod, setPickedMethod] = useState<StartMethod | undefined>(undefined);
  const method = pickedMethod !== undefined && rules.startMethods.includes(pickedMethod) ? pickedMethod : rules.startMethods[0];

  const words: WordChartWords = useMemo(
    () => ({
      row: (n) => t("designs.wordChart.row", { n }),
      rows: (from, to) => t("designs.wordChart.rows", { from, to }),
      strand: t("designs.wordChart.strand"),
      strandN: (n) => t("designs.wordChart.strandN", { n }),
      strands: (from, to) => t("designs.wordChart.strands", { from, to }),
      empty: t("designs.wordChart.empty"),
    }),
    [t],
  );

  const chart = useMemo(() => {
    if (!open) return null;
    const counts = new Array<number>(palette.length).fill(0);
    for (let i = 0; i < cells.length; i++) {
      const v = cells[i];
      if (v >= 0 && v < counts.length) counts[v]++;
    }
    const legend = palette
      .map((p, index) => ({ symbol: p.symbol, code: p.code ?? null, label: p.label, count: counts[index], hex: p.hex }))
      .filter((l) => l.count > 0);
    const lines = wordChart(
      rules.chart(start, method),
      cells,
      palette.map((p) => p.symbol),
    );
    const text = formatWordChart({ title: name, legend, lines }, words);
    return { legend, text };
  }, [open, rules, start, method, cells, palette, name, words]);

  const selectText = () => {
    const pre = preRef.current;
    const sel = window.getSelection();
    if (!pre || !sel) return;
    const range = document.createRange();
    range.selectNodeContents(pre);
    sel.removeAllRanges();
    sel.addRange(range);
    pre.focus();
  };

  const copy = async () => {
    if (!chart) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(chart.text);
      toast.success(t("designs.wordChart.copied"));
    } catch {
      toast.error(t("designs.wordChart.copyFailed"));
      selectText();
    }
  };

  const pickable = rules.startCorners.length > 1;

  const returnFocus = (event: Event) => {
    const el = returnFocusRef?.current;
    if (!el?.isConnected) return;
    event.preventDefault();
    el.focus();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={returnFocus} className="flex max-h-[min(48rem,calc(100svh-2rem))] flex-col gap-4 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("designs.wordChart.title")}</DialogTitle>
          <DialogDescription>{t("designs.wordChart.description")}</DialogDescription>
        </DialogHeader>

        {pickable && (
          <FieldSet className="gap-2">
            <FieldLegend variant="label">{t("designs.wordChart.start")}</FieldLegend>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={1}
              value={start}
              onValueChange={(v) => v && onCornerChange(v as Corner)}
              aria-label={t("designs.wordChart.start")}
              className="grid w-full grid-cols-2"
            >
              {rules.startCorners.map((c) => {
                const Icon = CORNER_ICON[c];
                return (
                  <ToggleGroupItem key={c} value={c} className="w-full min-w-0 justify-start pointer-coarse:min-h-11">
                    <Icon data-icon="inline-start" />
                    <span className="truncate">{t(`designs.corner.${c}`)}</span>
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          </FieldSet>
        )}

        {method && rules.startMethods.length > 1 && (
          <FieldSet className="gap-2">
            <FieldLegend variant="label">{t("designs.wordChart.method")}</FieldLegend>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={1}
              value={method}
              onValueChange={(v) => v && setPickedMethod(v as StartMethod)}
              aria-label={t("designs.wordChart.method")}
              className="grid w-full grid-cols-2"
            >
              {rules.startMethods.map((m) => (
                <ToggleGroupItem key={m} value={m} className="w-full min-w-0 justify-start pointer-coarse:min-h-11">
                  <span className="truncate">{t(`designs.startMethod.${m}`)}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription className="text-xs">{t(`designs.wordChart.methodHint.${method}`)}</FieldDescription>
          </FieldSet>
        )}

        {chart && chart.legend.length > 0 && (
          <section aria-labelledby={legendId} className="flex min-w-0 flex-col gap-2">
            <h3 id={legendId} className="text-xs font-medium text-muted-foreground">
              {t("designs.wordChart.legend")}
            </h3>
            <ul className="grid max-h-28 min-w-0 gap-x-4 gap-y-1.5 overflow-y-auto sm:grid-cols-2">
              {chart.legend.map((l) => (
                <li key={l.symbol} className="flex min-w-0 items-center gap-2">
                  <PaletteSwatch hex={l.hex} symbol={l.symbol} className="size-6 text-xs" />
                  <span className="min-w-0 flex-1 truncate">
                    {l.code && <span className="text-muted-foreground">{l.code} </span>}
                    {l.label}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatNumber(l.count, lang, 0)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <pre
          ref={preRef}
          id={chartId}
          tabIndex={0}
          aria-label={t("designs.wordChart.title")}
          className="min-h-24 w-full min-w-0 flex-1 overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {chart?.text ?? ""}
        </pre>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("ui.close")}
          </Button>
          <Button type="button" onClick={copy} disabled={!chart} aria-controls={chartId}>
            <CopyIcon data-icon="inline-start" />
            {t("designs.wordChart.copy")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
