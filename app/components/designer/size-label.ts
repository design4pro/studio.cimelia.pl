import type { TFunction } from "i18next";
import type { StitchRules } from "~/lib/beading/stitches";
import { countParams } from "~/lib/format";

/**
 * The size of a grid design as the card, the Materials panel, the editor header and the resize dialog show it: columns ×
 * rows as a beader counts them (`chartRowCount`), and for a brick design with Fringe its body's rows, then "+ 5 strands"
 * (`fringeStrands`), because Fringe is read as strands, not as rows (ADR 0010). One place, so no caller shows the Fringe
 * rows as body rows. Build `rules` with the design's `fringeRows`.
 */
export function sizeLabel(t: TFunction, lang: string, rules: Pick<StitchRules, "cols" | "chartRowCount" | "fringeStrands">): string {
  const { cols, chartRowCount: rows, fringeStrands } = rules;
  return fringeStrands > 0
    ? t("designs.list.sizeFringe", { cols, rows, ...countParams(fringeStrands, lang) })
    : t("designs.list.size", { cols, rows });
}
