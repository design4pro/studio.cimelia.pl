import { useTranslation } from "react-i18next";
import type { Grid } from "~/lib/beading/grid";
import type { ChartBlock, PrintChart } from "~/lib/beading/print-chart";
import { printMetrics } from "~/lib/beading/print-pages";
import type { Paper } from "~/lib/beading/print-sections";
import { formatNumber } from "~/lib/format";

/** What a chart needs of the design: its name for the page header, the stitch (a strand counts beads, not rows) and its colours. */
type ChartDesign = { name: string; stitch: string; palette: readonly { symbol: string; hex: string }[] };

/** Print layout numbers are mm; trim float noise so the markup stays short. */
const mm = (v: number) => Math.round(v * 1000) / 1000;
/** Size of the ruler and row numbers, in mm (about 6 pt). */
const LABEL_MM = 2.2;
/** The page header is `headerMm` less this, so a block that fills the page exactly never spills onto another one. */
const SLACK_MM = 0.5;
/** Outline around each bead box, in mm. */
const OUTLINE_MM = 0.06;
/** The heavier line after every tenth column or row, in mm: clearly bolder than the outline, still thin on paper. */
const GUIDE_MM = 0.22;

/**
 * The Colour chart (beads filled with the palette colours) or the Symbol chart (each colour's symbol on an outlined
 * box): one block per printed page, each with the column ruler above and the row numbers beside it. The geometry
 * comes from `printChart`; this draws it as SVG, one path per colour and never one element per bead except a symbol's text.
 */
export function ChartSection({
  kind,
  design,
  grid,
  chart,
  paper,
}: {
  kind: "colour" | "symbol";
  design: ChartDesign;
  grid: Grid;
  chart: PrintChart;
  paper: Paper;
}) {
  const { t } = useTranslation();
  const title = t(`designs.print.section.${kind}`);
  return (
    <section aria-label={title} data-chart={kind} className="flex flex-col">
      {chart.blocks.map((block, i) => (
        <Block
          key={block.firstRow}
          kind={kind}
          title={title}
          design={design}
          grid={grid}
          chart={chart}
          block={block}
          paper={paper}
          page={i + 1}
          pages={chart.blocks.length}
        />
      ))}
    </section>
  );
}

function Block({
  kind,
  title,
  design,
  grid,
  chart,
  block,
  paper,
  page,
  pages,
}: {
  kind: "colour" | "symbol";
  title: string;
  design: ChartDesign;
  grid: Grid;
  chart: PrintChart;
  block: ChartBlock;
  paper: Paper;
  page: number;
  pages: number;
}) {
  const { t, i18n } = useTranslation();
  const n = (v: number) => formatNumber(v, i18n.language, 0);
  const { headerMm, rulerMm, rowNumbersMm } = printMetrics(paper);
  const cellW = mm(chart.cellMm);
  const cellH = mm(chart.cellHeightMm);
  const width = rowNumbersMm + chart.widthMm;
  const height = rulerMm + block.heightMm;

  // A strand is counted in beads, a grid in rows.
  const range =
    design.stitch === "stringing"
      ? t("designs.print.chart.beads", { from: n(block.cells[0].index + 1), to: n(block.cells[block.cells.length - 1].index + 1) })
      : t("designs.print.chart.rows", { from: n(block.firstRow + 1), to: n(block.lastRow + 1) });

  const rect = (x: number, y: number) => `M${mm(x)} ${mm(y)}h${cellW}v${cellH}h${-cellW}z`;
  const outline = block.cells.map((c) => rect(c.x, c.y)).join("");
  // One path per colour: the beads of that colour as rectangles.
  const byColour = new Map<number, string>();
  if (kind === "colour") {
    for (const c of block.cells) {
      const v = grid.cells[c.index];
      if (v >= 0) byColour.set(v, (byColour.get(v) ?? "") + rect(c.x, c.y));
    }
  }
  const fontSize = mm(Math.min(cellW, cellH) * 0.75);

  return (
    <div data-slot="chart-block" className="break-before-page flex flex-col pb-6 print:pb-0">
      <div className="flex items-end justify-between gap-4 text-xs text-muted-foreground" style={{ height: `${headerMm - SLACK_MM}mm` }}>
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">{design.name}</span> · {title}
        </span>
        <span className="shrink-0 tabular-nums">
          {range} · {t("designs.print.chart.page", { page: n(page), total: n(pages) })}
        </span>
      </div>
      <svg
        role="img"
        aria-label={`${title}, ${range}`}
        width={`${mm(width)}mm`}
        height={`${mm(height)}mm`}
        viewBox={`0 0 ${mm(width)} ${mm(height)}`}
        className="mx-auto block h-auto max-w-full"
      >
        <g fontSize={LABEL_MM} fill="currentColor">
          {block.columns.map((c) => (
            <text key={c.label} x={mm(rowNumbersMm + c.x)} y={rulerMm - 1} textAnchor="middle">
              {c.label}
            </text>
          ))}
          {block.rows.map((r) => (
            <text key={r.label} x={rowNumbersMm - 1} y={mm(rulerMm + r.y)} textAnchor="end" dominantBaseline="central">
              {r.label}
            </text>
          ))}
        </g>
        <g transform={`translate(${rowNumbersMm} ${rulerMm})`}>
          {[...byColour].map(([v, d]) => (
            <path key={v} fill={design.palette[v]?.hex} d={d} />
          ))}
          <path fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={OUTLINE_MM} d={outline} />
          {block.guides.columns.length > 0 && (
            <path
              data-guide="columns"
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.85}
              strokeWidth={GUIDE_MM}
              d={block.guides.columns.map((x) => `M${mm(x)} 0V${mm(block.heightMm)}`).join("")}
            />
          )}
          {block.guides.rows.length > 0 && (
            <path
              data-guide="rows"
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.85}
              strokeWidth={GUIDE_MM}
              d={block.guides.rows.map((y) => `M0 ${mm(y)}H${mm(chart.widthMm)}`).join("")}
            />
          )}
          {kind === "symbol" && (
            <g
              fontSize={fontSize}
              fill="currentColor"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily="var(--font-mono, monospace)"
            >
              {block.cells.map((c) => {
                const symbol = grid.cells[c.index] >= 0 ? design.palette[grid.cells[c.index]]?.symbol : undefined;
                return symbol ? (
                  <text key={c.index} x={mm(c.x + cellW / 2)} y={mm(c.y + cellH / 2)}>
                    {symbol}
                  </text>
                ) : null;
              })}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
