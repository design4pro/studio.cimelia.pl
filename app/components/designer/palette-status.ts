// The states of one Palette colour that the row marks with one small icon and the preview popover spells out (issue
// #240): short of stock, a bead of another size than the design's, an archived bead, and stock that can't be compared.
// One place, so the row's signal and the popover's words never disagree: `paletteStatus` says what is true of a colour,
// `paletteStates` lists those states in the order they matter, and the row's icon, the radio's words and the popover's
// badges all read that list (none picks its own).
import type { TFunction } from "i18next";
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

export type PaletteStateKey = "short" | "otherSize" | "archived" | "noStock";
/** Which small icon draws a state: the row shows the first listed state that has one. */
export type PaletteStateIcon = "alert" | "diameter" | "archive";

export type PaletteState = {
  key: PaletteStateKey;
  /** "warning" for what needs attention (short of stock), "muted" for the rest. */
  tone: "warning" | "muted";
  /** Null when the row does not mark the state with an icon (only the popover and the radio's words name it). */
  icon: PaletteStateIcon | null;
  /** The bead's own size, for "other size". */
  size?: string;
};

/** The states that apply to a colour, most pressing first: this order is also which icon the row shows. */
export function paletteStates(status: PaletteStatus): PaletteState[] {
  const states: PaletteState[] = [];
  if (status.short) states.push({ key: "short", tone: "warning", icon: "alert" });
  if (status.otherSize) states.push({ key: "otherSize", tone: "muted", icon: "diameter", size: status.otherSize });
  if (status.archived) states.push({ key: "archived", tone: "muted", icon: "archive" });
  if (status.noStock) states.push({ key: "noStock", tone: "muted", icon: null });
  return states;
}

/** The state the row's one icon stands for: the most pressing one that has an icon, or null. */
export function rowStatusState(states: readonly PaletteState[]): PaletteState | null {
  return states.find((s) => s.icon) ?? null;
}

/** A state in words ("Other size · 15/0"): the radio's hidden text, the icon's tooltip and the popover's badge. */
export function paletteStateLabel(state: PaletteState, t: TFunction): string {
  switch (state.key) {
    case "short":
      return t("designs.stats.short");
    case "otherSize":
      return `${t("designs.palette.otherSize")} · ${state.size}`;
    case "archived":
      return t("designs.palette.archived");
    case "noStock":
      return t("designs.stats.noStock");
  }
}
