import { eq } from "drizzle-orm";
import type { MovementReason, Unit } from "~/lib/domain";
import { round3 } from "~/lib/round";
import { MAX_STOCK_AMOUNT, stockImportSchema, type StockImportInput } from "~/lib/schemas";
import type { StockImportMode } from "~/lib/stock-import";
import type { Db } from "../db/client";
import { bead, item } from "../db/schema";
import { userCaps, type Caps } from "./caps";
import { categoryService } from "./categories";
import { matchCategoryId } from "./import-item";
import { InventoryError } from "./items";
import { parseInput } from "./parse";
import { countedStockText, isForeignKeyViolation, isNotNullViolation, isUniqueViolation, storedItemText } from "./sql";

/** `over_limit`: the row would take its Item past the stock limit. */
export type StockImportReason = "not_in_catalog" | "ambiguous" | "bad_quantity" | "duplicate_row" | "archived" | "over_limit";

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
  /** `noPackage`: a "bad_quantity" because the row asks for one package and what it matched has no package size. */
  | { outcome: "unmatched"; reason: StockImportReason; noPackage?: true };

export type StockImportPreviewRow = { code: string; brand: string | null } & Outcome;
/** `matched` includes the new Items and the rows that change nothing. */
export type StockImportCounts = { matched: number; newItems: number; noChange: number; unmatched: number };
export type StockImportPreview = { rows: StockImportPreviewRow[]; counts: StockImportCounts };
export type StockImportUnmatchedRow = Extract<StockImportPreviewRow, { outcome: "unmatched" }>;
/** `changed`: Items that were there and have a new quantity. `unmatched`: the rows not applied. */
export type StockImportResult = { changed: number; created: number; unmatched: StockImportUnmatchedRow[] };

// The writes of an apply (ADR 0007): statements over `json_each` of one compact JSON parameter, sent as one D1 batch
// through the D1 client. Every parameter is bound; every statement is limited to the user (?2). The unary `+` keeps
// SQLite off the user index, which would make the join quadratic (docs/research/2026-12-07-d1-limits-stock-import.md).
// The inserts left-join their target: one that is gone since the match leaves a NULL in a NOT NULL column, so the batch
// rolls back instead of writing the other rows (`stockChanged`).

/**
 * A new Item at quantity 0 for each `[itemId, beadId, categoryId]`, with the columns `beadToItemInput` and `newItemRow`
 * give the Item `addToStock` makes, and no photo. Kept in step by hand; a test compares the two.
 */
const NEW_ITEMS_SQL = `
  insert into item (id, user_id, category_id, name, brand, series, manufacturer_code, size_label, size_mm, hole_mm, shape,
    material, color_name, color_family, finish, unit, package_size, quantity, price, currency, supplier, source_url, tags,
    bead_id, created_at, updated_at)
  select j.value ->> 0, ?2, j.value ->> 2, b.name, ${storedItemText("b.brand")}, b.series,
    ${storedItemText("b.manufacturer_code")}, b.size_label, b.diameter_mm, b.hole_mm, b.shape, b.material, b.color_name,
    b.color_family, b.finish, b.unit, b.package_size, 0, b.price, b.currency, b.supplier, b.source_url, '[]', b.id, ?3, ?3
  from json_each(?1) as j
  left join bead as b on b.id = j.value ->> 1 and +b.user_id = ?2`;

/** How each mode turns a row's amount (`j.value ->> 1`) and an Item's quantity `q` into a Stock movement. */
const WRITES: Record<StockImportMode, { reason: MovementReason; delta: (q: string) => string; after: (q: string) => string }> = {
  add: { reason: "purchase", delta: () => "(j.value ->> 1)", after: (q) => `round(${q} + (j.value ->> 1), 3)` },
  set: { reason: "adjustment", delta: (q) => `round((j.value ->> 1) - ${q}, 3)`, after: () => "(j.value ->> 1)" },
};

/**
 * One Stock movement for each `[itemId, amount, movementId]`, from the quantity the Item has before the update, and
 * none where nothing changes ("Set" to the quantity it has). An Item that has no room left for its row since the match
 * (`over_limit`) is not joined, like one that is gone. A stored Infinity counts as 0 in the movement (`countedStock`)
 * and always gets one, a "Set" to 0 included; the join still reads it as it is, so "Set" lowers it.
 */
function movementsSql(mode: StockImportMode) {
  const { reason, delta, after } = WRITES[mode];
  const counted = countedStockText("i.quantity");
  return `
  insert into stock_movement (id, user_id, item_id, delta, quantity_after, reason, note, occurred_at, created_at)
  select j.value ->> 2, ?2, i.id, ${delta(counted)}, ${after("i.quantity")}, '${reason}', null, ?3, ?3
  from json_each(?1) as j
  left join item as i on i.id = j.value ->> 0 and +i.user_id = ?2 and i.archived_at is null
    and (${after("i.quantity")} <= ${MAX_STOCK_AMOUNT} or ${delta("i.quantity")} <= 0)
  where i.id is null or ${delta(counted)} <> 0 or i.quantity <> ${counted}`;
}

/** The Items' new quantity, for the same rows; an Item that keeps its quantity keeps its updated-at too. */
function updateSql(mode: StockImportMode) {
  const after = WRITES[mode].after("item.quantity");
  return `
  update item set quantity = ${after}, updated_at = ?3
  from json_each(?1) as j
  where item.id = j.value ->> 0 and +item.user_id = ?2 and item.quantity <> ${after}`;
}

/**
 * True when a write of the batch failed because the stock or the catalog changed after the rows were matched: a Bead
 * got an Item or the brand + code was taken (unique), the suggested Category was deleted (foreign key), or a matched
 * Bead or Item is gone, archived or out of room (the left joins of the inserts).
 */
function stockChanged(e: unknown) {
  return (
    isUniqueViolation(e, "item.bead_id") ||
    isUniqueViolation(e, "item.manufacturer_code") ||
    isForeignKeyViolation(e) ||
    isNotNullViolation(e, "item.name") ||
    isNotNullViolation(e, "stock_movement.item_id")
  );
}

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
  // Rounding overflows a huge number to Infinity, which JSON would carry to the batch as null.
  if (!Number.isFinite(amount)) return null;
  return amount === 0 && mode === "add" ? null : amount;
}

/** One package of what the row matched, or null when it has no package size. */
function packOf(packageSize: number | null) {
  return packageSize !== null && round3(packageSize) > 0 ? round3(packageSize) : null;
}

export function stockImportService(db: Db, userId: string, caps: Caps = userCaps(db, userId)) {
  /** What each row would do, and the Beads it read. Two reads for all rows (ADR 0007); writes nothing. */
  async function match(input: StockImportInput): Promise<{ rows: StockImportPreviewRow[]; beads: BeadRecord[] }> {
    const [items, beads] = await Promise.all([
      db.select().from(item).where(eq(item.userId, userId)),
      db.select().from(bead).where(eq(bead.userId, userId)),
    ]);
    const find = finder(items, beads);
    /** The Items and Beads an earlier row has taken (decision 14). */
    const taken = new Set<string>();

    const rows = input.rows.map(([rawCode, quantity, rowBrand]): StockImportPreviewRow => {
      const code = rawCode.trim();
      const brand = (rowBrand ?? input.brand)?.trim() || null;
      const unmatched = (reason: StockImportReason) => ({ code, brand, outcome: "unmatched" as const, reason });
      const row = { code, brand };

      /** What the row asks for: a number the mode takes, or one package of whatever it matches. */
      const asked = quantity === "pack" ? "pack" : readAmount(quantity, input.mode);
      if (asked === null) return unmatched("bad_quantity");
      const target = find(code, brand);
      if (typeof target === "string") return unmatched(target);
      if ("item" in target && target.item.archivedAt) return unmatched("archived");
      const matched = "bead" in target ? target.bead : target.item;
      const amount = asked === "pack" ? packOf(matched.packageSize) : asked;
      if (amount === null) return { ...unmatched("bad_quantity"), noPackage: true };
      if (taken.has(matched.id)) return unmatched("duplicate_row");

      const before = "bead" in target ? 0 : target.item.quantity;
      // D1 reads a stored Infinity back as null.
      const stock = before ?? Infinity;
      const after = input.mode === "add" ? round3(stock + amount) : amount;
      // Only an addition is held to the limit: "Set" may lower a quantity that is already over it.
      if (after > MAX_STOCK_AMOUNT && (input.mode === "add" || after > stock)) return unmatched("over_limit");
      taken.add(matched.id);

      if ("bead" in target) {
        const { id, name, unit } = target.bead;
        return { ...row, outcome: "new_item", beadId: id, name, unit, amount, before: 0, after };
      }
      const { id, name, unit } = target.item;
      return { ...row, outcome: "item", itemId: id, name, unit, amount, before, after, noChange: after === before };
    });
    return { rows, beads };
  }

  /** The outcome of every row, and nothing written. */
  async function preview(raw: unknown): Promise<StockImportPreview> {
    const { rows } = await match(parseInput(stockImportSchema, raw));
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

  /** Matches every row again (never trusting a preview) and writes all matched rows, or none. */
  async function apply(raw: unknown): Promise<StockImportResult> {
    const input = parseInput(stockImportSchema, raw);
    const { rows, beads } = await match(input);
    const beadById = new Map(beads.map((b) => [b.id, b]));
    const categories = rows.some((r) => r.outcome === "new_item") ? await categoryService(db, userId).list() : [];

    /** `[itemId, beadId, categoryId]` of each Item to create. */
    const newItems: [string, string, string | null][] = [];
    /** `[itemId, amount, movementId]` of each Item to give its quantity, the new ones included. */
    const changes: [string, number, string][] = [];
    for (const row of rows) {
      if (row.outcome === "unmatched") continue;
      let itemId: string;
      if (row.outcome === "new_item") {
        const { brand, series } = beadById.get(row.beadId)!;
        itemId = crypto.randomUUID();
        newItems.push([itemId, row.beadId, matchCategoryId(categories, { brand, series, categoryPath: [] })]);
      } else itemId = row.itemId;
      changes.push([itemId, row.amount, crypto.randomUUID()]);
    }

    // All or nothing, like the rest of an apply: an import that would pass a cap writes no row.
    // The rows that record a movement: a new Item with stock, and an Item whose quantity changes.
    const moving = rows.filter((r) => (r.outcome === "new_item" ? r.amount > 0 : r.outcome === "item" && !r.noChange)).length;
    await caps.assertRoom({ items: newItems.length, stockMovements: moving });

    const now = Date.now();
    const statement = (sql: string, json: unknown) => db.$client.prepare(sql).bind(JSON.stringify(json), userId, now);
    const [, movements] = await db.$client
      .batch([statement(NEW_ITEMS_SQL, newItems), statement(movementsSql(input.mode), changes), statement(updateSql(input.mode), changes)])
      .catch((e) => {
        if (stockChanged(e)) throw new InventoryError("conflict", "Stock changed, preview again");
        throw e;
      });
    // Every new Item but one set to 0 got a movement; each other movement is an Item that changed.
    const newWithStock = rows.filter((r) => r.outcome === "new_item" && r.amount > 0).length;
    return {
      changed: movements.meta.changes - newWithStock,
      created: newItems.length,
      unmatched: rows.filter((r) => r.outcome === "unmatched"),
    };
  }

  return { preview, apply };
}
