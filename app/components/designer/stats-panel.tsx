import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import type { Bead3dDesign } from "~/lib/beading/bead-3d";
import { stitchRules } from "~/lib/beading/stitches";
import type { Stitch } from "~/lib/domain";
import { countParams, formatNumber, formatQuantity } from "~/lib/format";
import { BeadPreviewButton, BeadPreviewRow } from "./bead-preview";
import { PaletteSwatch } from "./palette-swatch";
import { sizeLabel } from "./size-label";
import { stitchLabel } from "./stitch-label";
import type { DesignStats, PaletteView } from "./types";

/**
 * Plan §3.12 stats panel ("Materials"): size, beads, need against stock per colour, and thread.
 * Every estimate shows "≈"; unknown beads per gram shows "–" with a hint.
 * Grid stitches show "columns × rows" as a beader counts rows (peyote: 2 × grid rows). Peyote and brick show
 * one needle-thread total and, under it, how many 1.5 m working lengths that is.
 */
export function StatsPanel({
  stats,
  palette,
  stitch,
  drop = 1,
  fringeRows = 0,
  cols,
  rows,
  design,
}: {
  stats: DesignStats;
  palette: PaletteView[];
  /** The Design's bead size and shape: what the Bead preview's 3D view draws a Bead of an unknown size or shape in. */
  design: Bead3dDesign;
  /** The design's stitch: loom, peyote, brick or stringing. */
  stitch: Stitch;
  /** The design's Drop count; above 1 the stitch is named with it. */
  drop?: number;
  /** A brick design's Fringe length: its rows are shown as strands, not as rows (ADR 0010). */
  fringeRows?: number;
  cols: number;
  rows: number;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const n = (v: number, d = 1) => formatNumber(v, lang, d);
  const used = stats.colors.filter((c) => c.count > 0);
  const rules = stitchRules({ stitch, cols, rows, drop, fringeRows });

  return (
    <div className="flex flex-col gap-5 text-sm">
      <Section title={t("designs.stats.size")}>
        {drop > 1 && <Row label={t("designs.stats.stitch")} value={stitchLabel(t, stitch, drop)} />}
        {rules.kind === "grid" && <Row label={t("designs.stats.dimensions")} value={sizeLabel(t, lang, rules)} />}
        <Row label={t("designs.stats.finishedLength")} value={`≈ ${n(stats.finishedLengthMm / 10)} cm`} strong />
        <Row label={t("designs.stats.beadworkLength")} value={`≈ ${n(stats.beadworkLengthMm / 10)} cm`} />
        <Row label={t("designs.stats.width")} value={`≈ ${n(stats.widthMm)} mm`} />
      </Section>

      <Separator />

      <Section title={t("designs.stats.beads")}>
        <Row label={t("designs.stats.totalBeads")} value={n(stats.totalBeads, 0)} strong />
        <Row label={t("designs.stats.grams")} value={stats.totalGrams == null ? "–" : `≈ ${n(stats.totalGrams)} g`} />
      </Section>

      {used.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-muted-foreground">{t("designs.stats.perColor")}</h3>
          <ul className="flex flex-col divide-y">
            {used.map((c) => {
              const p = palette[c.index];
              const stock = c.stock ? formatQuantity(c.stock.quantity, c.stock.unit, t(`enums.unit.${c.stock.unit}`), lang) : null;
              return (
                <BeadPreviewRow key={c.index} entry={p} stat={c} design={design} className="group/row flex items-center gap-3 py-2">
                  <PaletteSwatch hex={p.hex} symbol={p.symbol} className="size-7 text-xs" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{p.label}</span>
                    <span className="truncate text-xs text-muted-foreground tabular-nums">
                      {t("designs.palette.beads", countParams(c.count, lang))}
                      {" · "}
                      {c.grams == null ? <span title={t("designs.stats.unknownHint")}>– g</span> : `≈ ${n(c.grams)} g`}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 text-right text-xs tabular-nums">
                    {c.stockState === "short" ? (
                      <Badge variant="warning">{t("designs.stats.short")}</Badge>
                    ) : c.stockState === "ok" ? (
                      <Badge variant="secondary">{t("designs.stats.inStock")}</Badge>
                    ) : (
                      <span className="text-muted-foreground">{stock ? t("designs.stats.unknown") : t("designs.stats.noStock")}</span>
                    )}
                    {stock && <span className="text-muted-foreground">{stock}</span>}
                  </div>
                  <BeadPreviewButton />
                </BeadPreviewRow>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="text-muted-foreground">{t("designs.stats.noBeads")}</p>
      )}

      <Separator />

      <Section title={t("designs.stats.thread")}>
        {stats.thread.kind === "loom" && stats.thread.warps ? (
          <>
            <Row
              label={t("designs.stats.warps")}
              value={t("designs.stats.warpsValue", { count: stats.thread.warps.count, each: n(stats.thread.warps.eachCm, 0) })}
            />
            <Row label={t("designs.stats.weft")} value={`≈ ${n(stats.thread.weftCm ?? 0, 0)} cm`} />
          </>
        ) : stats.thread.kind === "needle" ? (
          <>
            <Row label={t("designs.stats.threadNeedle")} value={`≈ ${n(stats.thread.totalCm, 0)} cm`} />
            <dd className="col-span-2 -mt-1 text-right text-xs text-muted-foreground tabular-nums">
              {t("designs.stats.threadLengths", countParams(stats.thread.threads ?? 1, lang))}
            </dd>
          </>
        ) : (
          <Row
            label={t(`designs.stats.${stats.thread.kind === "elastic" ? "elastic" : "wire"}`)}
            value={`≈ ${n(stats.thread.totalCm, 0)} cm`}
          />
        )}
      </Section>

      <p className="text-xs text-muted-foreground">{t("designs.stats.approx")}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">{children}</dl>
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={strong ? "text-right font-medium tabular-nums" : "text-right tabular-nums"}>{value}</dd>
    </>
  );
}
