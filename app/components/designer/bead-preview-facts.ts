// What the preview popover of a Palette row lists below the name (issue #149), as data: which fields show, in which
// words. Pure, so "an empty field is left out" is tested without a browser. The popover only draws the list.
import type { TFunction } from "i18next";
import { normalizeSizeLabel } from "~/lib/beading/geometry";
import { countParams, formatNumber, formatPrice, formatQuantity } from "~/lib/format";
import type { ColorStat, PaletteView } from "./types";

export type PreviewFact = {
  /** Stable id of the fact: the React key, and what a test names it by. */
  key: "brand" | "colorFamily" | "finish" | "size" | "beadsPerGram" | "need" | "stock" | "supplier" | "price" | "notes" | "hex" | "symbol";
  label: string;
  value: string;
  /** "warning" for stock that does not cover the need. */
  tone?: "warning";
};

/**
 * The facts of one Palette entry. A Bead lists what the catalog knows of it, then the need against its stock. A custom
 * colour (or a Bead entry whose Bead is gone, which shows its stored copy) lists its hex, symbol and need. A fact whose
 * value is empty is not in the list.
 */
export function previewFacts(entry: PaletteView, stat: ColorStat | undefined, t: TFunction, lang: string): PreviewFact[] {
  const facts: PreviewFact[] = [];
  const add = (key: PreviewFact["key"], label: string, value: string | null | undefined, tone?: "warning") => {
    const text = value?.trim();
    if (text) facts.push({ key, label, value: text, tone });
  };
  const need = stat && stat.count > 0 ? needText(stat, t, lang) : null;
  const bead = entry.bead;

  if (!bead) {
    add("hex", t("designs.preview.hex"), entry.hex.toUpperCase());
    add("symbol", t("designs.palette.symbol"), entry.symbol);
    add("need", t("designs.stats.need"), need);
    return facts;
  }

  const size = bead.sizeLabel ? (normalizeSizeLabel(bead.sizeLabel) ?? bead.sizeLabel) : null;
  const sizeAndShape = [size, bead.shape && t(`enums.shape.${bead.shape}`)].filter(Boolean).join(" · ");
  const beadsPerGram = bead.geometry.beadsPerGram;
  // Written out as in palette-panel's `StockLine` and the Materials rows: `formatQuantity` with the unit's enum label
  // is repeated at some ten call sites across the app, so one shared helper is a refactor of its own, not of this popover.
  const stock = stat?.stock ? formatQuantity(stat.stock.quantity, stat.stock.unit, t(`enums.unit.${stat.stock.unit}`), lang) : null;

  add("brand", t("item.fields.brand"), bead.brand);
  add("colorFamily", t("item.fields.colorFamily"), bead.colorFamily && t(`enums.colorFamily.${bead.colorFamily}`));
  add("finish", t("item.fields.finish"), bead.finish && t(`enums.finish.${bead.finish}`));
  add("size", t("designs.preview.size"), sizeAndShape);
  // "≈" marks a value from the table of defaults, as in the catalog; the Bead's own figure stands plain.
  add(
    "beadsPerGram",
    t("designs.preview.beadsPerGram"),
    beadsPerGram == null ? null : `${bead.geometry.source.beadsPerGram === "default" ? "≈ " : ""}${formatNumber(beadsPerGram, lang, 0)}`,
  );
  add("need", t("designs.stats.need"), need);
  add("stock", t("designs.stats.inStock"), stock, stat?.stockState === "short" ? "warning" : undefined);
  add("supplier", t("item.fields.supplier"), bead.supplier);
  add("price", t("item.fields.price"), bead.price == null ? null : formatPrice(bead.price, bead.currency, lang));
  add("notes", t("item.fields.notes"), bead.notes);
  return facts;
}

/** "400 beads · ≈ 3.7 g", or "400 beads" when beads per gram is unknown. */
function needText(stat: ColorStat, t: TFunction, lang: string): string {
  const beads = t("designs.palette.beads", countParams(stat.count, lang));
  return stat.grams == null ? beads : `${beads} · ≈ ${formatNumber(stat.grams, lang, 1)} g`;
}
