import { formatNumber, numberFormat } from "~/lib/format";
import type { BeadGeometryView, GeometryField } from "./types";

/** R2 photo URL, same as ItemThumb. Sampling only accepts these same-origin URLs. */
export function beadPhotoSrc(imageKey: string | null | undefined) {
  return imageKey ? `/images/${imageKey}` : null;
}

/** "TOHO · Round · 8/0": the bead's family, for sublines. */
export function beadLineage(bead: { brand: string | null; series: string | null; sizeLabel: string | null }) {
  return [bead.brand, bead.series, bead.sizeLabel].filter(Boolean).join(" · ");
}

/** A geometry value with "≈" when it is a default. Empty string when unknown. */
export function geometryValue(g: BeadGeometryView, field: GeometryField, locale: string) {
  const value = g[field];
  if (value == null) return "";
  const text = formatNumber(value, locale, field === "beadsPerGram" ? 0 : 2);
  return g.source[field] === "default" ? `≈ ${text}` : text;
}

/** "≈ 3 × 2,5" for the table. "≈" when either value is a default. */
export function dimensionsText(g: BeadGeometryView, locale: string) {
  if (g.diameterMm == null && g.lengthMm == null) return "";
  const approx = g.source.diameterMm === "default" || g.source.lengthMm === "default";
  const d = g.diameterMm == null ? "?" : formatNumber(g.diameterMm, locale);
  const h = g.lengthMm == null ? "?" : formatNumber(g.lengthMm, locale);
  return `${approx ? "≈ " : ""}${d} × ${h}`;
}

/**
 * A number for an editable input: the user's decimal separator ("2,5" in Polish, "2.5" in English),
 * no thousands grouping, so the action's `optNumber` / `optPositive` parse it back unchanged.
 */
export function formatDecimalInput(value: number | null | undefined, lang: string) {
  if (value == null || !Number.isFinite(value)) return "";
  const text = numberFormat("en-GB", { maximumFractionDigits: 6, useGrouping: false }).format(value);
  return lang.startsWith("pl") ? text.replace(".", ",") : text;
}

export function rangeText(range: [number, number] | undefined, locale: string) {
  if (!range || range[0] === range[1]) return "";
  return `${formatNumber(range[0], locale)}–${formatNumber(range[1], locale)}`;
}
