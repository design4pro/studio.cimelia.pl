import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, CircleCheckIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PaletteSwatch } from "~/components/designer/palette-swatch";
import type { WordChartLine } from "~/lib/beading/word-chart";
import { formatNumber } from "~/lib/format";
import { cn } from "~/lib/utils";

export type BeadWordChartLegendEntry = { symbol: string; hex: string; label: string; code: string | null; count: number };

export type BeadWordChartProps = {
  /** `wordChart(rules.chart(corner), cells, symbols)`: one entry per Line, runs in pick-up order. */
  lines: readonly WordChartLine[];
  /** Per Line, true when it is a Done line. */
  doneLines: readonly boolean[];
  /** Index into `lines` of the current Line. */
  currentLine: number;
  /** The colours the design uses, with their chart symbols. */
  legend: readonly BeadWordChartLegendEntry[];
  /** Accessible name of the scrolling frame. */
  label: string;
  className?: string;
};

/**
 * The word chart in Bead Mode: the legend, then one row per Line as in the designer's word chart ("Row 3 → 3A, 2B"),
 * read in chart terms whatever rotate and flip say. The current Line is highlighted and `aria-current`, Done lines are
 * muted with a check. The frame scrolls the current Line back into view when it leaves it. Presentational.
 */
export function BeadWordChart({ lines, doneLines, currentLine, legend, label, className }: BeadWordChartProps) {
  const { t, i18n } = useTranslation();
  const n = (v: number) => formatNumber(v, i18n.language, 0);
  const frameRef = useRef<HTMLElement>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  const shown = useRef(false);

  // Keep the current Line in view. Scrolled by hand: `scrollIntoView` would also move the full-screen page around it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `currentLine` is the trigger; the row it moves to is read from `currentRef`.
  useEffect(() => {
    const frame = frameRef.current;
    const row = currentRef.current;
    if (!frame || !row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top >= frame.scrollTop && bottom <= frame.scrollTop + frame.clientHeight) {
      shown.current = true;
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    frame.scrollTo({
      top: top - (frame.clientHeight - row.offsetHeight) / 2,
      behavior: shown.current && !reduce ? "smooth" : "instant",
    });
    shown.current = true;
  }, [currentLine]);

  // A Fringe strand is one Line each, so Bead Mode's indexes stay one per Line; only the printed chart merges them.
  const rowsText = (rows: readonly number[], strands?: readonly [number, number]) =>
    strands
      ? t("beadMode.line.strandN", { n: n(strands[0]) })
      : rows.length === 0
        ? t("beadMode.line.strand")
        : rows.length === 1
          ? t("beadMode.line.row", { n: n(rows[0]) })
          : t("beadMode.line.rows", { from: n(rows[0]), to: n(rows[rows.length - 1]) });

  return (
    <section
      ref={frameRef}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard (WCAG 2.1.1).
      tabIndex={0}
      aria-label={label}
      className={cn(
        "relative min-h-0 min-w-0 overflow-auto overscroll-contain bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
        className,
      )}
    >
      {legend.length > 0 && (
        <ul aria-label={t("beadMode.wordChart.legend")} className="flex flex-wrap gap-x-4 gap-y-2 border-b px-4 py-3">
          {legend.map((l) => (
            <li key={l.symbol} className="flex min-w-0 items-center gap-2 text-sm">
              <PaletteSwatch hex={l.hex} symbol={l.symbol} className="size-6 text-xs" />
              <span className="min-w-0 truncate">
                {l.code && <span className="text-muted-foreground">{l.code} </span>}
                {l.label}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{n(l.count)}</span>
            </li>
          ))}
        </ul>
      )}
      <ol className="divide-y">
        {lines.map((line, i) => {
          const current = i === currentLine;
          const done = doneLines[i] === true;
          const Arrow = line.dir === "ltr" ? ArrowRightIcon : line.dir === "down" ? ArrowDownIcon : ArrowLeftIcon;
          const dirName = line.dir === "ltr" ? "right" : line.dir === "down" ? "down" : "left";
          const runs = line.runs.map((r) => `${r.count}${r.symbol ?? "_"}`).join(", ");
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a Line is its position in the chart; the list never reorders.
              key={i}
              ref={current ? currentRef : undefined}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex items-baseline gap-3 px-4 py-2.5",
                current && "bg-accent text-accent-foreground shadow-[inset_3px_0_0_var(--foreground)]",
                done && !current && "text-muted-foreground",
              )}
            >
              <span className="w-24 shrink-0 text-sm font-medium tabular-nums">{rowsText(line.rows, line.strands)}</span>
              <Arrow className="mt-[3px] size-4 shrink-0 self-start" aria-label={t(`beadMode.direction.${dirName}`)} />
              <span className="min-w-0 flex-1 font-mono text-sm leading-relaxed break-words">{runs || "–"}</span>
              {done && <CircleCheckIcon className="mt-[3px] size-4 shrink-0 self-start" aria-label={t("beadMode.wordChart.done")} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
