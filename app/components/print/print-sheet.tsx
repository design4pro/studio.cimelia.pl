import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DesignPreview } from "~/components/designer/design-preview";
import { stitchLabel } from "~/components/designer/stitch-label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { createGrid, decodeGrid } from "~/lib/beading/grid";
import { makePreview, previewDrop } from "~/lib/beading/preview";
import { printChart } from "~/lib/beading/print-chart";
import type { Paper, PrintSection } from "~/lib/beading/print-sections";
import { designBeadGeometry, designBeadKey } from "~/lib/beading/sizing";
import { designStats, type StatsPaletteEntry } from "~/lib/beading/stats";
import { type Corner, type StartMethod, stitchLayout, stitchRules } from "~/lib/beading/stitches";
import { mergeStrands, wordChart } from "~/lib/beading/word-chart";
import { loomLookOf } from "~/lib/domain";
import { countParams, formatNumber } from "~/lib/format";
import type { LegendRow, PrintDesign } from "~/server/inventory/designs";
import { ChartSection } from "./print-chart";
import { PrintCoverColourway } from "./print-colourway";

export type { PrintDesign };

type SheetProps = {
  design: PrintDesign;
  legend: readonly LegendRow[];
  corner: Corner;
  /** The Start method the word chart is read as; null for a stitch with none. */
  method: StartMethod | null;
  /** Which sections are on, from the URL. */
  sections: Record<PrintSection, boolean>;
  /** The paper from the URL: it sets how many rows a chart block holds. */
  paper: Paper;
  /** The printed Colourway, named on the cover; null when the design has only one. */
  colourway: { name: string | null } | null;
};

/**
 * The printed pattern (spec #42, tickets #44 and #49): cover, Colour chart, Symbol chart, Legend, word chart and thread
 * estimate, each when its toggle is on. The sheet keeps the light palette in both themes (`.print-sheet` in app.css). Every size is the same estimate the
 * editor's Materials panel shows.
 */
export function PrintSheet({ design, legend, corner, method, sections, paper, colourway }: SheetProps) {
  const { i18n } = useTranslation();
  const n = (v: number, d = 1) => formatNumber(v, i18n.language, d);

  const grid = useMemo(
    () => decodeGrid(design.grid, design.cols, design.rows, design.palette.length) ?? createGrid(design.cols, design.rows),
    [design.grid, design.cols, design.rows, design.palette.length],
  );
  const stats = useMemo(() => {
    const geometry = designBeadGeometry({ beadSize: design.beadSize, beadShape: design.beadShape });
    const palette: StatsPaletteEntry[] = design.palette.map((p) => ({ beadsPerGram: p.beadsPerGram, lengthMm: p.lengthMm, stock: null }));
    return designStats({
      stitch: design.stitch,
      drop: design.drop,
      cord: design.cord,
      cols: design.cols,
      rows: design.rows,
      fringeRows: design.fringeRows,
      claspMm: design.claspMm,
      grid,
      design: geometry,
      palette,
    });
  }, [design, grid]);

  const size = `≈ ${n(stats.finishedLengthMm / 10)} cm × ${n(stats.widthMm)} mm`;

  // Both charts share the page blocks, so they are laid out once, and only when a chart is on.
  const charts = sections.colour || sections.symbol;
  const chart = useMemo(() => {
    if (!charts) return null;
    const { beadW, beadH } = designBeadGeometry({ beadSize: design.beadSize, beadShape: design.beadShape });
    return printChart({
      layout: stitchLayout({
        stitch: design.stitch,
        cols: design.cols,
        rows: design.rows,
        drop: design.drop,
        fringeRows: design.fringeRows,
        beadW,
        beadH,
      }),
      paper,
    });
  }, [charts, design.beadSize, design.beadShape, design.stitch, design.cols, design.rows, design.drop, design.fringeRows, paper]);

  return (
    <article className="flex flex-col gap-8 text-sm">
      {sections.cover && <Cover design={design} colourway={colourway} grid={grid} size={size} totalBeads={stats.totalBeads} />}
      {chart && sections.colour && <ChartSection kind="colour" design={design} grid={grid} chart={chart} paper={paper} />}
      {chart && sections.symbol && <ChartSection kind="symbol" design={design} grid={grid} chart={chart} paper={paper} />}
      {sections.legend && (
        // After a chart the Legend starts a page of its own, so it never shares the page with the last block.
        <div className={charts ? "break-before-page" : undefined}>
          <Legend rows={legend} />
        </div>
      )}
      {sections.words && <Words design={design} grid={grid} corner={corner} method={method} />}
      {sections.thread && <Thread stats={stats} size={size} />}
    </article>
  );
}

function Cover({
  design,
  colourway,
  grid,
  size,
  totalBeads,
}: {
  design: PrintDesign;
  colourway: SheetProps["colourway"];
  grid: ReturnType<typeof createGrid>;
  size: string;
  totalBeads: number;
}) {
  const { t, i18n } = useTranslation();
  // A loom is previewed at step 1 (no downsampling), so the cover draws every Warp; at the 30,000-cell cap its markup can
  // reach hundreds of KB, which a print-only page accepts (spec #153, ADR 0012). The other stitches keep the card's preview.
  const loom = design.stitch === "loom";
  const preview = useMemo(
    () => makePreview(grid, design.palette, loom ? Math.max(grid.cols, grid.rows) : undefined),
    [grid, design.palette, loom],
  );
  const key = designBeadKey(design.beadSize, design.beadShape);
  return (
    <section aria-labelledby="print-cover" className="flex flex-col gap-4">
      <h1 id="print-cover" className="text-2xl font-semibold text-balance">
        {design.name}
      </h1>
      {colourway && <PrintCoverColourway name={colourway.name} />}
      <div className="flex max-w-xl items-center justify-center rounded-md bg-canvas p-4">
        <DesignPreview
          preview={preview}
          stitch={design.stitch}
          groupCells={previewDrop(design.drop, grid.cols, grid.rows)}
          round={design.beadShape === "round"}
          look={loomLookOf(design)}
          designCols={design.cols}
        />
      </div>
      <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-1 tabular-nums">
        <dt className="text-muted-foreground">{t("designs.print.cover.stitch")}</dt>
        <dd>{stitchLabel(t, design.stitch, design.drop)}</dd>
        <dt className="text-muted-foreground">{t("designs.print.cover.bead")}</dt>
        <dd>{key ? t(`designs.bead.${key}`) : design.beadSize}</dd>
        <dt className="text-muted-foreground">{t("designs.print.cover.size")}</dt>
        <dd>{size}</dd>
        <dt className="text-muted-foreground">{t("designs.print.cover.beads")}</dt>
        <dd>{formatNumber(totalBeads, i18n.language, 0)}</dd>
      </dl>
    </section>
  );
}

function Legend({ rows }: { rows: readonly LegendRow[] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <section aria-labelledby="print-legend" className="flex flex-col gap-2">
      <h2 id="print-legend" className="text-lg font-semibold">
        {t("designs.print.legend.title")}
      </h2>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">{t("designs.print.legend.empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("designs.print.legend.symbol")}</TableHead>
              <TableHead>{t("designs.print.legend.code")}</TableHead>
              <TableHead className="w-full">{t("designs.print.legend.name")}</TableHead>
              <TableHead className="text-right">{t("designs.print.legend.count")}</TableHead>
              <TableHead className="text-right">{t("designs.print.legend.grams")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.symbol} className="break-inside-avoid">
                <TableCell>
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-block size-5 shrink-0 rounded-sm ring-1 ring-swatch-edge ring-inset"
                      style={{ backgroundColor: r.colorHex }}
                    />
                    <span className="font-mono font-semibold">{r.symbol}</span>
                  </span>
                </TableCell>
                <TableCell className="tabular-nums">{r.code ?? ""}</TableCell>
                {/* A long name wraps: on paper a table wider than the page is cut off, not scrolled. */}
                <TableCell className="whitespace-normal">{r.label}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(r.count, lang, 0)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.grams == null ? "–" : `≈ ${formatNumber(r.grams, lang, 1)} g`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

const ARROW = { ltr: ArrowRightIcon, rtl: ArrowLeftIcon, down: ArrowDownIcon } as const;
const DIR_NAME = { ltr: "right", rtl: "left", down: "down" } as const;

/**
 * The word chart read from the saved Start corner and Start method (a corner or method this stitch does not have reads
 * from its first one).
 */
function Words({
  design,
  grid,
  corner,
  method,
}: {
  design: PrintDesign;
  grid: ReturnType<typeof createGrid>;
  corner: Corner;
  method: StartMethod | null;
}) {
  const { t, i18n } = useTranslation();
  const n = (v: number) => formatNumber(v, i18n.language, 0);
  const rules = useMemo(
    () => stitchRules({ stitch: design.stitch, cols: design.cols, rows: design.rows, drop: design.drop, fringeRows: design.fringeRows }),
    [design.stitch, design.cols, design.rows, design.drop, design.fringeRows],
  );
  const start = rules.startCorners.includes(corner) ? corner : rules.startCorners[0];
  const read = method !== null && rules.startMethods.includes(method) ? method : rules.startMethods[0];
  const lines = useMemo(
    () =>
      // Strands with identical beads print as one line ("Strands 2–10"); the words are text only (D14).
      mergeStrands(
        wordChart(
          rules.chart(start, read),
          grid.cells,
          design.palette.map((p) => p.symbol),
        ),
      ),
    [rules, start, read, grid, design.palette],
  );
  const label = (rows: readonly number[], strands?: readonly [number, number]) =>
    strands
      ? strands[0] === strands[1]
        ? t("designs.wordChart.strandN", { n: n(strands[0]) })
        : t("designs.wordChart.strands", { from: n(strands[0]), to: n(strands[1]) })
      : rows.length === 0
        ? t("designs.wordChart.strand")
        : rows.length === 1
          ? t("designs.wordChart.row", { n: n(rows[0]) })
          : t("designs.wordChart.rows", { from: n(rows[0]), to: n(rows[rows.length - 1]) });
  const hasEmpty = lines.some((line) => line.runs.some((r) => r.symbol === null));
  return (
    <section aria-labelledby="print-words" className="flex flex-col gap-2">
      <h2 id="print-words" className="text-lg font-semibold">
        {t("designs.wordChart.title")}
      </h2>
      <p className="text-muted-foreground">
        {t("designs.print.words.from", { corner: t(`designs.corner.${start}`) })}
        {hasEmpty && ` ${t("designs.wordChart.empty")}`}
      </p>
      {/* The row label reads as text; only the runs, which are counted bead by bead, are monospace. */}
      <ol className="flex flex-col">
        {lines.map((line, i) => {
          const Arrow = ARROW[line.dir];
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a line is its position in the chart; the list never reorders.
              key={i}
              className="flex items-start gap-3 break-inside-avoid border-b py-1 last:border-b-0"
            >
              <span className="w-28 shrink-0 text-muted-foreground tabular-nums">{label(line.rows, line.strands)}</span>
              <span role="img" aria-label={t(`beadMode.direction.${DIR_NAME[line.dir]}`)} className="flex h-5 shrink-0 items-center">
                <Arrow aria-hidden className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1 font-mono break-words">
                {line.runs.map((r) => `${r.count}${r.symbol ?? "_"}`).join(", ") || "–"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Thread({ stats, size }: { stats: ReturnType<typeof designStats>; size: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const n = (v: number, d = 0) => formatNumber(v, lang, d);
  const { thread } = stats;
  return (
    <section aria-labelledby="print-thread" className="flex flex-col gap-2">
      <h2 id="print-thread" className="text-lg font-semibold">
        {t("designs.stats.thread")}
      </h2>
      <dl className="grid max-w-xl grid-cols-[1fr_auto] gap-x-6 gap-y-1">
        <dt className="text-muted-foreground">{t("designs.print.cover.size")}</dt>
        <dd className="text-right tabular-nums">{size}</dd>
        {thread.kind === "loom" && thread.warps ? (
          <>
            <dt className="text-muted-foreground">{t("designs.stats.warps")}</dt>
            <dd className="text-right tabular-nums">
              {t("designs.stats.warpsValue", { count: thread.warps.count, each: n(thread.warps.eachCm) })}
            </dd>
            <dt className="text-muted-foreground">{t("designs.stats.weft")}</dt>
            <dd className="text-right tabular-nums">≈ {n(thread.weftCm ?? 0)} cm</dd>
          </>
        ) : (
          <>
            <dt className="text-muted-foreground">
              {t(
                thread.kind === "needle"
                  ? "designs.stats.threadNeedle"
                  : thread.kind === "elastic"
                    ? "designs.stats.elastic"
                    : "designs.stats.wire",
              )}
            </dt>
            <dd className="text-right tabular-nums">≈ {n(thread.totalCm)} cm</dd>
            {thread.kind === "needle" && (
              <dd className="col-span-2 text-right text-xs text-muted-foreground tabular-nums">
                {t("designs.stats.threadLengths", countParams(thread.threads ?? 1, lang))}
              </dd>
            )}
          </>
        )}
      </dl>
      <p className="text-xs text-muted-foreground">{t("designs.stats.approx")}</p>
    </section>
  );
}
