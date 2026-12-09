import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { printMetrics } from "~/lib/beading/print-pages";
import { PAPERS, PRINT_SECTIONS, printSearch, printSections, type Paper } from "~/lib/beading/print-sections";
import type { Corner, StartMethod } from "~/lib/beading/stitches";
import { orderColourways } from "~/lib/designer/colorways";
import type { DesignLegend, LegendRow, PrintDesign } from "~/server/inventory/designs";
import { PrintColourwayChoice } from "./print-colourway";
import { PrintSheet } from "./print-sheet";

/** The CSS paper size for `@page`. */
const PAGE_SIZE: Record<Paper, string> = { a4: "A4", letter: "letter" };

/**
 * The Print page: a screen-only bar (back, section toggles, paper, Colourway, Print) above the sheet that prints. The
 * choices are the URL's search params (`printSections`, and `colorway` for the loader), so a reopened link prints the
 * same page. Paper is set with `@page`.
 */
export function PrintPage({
  design,
  legend,
  corner,
  method,
  colorways,
  colorwayName,
}: {
  design: PrintDesign;
  legend: readonly LegendRow[];
  corner: Corner;
  /** The saved Start method (else the stitch's default); null for a stitch with none. */
  method: StartMethod | null;
  /** Every Colourway of the design; `design` and `legend` are the one named `colorwayName`. */
  colorways: DesignLegend["colorways"];
  colorwayName: string | null;
}) {
  const { t } = useTranslation();
  const ordered = orderColourways(colorways);
  const [params, setParams] = useSearchParams();
  const { sections, paper } = printSections(params);
  const { paperWidthMm, marginMm } = printMetrics(paper);
  const change = (c: Parameters<typeof printSearch>[1]) => setParams(printSearch(params, c), { replace: true, preventScrollReset: true });

  return (
    <div className="min-h-svh bg-muted print:bg-transparent">
      {/* `@page` takes no class: the paper the URL asks for is written out here. */}
      <style>{`@page { size: ${PAGE_SIZE[paper]}; margin: ${marginMm}mm; }`}</style>
      {/* From `sm` the bar stays on top while the sheet scrolls under it; on a phone it would take a quarter of the screen. */}
      <header className="z-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-b bg-background px-4 py-2 sm:sticky sm:top-0 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/designs/${design.id}`}>
            <ArrowLeftIcon data-icon="inline-start" />
            {t("designs.print.back")}
          </Link>
        </Button>
        <fieldset className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-0">
          <legend className="sr-only">{t("designs.print.sections")}</legend>
          <span aria-hidden className="text-sm text-muted-foreground">
            {t("designs.print.sections")}
          </span>
          {PRINT_SECTIONS.map((section) => (
            // The whole label is the hit area: 32 px tall with a mouse, 44 px on touch.
            <Label key={section} className="min-h-8 gap-2 pointer-coarse:min-h-11">
              <Checkbox checked={sections[section]} onCheckedChange={(on) => change({ section, on: on === true })} />
              {t(`designs.print.section.${section}`)}
            </Label>
          ))}
        </fieldset>
        <div className="flex items-center gap-2">
          <span id="print-paper" className="text-sm text-muted-foreground">
            {t("designs.print.paper")}
          </span>
          <ToggleGroup
            type="single"
            variant="outline"
            value={paper}
            onValueChange={(v) => PAPERS.includes(v as Paper) && change({ paper: v as Paper })}
            aria-labelledby="print-paper"
          >
            {PAPERS.map((p) => (
              <ToggleGroupItem key={p} value={p}>
                {t(`designs.print.paperSize.${p}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <PrintColourwayChoice
          colourways={ordered}
          chosen={ordered.findIndex((c) => c.name === colorwayName)}
          onChoose={(i) => change({ colorway: ordered[i].name })}
        />
        <Button type="button" className="ml-auto" onClick={() => window.print()}>
          <PrinterIcon data-icon="inline-start" />
          {t("designs.print.button")}
        </Button>
      </header>
      <main
        data-slot="print-sheet"
        className="print-sheet mx-auto w-full p-4 shadow-sm ring-1 ring-swatch-edge sm:my-6 sm:p-(--sheet-margin) print:m-0 print:max-w-none print:p-0 print:shadow-none print:ring-0"
        style={{ maxWidth: `${paperWidthMm}mm`, "--sheet-margin": `${marginMm}mm` } as CSSProperties}
      >
        <PrintSheet
          design={design}
          legend={legend}
          corner={corner}
          method={method}
          sections={sections}
          paper={paper}
          // The cover names the Colourway only when there is more than one to tell apart.
          colourway={colorways.length > 1 ? { name: colorwayName } : null}
        />
      </main>
    </div>
  );
}
