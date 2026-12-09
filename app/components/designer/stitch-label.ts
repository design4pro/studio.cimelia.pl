import type { TFunction } from "i18next";
import type { Stitch } from "~/lib/domain";

/**
 * The stitch as the card, the editor, the Materials panel and the Print page cover name it: "Peyote stitch", and
 * "Peyote stitch, 2-drop" once the Drop count is above 1 (ADR 0010). A 1-drop design and a stitch without a Drop count
 * read as plain stitch, as they did before.
 */
export function stitchLabel(t: TFunction, stitch: Stitch, drop: number | undefined): string {
  const name = t(`designs.stitch.${stitch}`);
  return drop != null && drop > 1 ? t("designs.stitchDrop", { stitch: name, count: drop }) : name;
}
