import { eq } from "drizzle-orm";
import type { Unit } from "~/lib/domain";
import { round3 } from "~/lib/round";
import { stockImportSchema, type StockImportInput } from "~/lib/schemas";
import type { StockImportMode } from "~/lib/stock-import";
import type { Db } from "../db/client";
import { bead, item } from "../db/schema";
import { parseInput } from "./parse";

export type StockImportReason = "not_in_catalog" | "ambiguous" | "bad_quantity" | "duplicate_row" | "archived";

type Outcome =
  | {
      outcome: "item";
      itemId: string;
      name: string;
      unit: Unit;
      /** The row's quantity, to add or to set. */
      amount: number;
      before: number;
      after: number;
      /** "Set" to the quantity the Item already has: nothing to write. */
      noChange: boolean;
    }
  /** A Bead with no Item: it would get a new Item, in the Bead's unit. */
  | { outcome: "new_item"; beadId: string; name: string; unit: Unit; amount: number; before: 0; after: number }
  | { outcome: "unmatched"; reason: StockImportReason };

export type StockImportPreviewRow = { code: string; brand: string | null } & Outcome;
/** `matched` includes the new Items and the rows that change nothing. */
export type StockImportCounts = { matched: number; newItems: number; noChange: number; unmatched: number };
export type StockImportPreview = { rows: StockImportPreviewRow[]; counts: StockImportCounts };

/** The one brand + code rule: trimmed, case ignored. In JavaScript, because SQLite's lower() only folds ASCII. */
const key = (text: string | null | undefined) => text?.trim().toLowerCase() ?? "";

type Coded = { brand: string | null; manufacturerCode: string | null };
type ItemRecord = typeof item.$inferSelect;
type BeadRecord = typeof bead.$inferSelect;
type Target = { item: ItemRecord } | { bead: BeadRecord };

function byCode<T extends Coded>(records: T[]) {
  const map = new Map<string, T[]>();
  for (const record of records) {
    const code = key(record.manufacturerCode);
    if (!code) continue;
    const same = map.get(code);
    if (same) same.push(record);
    else map.set(code, [record]);
  }
  return map;
}

/**
 * The one Item or Bead a code names (decisions 4 and 15). Items win over Beads, and a Bead that has an Item stands for
 * that Item, whatever the Item's own code says.
 */
function finder(items: ItemRecord[], beads: BeadRecord[]) {
  const itemsByCode = byCode(items);
  const beadsByCode = byCode(beads);
  const itemByBead = new Map(items.flatMap((i) => (i.beadId ? [[i.beadId, i] as const] : [])));

  return (code: string, brand: string | null): Target | "not_in_catalog" | "ambiguous" => {
    const ofBrand = <T extends Coded>(records: T[] = []) => (brand ? records.filter((r) => key(r.brand) === key(brand)) : records);
    const stocked = ofBrand(itemsByCode.get(key(code)));
    const catalogued = ofBrand(beadsByCode.get(key(code)));
    // With a brand given only that brand is left, so this can only say yes without one.
    const brands = new Set([...stocked, ...catalogued].map((r) => key(r.brand)).filter(Boolean));
    if (brands.size > 1) return "ambiguous";

    const targets: Target[] = stocked.length
      ? stocked.map((i) => ({ item: i }))
      : catalogued.map((b) => {
          const linked = itemByBead.get(b.id);
          return linked ? { item: linked } : { bead: b };
        });
    if (targets.length > 1) return "ambiguous";
    return targets[0] ?? "not_in_catalog";
  };
}

/** The row's own number, or null when the mode does not take it: Add needs more than zero, Set takes zero. */
function readAmount(quantity: number | null, mode: StockImportMode) {
  if (quantity === null || quantity < 0) return null;
  const amount = round3(quantity);
  return amount === 0 && mode === "add" ? null : amount;
}

/** One package of what the row matched, or null when it has no package size. */
function packOf(packageSize: number | null) {
  return packageSize !== null && round3(packageSize) > 0 ? round3(packageSize) : null;
}

export function stockImportService(db: Db, userId: string) {
  /** What each row would do. Two reads for all rows (ADR 0007); writes nothing. */
  async function match(input: StockImportInput): Promise<StockImportPreviewRow[]> {
    const [items, beads] = await Promise.all([
      db.select().from(item).where(eq(item.userId, userId)),
      db.select().from(bead).where(eq(bead.userId, userId)),
    ]);
    const find = finder(items, beads);
    /** The Items and Beads an earlier row has taken (decision 14). */
    const taken = new Set<string>();

    return input.rows.map(([rawCode, quantity, rowBrand]) => {
      const code = rawCode.trim();
      const brand = (rowBrand ?? input.brand)?.trim() || null;
      const unmatched = (reason: StockImportReason) => ({ code, brand, outcome: "unmatched" as const, reason });
      const row = { code, brand };

      const own = quantity === "pack" ? "pack" : readAmount(quantity, input.mode);
      if (own === null) return unmatched("bad_quantity");
      const target = find(code, brand);
      if (typeof target === "string") return unmatched(target);
      if ("item" in target && target.item.archivedAt) return unmatched("archived");
      const matched = "bead" in target ? target.bead : target.item;
      const amount = own === "pack" ? packOf(matched.packageSize) : own;
      if (amount === null) return unmatched("bad_quantity");
      if (taken.has(matched.id)) return unmatched("duplicate_row");
      taken.add(matched.id);

      if ("bead" in target) {
        const { id, name, unit } = target.bead;
        return { ...row, outcome: "new_item", beadId: id, name, unit, amount, before: 0, after: amount };
      }
      const { id, name, unit, quantity: before } = target.item;
      const after = input.mode === "add" ? round3(before + amount) : amount;
      return { ...row, outcome: "item", itemId: id, name, unit, amount, before, after, noChange: after === before };
    });
  }

  /** The outcome of every row, and nothing written. */
  async function preview(raw: unknown): Promise<StockImportPreview> {
    const rows = await match(parseInput(stockImportSchema, raw));
    const count = (is: (row: StockImportPreviewRow) => boolean) => rows.filter(is).length;
    const unmatched = count((r) => r.outcome === "unmatched");
    return {
      rows,
      counts: {
        matched: rows.length - unmatched,
        newItems: count((r) => r.outcome === "new_item"),
        noChange: count((r) => r.outcome === "item" && r.noChange),
        unmatched,
      },
    };
  }

  return { preview };
}
