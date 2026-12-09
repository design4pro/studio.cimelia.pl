// What a design needs, has and lacks, per Bead and custom colour (spec #26, ticket #31). Pure: `designService.materials`
// reads the rows, sums them (`sumPerBead`) and calls `materialRow`; the Deduction reuses the same need rules.
import { beadsToGrams } from "~/lib/beading/geometry";
import type { BeadUnit, Currency, Unit } from "~/lib/domain";
import { round3 } from "~/lib/round";
import type { DeductionLines, SkipReason } from "../db/schema";
import { shortfallOf, type Money } from "./restock";

/** The linked item of a bead, with the fields the need rules read. */
export type MaterialItem = {
  id: string;
  name: string;
  quantity: number;
  unit: Unit;
  archived: boolean;
  packageSize: number | null;
  price: number | null;
  currency: Currency | null;
};

/** A palette colour as the rules see it. `bead` is null for a custom colour or a bead that no longer exists. */
export type MaterialColor = {
  beadId: string | null;
  code: string | null;
  label: string;
  /** The swatch: the bead's current hex (a grey when it has none), or the custom colour's. */
  colorHex: string;
  /** At least 1. */
  count: number;
  /** The bead's resolved beads per gram; for a custom colour, the design bead's. */
  beadsPerGram: number | null;
  bead: { unit: BeadUnit; packageSize: number | null; price: number | null; currency: Currency | null } | null;
  item: MaterialItem | null;
};

export type { SkipReason };

export type MaterialRow = {
  beadId: string | null;
  code: string | null;
  label: string;
  /** The swatch of the colour, as in `MaterialColor`. */
  colorHex: string;
  count: number;
  /** ≈ grams, to 0.1; null when beads per gram is unknown. */
  grams: number | null;
  item: { id: string; name: string; archived: boolean } | null;
  /** The linked item's quantity and unit; null without an item. */
  stock: number | null;
  unit: Unit | null;
  /**
   * What the design needs beyond the stock, exact. In the item's unit when it is g or pcs, else in the bead's unit
   * (and then the item's stock is not counted: no conversion is guessed). null when the need cannot be worked out.
   */
  shortfall: { amount: number; unit: BeadUnit; packs: number | null; cost: Money | null } | null;
  skipReason: SkipReason | null;
  /** What the design needs of this colour, in the Shortfall's unit: what a Deduction would take from the item. */
  need: number | null;
};

/**
 * The colours as the stock sees them: the Palette entries of one Bead become one colour with their counts added, at the
 * first entry's place, so one stock is never counted as covering two entries (spec #105). A custom colour, and an entry
 * whose Bead is gone, stays its own.
 */
export function sumPerBead(colors: readonly MaterialColor[]): MaterialColor[] {
  const summed = new Map<string | MaterialColor, MaterialColor>();
  for (const color of colors) {
    const key = color.beadId ?? color;
    const seen = summed.get(key);
    summed.set(key, seen ? { ...seen, count: seen.count + color.count } : color);
  }
  return [...summed.values()];
}

export function materialRow(color: MaterialColor): MaterialRow {
  const { item, bead, count } = color;
  const grams = beadsToGrams(count, { beadsPerGram: color.beadsPerGram });
  // The item's unit rules when it is g or pcs; any other unit falls back to the bead's.
  const itemUnit = item?.unit === "g" || item?.unit === "pcs" ? item.unit : null;
  const unit = itemUnit ?? bead?.unit ?? null;
  const need = unit === "g" ? grams : unit === "pcs" ? count : null;
  // Packs and cost come from the same side as the stock: the item when its unit is the Shortfall's, else the bead.
  const source = itemUnit ? item : bead;

  let skipReason: SkipReason | null = null;
  if (!item) skipReason = "no_item";
  else if (item.archived) skipReason = "archived_item";
  else if (!itemUnit) skipReason = "unsupported_unit";
  else if (itemUnit === "g" && grams == null) skipReason = "no_beads_per_gram";

  const result =
    unit && need != null
      ? shortfallOf({
          need,
          quantity: itemUnit && item ? item.quantity : 0,
          packageSize: source?.packageSize ?? null,
          price: source?.price ?? null,
          currency: source?.currency ?? null,
        })
      : null;

  return {
    beadId: color.beadId,
    code: color.code,
    label: color.label,
    colorHex: color.colorHex,
    count,
    grams,
    item: item ? { id: item.id, name: item.name, archived: item.archived } : null,
    stock: item?.quantity ?? null,
    unit: item?.unit ?? null,
    shortfall: unit && result ? { amount: result.shortfall, unit, packs: result.packs, cost: result.cost } : null,
    skipReason,
    need: unit ? need : null,
  };
}

/** How many colours a Deduction would take from stock: no skip reason and a need above zero. */
export function subtractableCount(rows: readonly MaterialRow[]): number {
  return rows.filter((r) => r.skipReason == null && (r.need ?? 0) > 0).length;
}

/**
 * True when the colours the design needs now are not what the Deduction took (ADR 0001): per item, what was
 * subtracted plus what was short against today's need, for every colour that can be subtracted. Stock is not
 * compared; only the counts (and the rules that decide which colours count) are.
 */
export function deductionDiffers(rows: readonly MaterialRow[], lines: DeductionLines): boolean {
  const now = new Map<string, number>();
  for (const r of rows) {
    if (r.skipReason == null && r.item && r.need != null) now.set(r.item.id, (now.get(r.item.id) ?? 0) + r.need);
  }
  const taken = new Map<string, number>();
  for (const l of lines.items) taken.set(l.itemId, (taken.get(l.itemId) ?? 0) + l.subtracted + l.short);
  if (now.size !== taken.size) return true;
  return [...taken].some(([itemId, amount]) => !now.has(itemId) || round3(now.get(itemId)!) !== round3(amount));
}
