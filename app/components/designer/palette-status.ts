// The states of one Palette colour that the row marks with one small icon and the preview popover spells out (issue
// #240): short of stock, a bead of another size than the design's, an archived bead, and stock that can't be compared.
// One place, so the row's signal and the popover's words never disagree.
import { normalizeSizeLabel } from "~/lib/beading/geometry";
import type { ColorStat, PaletteView } from "./types";

export type PaletteStatus = {
  /** Painted, and the linked stock does not cover the need. */
  short: boolean;
  /** The bead's own size when it is not the design's ("15/0" on an 11/0 grid), else null. */
  otherSize: string | null;
  archived: boolean;
  /** A painted catalog Bead with no stock item linked. */
  noStock: boolean;
  /** A painted Bead with stock that can't be compared with the need (beads per gram unknown). */
  unknown: boolean;
};

export function paletteStatus(entry: PaletteView, stat: ColorStat | undefined, designBeadSize: string): PaletteStatus {
  const bead = entry.bead;
  const size = bead?.sizeLabel ? (normalizeSizeLabel(bead.sizeLabel) ?? bead.sizeLabel) : null;
  const painted = (stat?.count ?? 0) > 0;
  return {
    short: painted && stat?.stockState === "short",
    otherSize: size && size !== designBeadSize ? size : null,
    archived: bead?.archived ?? false,
    noStock: painted && bead != null && !stat?.stock,
    unknown: painted && stat?.stockState === "unknown" && stat.stock != null,
  };
}
