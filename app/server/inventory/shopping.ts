// The shopping list (spec #26, tickets #36 and #37, ADR 0002): catalog beads to buy, one row per user and bead. Every
// query is scoped by `userId`. `addShortfalls` puts a design's Shortfalls on the list; `list`, `update`, `setBought` and
// `remove` manage the rows; `addBoughtToStock` turns a bought row into a `purchase` movement and takes the row off.
import { and, asc, eq, exists, getTableColumns, isNull, not, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { BeadUnit } from "~/lib/domain";
import { round3 } from "~/lib/round";
import {
  MAX_SHOPPING_QUANTITY,
  itemCreateSchema,
  shoppingBoughtSchema,
  shoppingUpdateSchema,
  type ShoppingBoughtInput,
  type ShoppingUpdateInput,
} from "~/lib/schemas";
import type { Db } from "../db/client";
import { bead, design, item, shoppingItem, stockMovement, type Item } from "../db/schema";
import { ImageError, images, type ImageStore } from "../images";
import { userCaps, type Caps } from "./caps";
import { categoryService } from "./categories";
import type { designService } from "./designs";
import { beadToItemInput, suggestCategoryId } from "./import-item";
import { fitsAfterAdding, InventoryError, itemService, newItemRow, stockLimitError } from "./items";
import { parseInput } from "./parse";
import { shortfallOf } from "./restock";
import { isForeignKeyViolation, isUniqueViolation } from "./sql";
import { insertMovementFromItem } from "./stock-movement";

/** Why a design colour could not be put on the list: a custom colour has no catalog bead; a gram bead has no beads per gram. */
export type NotAddedReason = "custom" | "no_beads_per_gram";

export type AddShortfallsResult = {
  /** The Shortfall added for each bead, in the unit it is stored in. Not the row's total: that is `list()`. */
  added: { beadId: string; label: string; code: string | null; quantity: number; unit: BeadUnit }[];
  notAdded: { label: string; code: string | null; reason: NotAddedReason }[];
  /**
   * Rows whose open amount was in another unit than the new Shortfall (the stock item changed unit since): the old
   * amount was dropped, not added to, and `now` is what the row holds instead.
   */
  replaced: {
    beadId: string;
    label: string;
    code: string | null;
    was: { quantity: number; unit: BeadUnit };
    now: { quantity: number; unit: BeadUnit };
  }[];
  /** Colours whose stock already covers what the design needs. */
  enough: number;
};

export type ShoppingListItem = {
  id: string;
  beadId: string;
  name: string;
  brand: string | null;
  code: string | null;
  colorHex: string | null;
  quantity: number;
  unit: BeadUnit;
  /** Whole packages that cover the quantity, as a hint; null without a package size. */
  packs: number | null;
  bought: boolean;
  /** The design the latest Shortfall came from; null when the design is gone. */
  sourceDesign: { id: string; name: string } | null;
};

/** What a write to one row answers: the row as it is now. */
export type ShoppingRowState = { id: string; quantity: number; unit: BeadUnit; bought: boolean };

const rowStateColumns = {
  id: shoppingItem.id,
  quantity: shoppingItem.quantity,
  unit: shoppingItem.unit,
  boughtAt: shoppingItem.boughtAt,
};

/** What a write to one row answers, from the columns it returned. */
function toRowState(row: { id: string; quantity: number; unit: BeadUnit; boughtAt: Date | null }): ShoppingRowState {
  return { id: row.id, quantity: row.quantity, unit: row.unit, bought: row.boughtAt != null };
}

/** Rows per insert: 8 bound values each, under D1's limit of 100 bound parameters per statement. */
const ROWS_PER_INSERT = 10;

type Designs = Pick<ReturnType<typeof designService>, "materials">;

export type AddToStockResult = { created: boolean; item: Item };

const LOST_RACE = Symbol("lost race");

/** `values` as the select list of an `insert … select`: one parameter per column in table order, so the insert can carry a `where`. */
function selectionOf(values: Item) {
  const columns = getTableColumns(item);
  const entries = (Object.keys(columns) as (keyof Item)[]).map((key) => [key, sql`${sql.param(values[key], columns[key])}`.as(key)]);
  return Object.fromEntries(entries) as Record<keyof Item, SQL.Aliased>;
}

export function shoppingService(
  db: Db,
  userId: string,
  designs: Designs,
  store: ImageStore = images(userId),
  caps: Caps = userCaps(db, userId),
) {
  const items = itemService(db, userId, store, caps);
  const own = eq(shoppingItem.userId, userId);
  const rowOf = (id: string) => and(own, eq(shoppingItem.id, id));

  async function getRow(id: string) {
    const [row] = await db
      .select({
        id: shoppingItem.id,
        beadId: shoppingItem.beadId,
        quantity: shoppingItem.quantity,
        unit: shoppingItem.unit,
        boughtAt: shoppingItem.boughtAt,
      })
      .from(shoppingItem)
      .where(rowOf(id));
    return row ?? null;
  }

  /**
   * Puts the Shortfall of every catalog bead of a design on the list. The beads come from the stored palette, never
   * from the caller. A bead already on the list gets the amount added to its open quantity and the design becomes
   * its source; a bought row is open again, as there is more to buy. If the row's unit differs from the new Shortfall's
   * (the stock item changed unit since), the new amount replaces the old: two units are never added. Those rows are
   * returned as `replaced`, so the caller can say the old amount is gone.
   * Custom colours and gram beads with no beads per gram are returned as not added, with why.
   * `not_found` when the design is not the user's.
   */
  async function addShortfalls(designId: string): Promise<AddShortfallsResult> {
    const { rows } = await designs.materials(designId);
    // `materials` sums the Palette entries of one bead (`sumPerBead`), so each bead is one row here and one insert below.
    const wanted: AddShortfallsResult["added"] = [];
    const notAdded: AddShortfallsResult["notAdded"] = [];
    let enough = 0;
    for (const row of rows) {
      if (!row.beadId) notAdded.push({ label: row.label, code: row.code, reason: "custom" });
      else if (!row.shortfall) notAdded.push({ label: row.label, code: row.code, reason: "no_beads_per_gram" });
      else if (row.shortfall.amount <= 0) enough++;
      else wanted.push({ beadId: row.beadId, label: row.label, code: row.code, quantity: row.shortfall.amount, unit: row.shortfall.unit });
    }

    // The rows a unit mismatch will overwrite, from the list as it is before the write. A write by another request in
    // between can make this differ from what the SQL then did; the SQL decides the amount, this only reports.
    const open = wanted.length
      ? new Map(
          (
            await db
              .select({ beadId: shoppingItem.beadId, quantity: shoppingItem.quantity, unit: shoppingItem.unit })
              .from(shoppingItem)
              .where(own)
          ).map((r) => [r.beadId, r]),
        )
      : new Map<string, { quantity: number; unit: BeadUnit }>();
    const replaced: AddShortfallsResult["replaced"] = wanted.flatMap((w) => {
      const was = open.get(w.beadId);
      if (!was || was.unit === w.unit) return [];
      return [
        {
          beadId: w.beadId,
          label: w.label,
          code: w.code,
          was: { quantity: was.quantity, unit: was.unit },
          now: { quantity: w.quantity, unit: w.unit },
        },
      ];
    });

    const now = new Date();
    const statements = [];
    for (let i = 0; i < wanted.length; i += ROWS_PER_INSERT) {
      statements.push(
        db
          .insert(shoppingItem)
          .values(
            wanted.slice(i, i + ROWS_PER_INSERT).map((w) => ({
              userId,
              beadId: w.beadId,
              quantity: w.quantity,
              unit: w.unit,
              sourceDesignId: designId,
              createdAt: now,
              updatedAt: now,
            })),
          )
          .onConflictDoUpdate({
            target: [shoppingItem.userId, shoppingItem.beadId],
            set: {
              // At most the cap a row may be set to by hand (`shoppingUpdateSchema`), so a row never holds more than `update` could.
              quantity: sql`min(${MAX_SHOPPING_QUANTITY}, round(case when ${shoppingItem.unit} = excluded.unit then ${shoppingItem.quantity} + excluded.quantity else excluded.quantity end, 3))`,
              unit: sql`excluded.unit`,
              sourceDesignId: sql`excluded.source_design_id`,
              boughtAt: null,
              updatedAt: now,
            },
          }),
      );
    }
    if (statements.length) {
      try {
        await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
      } catch (e) {
        // A bead deleted between the read and the write: the design no longer matches what was read.
        if (isForeignKeyViolation(e)) throw new InventoryError("conflict", "A bead was deleted while the list was updated");
        throw e;
      }
    }
    return { added: wanted, notAdded, enough, replaced };
  }

  /** The user's rows, open ones first and then the bought ones, each by bead name. */
  async function list(): Promise<ShoppingListItem[]> {
    const rows = await db
      .select({
        id: shoppingItem.id,
        beadId: shoppingItem.beadId,
        quantity: shoppingItem.quantity,
        unit: shoppingItem.unit,
        boughtAt: shoppingItem.boughtAt,
        name: bead.name,
        brand: bead.brand,
        code: bead.manufacturerCode,
        colorHex: bead.colorHex,
        beadPackageSize: bead.packageSize,
        itemUnit: item.unit,
        itemPackageSize: item.packageSize,
        designId: design.id,
        designName: design.name,
      })
      .from(shoppingItem)
      .innerJoin(bead, and(eq(bead.id, shoppingItem.beadId), eq(bead.userId, userId)))
      .leftJoin(item, and(eq(item.beadId, bead.id), eq(item.userId, userId)))
      .leftJoin(design, and(eq(design.id, shoppingItem.sourceDesignId), eq(design.userId, userId)))
      .where(own)
      .orderBy(asc(sql`${shoppingItem.boughtAt} is not null`), asc(bead.name), asc(shoppingItem.id));
    return rows.map((r) => {
      // The package size of the side whose unit the row is in: the linked item's, else the bead's (as `materials` does).
      const packageSize = r.itemUnit === r.unit ? r.itemPackageSize : r.beadPackageSize;
      return {
        id: r.id,
        beadId: r.beadId,
        name: r.name,
        brand: r.brand,
        code: r.code,
        colorHex: r.colorHex,
        quantity: r.quantity,
        unit: r.unit,
        packs: shortfallOf({ need: r.quantity, quantity: 0, packageSize, price: null, currency: null }).packs,
        bought: r.boughtAt != null,
        sourceDesign: r.designId && r.designName != null ? { id: r.designId, name: r.designName } : null,
      };
    });
  }

  /** Changes how much to buy. Pieces are whole; grams keep 3 decimals. `not_found` when the row is not the user's. */
  async function update(id: string, input: ShoppingUpdateInput): Promise<ShoppingRowState> {
    const v = parseInput(shoppingUpdateSchema, input);
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Shopping list item not found");
    const quantity = round3(v.quantity);
    if (row.unit === "pcs" && !Number.isInteger(quantity)) {
      throw new InventoryError("invalid", "Pieces are whole numbers", "quantity", { quantity: ["Pieces are whole numbers"] });
    }
    const [written] = await db.update(shoppingItem).set({ quantity }).where(rowOf(id)).returning(rowStateColumns);
    if (!written) throw new InventoryError("not_found", "Shopping list item not found");
    return toRowState(written);
  }

  /** Ticks a row bought, or takes the tick off. `not_found` when the row is not the user's. */
  async function setBought(id: string, bought: ShoppingBoughtInput["bought"]): Promise<ShoppingRowState> {
    const v = parseInput(shoppingBoughtSchema, { bought });
    const [written] = await db
      .update(shoppingItem)
      .set({ boughtAt: v.bought ? new Date() : null })
      .where(rowOf(id))
      .returning(rowStateColumns);
    if (!written) throw new InventoryError("not_found", "Shopping list item not found");
    return toRowState(written);
  }

  /** Takes a row off the list. `not_found` when the row is not the user's. */
  async function remove(id: string): Promise<void> {
    const [row] = await db.delete(shoppingItem).where(rowOf(id)).returning({ id: shoppingItem.id });
    if (!row) throw new InventoryError("not_found", "Shopping list item not found");
  }

  /**
   * Adds a bought row's quantity to the stock of its bead and takes the row off the list (ADR 0002). The stock item is
   * the bead's linked item (archived or not), else an unlinked item with the same brand + code (linked to the bead),
   * else a new item made from the bead with the row's quantity. A `purchase` movement records the add. It is one D1
   * batch: the item write and the movement, both guarded by the row as it was read, then the row delete, so a double
   * tap adds once and the second call is `not_found`. `invalid` when the item's unit (the bead's, for a new item) is not
   * the row's; `duplicate` when the bead's brand + code belong to an item linked to another bead; `limit` when the row
   * would take the item past the stock limit, or the user is at a per-user cap (the cap is the error's `field`);
   * `conflict` when the row's amount changed while the call ran. Not `beads.addToStock`, which drops the quantity for a
   * linked bead.
   */
  async function addBoughtToStock(id: string): Promise<AddToStockResult> {
    const first = await addBoughtOnce(id, true);
    return first === LOST_RACE ? ((await addBoughtOnce(id, false)) as AddToStockResult) : first;
  }

  /** One try. `LOST_RACE` (only when `mayRetry`): another write linked or created the bead's item first, so look again. */
  async function addBoughtOnce(id: string, mayRetry: boolean): Promise<AddToStockResult | typeof LOST_RACE> {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Shopping list item not found");
    const [b] = await db
      .select()
      .from(bead)
      .where(and(eq(bead.userId, userId), eq(bead.id, row.beadId)));
    if (!b) throw new InventoryError("not_found", "Shopping list item not found");

    const [linked] = await db
      .select()
      .from(item)
      .where(and(eq(item.userId, userId), eq(item.beadId, b.id)));
    let target: Item | null = linked ?? null;
    if (!target && b.manufacturerCode) {
      const match = await items.findByCode(b.manufacturerCode, b.brand);
      if (match && match.beadId != null && match.beadId !== b.id) {
        throw new InventoryError("duplicate", `An item with code ${b.manufacturerCode} already exists`, "manufacturerCode");
      }
      target = match;
    }
    // Never add grams as pieces: a new item is in the bead's unit.
    const unit = target ? target.unit : b.unit;
    if (unit !== row.unit) {
      throw new InventoryError("invalid", `The list is in ${row.unit}, the ${target ? "stock item" : "bead"} is in ${unit}`, "unit");
    }
    // Before the photo is copied: a refused row stores nothing and stays on the list.
    await caps.assertRoom({ items: target ? 0 : 1, stockMovements: 1 });

    // The row as it was read: every statement below applies only while it is still so.
    const rowIs = and(rowOf(id), eq(shoppingItem.quantity, row.quantity), eq(shoppingItem.unit, row.unit))!;
    const rowStill = exists(db.select({ one: sql`1` }).from(shoppingItem).where(rowIs));
    const movementId = crypto.randomUUID();
    const itemId = target?.id ?? crypto.randomUUID();

    const after = sql`round(${item.quantity} + ${row.quantity}, 3)`;
    const movement = (quantityAfter: SQLWrapper, when: SQL) =>
      insertMovementFromItem(db, {
        id: movementId,
        userId,
        itemId,
        delta: row.quantity,
        quantityAfter,
        reason: "purchase",
        note: null,
        at: Date.now(),
        when,
      });

    // A new item gets its own copy of the bead's photo, as `beads.addToStock` does.
    let copiedKey: string | null = null;
    /** The item write and its movement, in the order they run in. */
    let writes: [BatchItem<"sqlite">, BatchItem<"sqlite">];
    if (target) {
      const rowUnchangedAndItemCanHoldIt = and(or(isNull(item.beadId), eq(item.beadId, b.id)), rowStill, fitsAfterAdding(row.quantity))!;
      // The movement first: both statements then test the same stock, so there is no movement for a write that is refused.
      writes = [
        movement(after, rowUnchangedAndItemCanHoldIt),
        db
          .update(item)
          .set({ quantity: after, archivedAt: null, beadId: b.id })
          .where(and(eq(item.userId, userId), eq(item.id, itemId), rowUnchangedAndItemCanHoldIt)),
      ];
    } else {
      const categoryId = await suggestCategoryId(
        { categories: categoryService(db, userId) },
        { brand: b.brand, series: b.series, categoryPath: [] },
      );
      const v = parseInput(itemCreateSchema, beadToItemInput(b, { categoryId, locationId: null, quantity: row.quantity }));
      if (b.imageKey) {
        try {
          copiedKey = await store.copy(b.imageKey);
        } catch (e) {
          if (!(e instanceof ImageError)) throw e;
        }
      }
      // An item made from a bead with no currency gets PLN, the column's default.
      const values = newItemRow(
        { ...v, currency: v.currency ?? undefined },
        { id: itemId, userId, quantity: row.quantity, beadId: b.id, imageKey: copiedKey },
      );
      // The movement after the insert, which is what gives it an item to read.
      writes = [
        db.insert(item).select(db.select(selectionOf(values)).from(shoppingItem).where(rowIs)),
        movement(item.quantity, and(eq(item.beadId, b.id), rowStill)!),
      ];
    }

    let deleted: { id: string }[];
    try {
      const results = await db.batch([
        ...writes,
        db
          .delete(shoppingItem)
          .where(
            and(
              rowIs,
              exists(
                db
                  .select({ one: sql`1` })
                  .from(stockMovement)
                  .where(and(eq(stockMovement.userId, userId), eq(stockMovement.id, movementId))),
              ),
            ),
          )
          .returning({ id: shoppingItem.id }),
      ]);
      deleted = results[2] as { id: string }[];
    } catch (e) {
      await store.delete(copiedKey);
      // item_user_bead_uq or the brand + code index: a concurrent write made the bead's item since it was read.
      if (mayRetry && (isUniqueViolation(e, "item.bead_id") || isUniqueViolation(e, "item.manufacturer_code"))) return LOST_RACE;
      throw e;
    }
    if (deleted.length === 0) {
      await store.delete(copiedKey);
      // Nothing was written. The row is gone (a double tap, or removed meanwhile), the item has no room for it, or the
      // row's amount changed under this call.
      if (!(await getRow(id))) throw new InventoryError("not_found", "Shopping list item not found");
      const [full] = await db
        .select({ id: item.id })
        .from(item)
        .where(and(eq(item.userId, userId), eq(item.id, itemId), not(fitsAfterAdding(row.quantity))));
      if (full) throw stockLimitError(row.unit);
      throw new InventoryError("conflict", "The shopping list item changed while it was added to stock");
    }
    return { created: !target, item: (await items.get(itemId))! };
  }

  return { addShortfalls, list, update, setBought, remove, addBoughtToStock };
}
