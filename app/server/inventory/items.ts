import type { z } from "zod";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import {
  adjustStockSchema,
  itemCreateSchema,
  itemUpdateSchema,
  MAX_STOCK_AMOUNT,
  MIN_PACKAGE_SIZE,
  type AdjustStockInput,
  type ItemFilter,
  type ItemInput,
  type ItemUpdate,
} from "~/lib/schemas";
import { stripControls } from "~/lib/beading/palette";
import { round3 } from "~/lib/round";
import { isUnreadableStock } from "~/lib/stock";
import type { Db } from "../db/client";
import { ImageError, images, ownsImage, type ImageStore } from "../images";
import { bead, category, item, location, stockMovement, type Item } from "../db/schema";
import { userCaps, type Caps } from "./caps";
import { categoryService } from "./categories";
import { InventoryError } from "./error";
import { parseInput } from "./parse";
import { brandAndCode, countedStock, escapeLike, isUniqueViolation, repostsStoredText } from "./sql";
import { restockReport, type RestockReport } from "./restock";
import { insertMovementFromItem } from "./stock-movement";

export { InventoryError };

/**
 * SQL over the Item row: adding `amount` leaves it with no more than an Item may hold. A write that adds stock takes it
 * in its WHERE, so two writes at once cannot pass the limit together. A removal does not take it, nor does the Undo of
 * a Deduction (ADR 0001).
 */
export const fitsAfterAdding = (amount: number | SQLWrapper) => sql`round(${item.quantity} + ${amount}, 3) <= ${MAX_STOCK_AMOUNT}`;

/** The refusal of an addition that would pass the limit. */
export const stockLimitError = (unit: string) =>
  new InventoryError("limit", `Too much stock: an item holds at most ${MAX_STOCK_AMOUNT} ${unit}`);

/** What an MCP caller reads for `unreadable_stock`; the app has its own words (`item.errors.unreadable_stock`). */
const UNREADABLE_STOCK_MESSAGE =
  'The stored stock of this item is not a number, so nothing can be added or removed. Count it and set the quantity in the app: edit the item, or use Stock import "Set stock".';

type ParsedItemUpdate = z.output<typeof itemUpdateSchema>;
type ParsedItemInput = z.output<typeof itemCreateSchema>;

/**
 * A new item as a full row, one value for every column in table order (what `insert … select` needs) and the same for
 * every way an item is made. `input` is the parsed `itemCreateSchema`; what the server owns comes from `own`. An absent
 * field is null, and an absent currency is PLN, the column's default.
 */
export function newItemRow(
  input: ParsedItemInput,
  own: { id: string; userId: string; quantity: number; beadId: string | null; imageKey: string | null },
): Item {
  const now = new Date();
  return {
    id: own.id,
    userId: own.userId,
    categoryId: input.categoryId ?? null,
    locationId: input.locationId ?? null,
    name: input.name,
    brand: input.brand ?? null,
    series: input.series ?? null,
    manufacturerCode: input.manufacturerCode ?? null,
    sku: input.sku ?? null,
    sizeLabel: input.sizeLabel ?? null,
    sizeMm: input.sizeMm ?? null,
    holeMm: input.holeMm ?? null,
    shape: input.shape ?? null,
    material: input.material ?? null,
    colorName: input.colorName ?? null,
    colorFamily: input.colorFamily ?? null,
    finish: input.finish ?? null,
    unit: input.unit,
    packageSize: input.packageSize ?? null,
    quantity: own.quantity,
    minQuantity: input.minQuantity ?? null,
    price: input.price ?? null,
    currency: input.currency === undefined ? "PLN" : input.currency,
    supplier: input.supplier ?? null,
    sourceUrl: input.sourceUrl ?? null,
    imageKey: own.imageKey,
    notes: input.notes ?? null,
    tags: input.tags ?? [],
    archivedAt: null,
    beadId: own.beadId,
    createdAt: now,
    updatedAt: now,
  };
}

export function itemService(db: Db, userId: string, store: ImageStore = images(userId), caps: Caps = userCaps(db, userId)) {
  const own = eq(item.userId, userId);
  const active = isNull(item.archivedAt);

  async function assertRefs(input: Pick<ParsedItemUpdate, "categoryId" | "locationId" | "imageKey" | "beadId">) {
    if (input.imageKey && !ownsImage(userId, input.imageKey)) throw new InventoryError("invalid", "Image not found", "imageKey");
    if (input.beadId) {
      const [b] = await db
        .select({ id: bead.id })
        .from(bead)
        .where(and(eq(bead.userId, userId), eq(bead.id, input.beadId)));
      if (!b) throw new InventoryError("invalid", "Catalog bead not found", "beadId");
    }
    if (input.categoryId) {
      const [c] = await db
        .select({ id: category.id })
        .from(category)
        .where(and(eq(category.userId, userId), eq(category.id, input.categoryId)));
      if (!c) throw new InventoryError("invalid", "Category not found", "categoryId");
    }
    if (input.locationId) {
      const [l] = await db
        .select({ id: location.id })
        .from(location)
        .where(and(eq(location.userId, userId), eq(location.id, input.locationId)));
      if (!l) throw new InventoryError("invalid", "Location not found", "locationId");
    }
  }

  async function get(id: string) {
    const [row] = await db
      .select()
      .from(item)
      .where(and(own, eq(item.id, id)));
    return row ?? null;
  }

  /**
   * The Item with this brand + code, case ignored. The input is compared as an Item stores it, without control
   * characters; the stored text as it is, so a row from before that still holds them is not found by cleaned input.
   */
  async function findByCode(rawCode: string, rawBrand?: string | null) {
    const brand = rawBrand && stripControls(rawBrand);
    const conds = [own, eq(sql`lower(${item.manufacturerCode})`, stripControls(rawCode).toLowerCase())];
    if (brand) conds.push(eq(sql`lower(${item.brand})`, brand.toLowerCase()));
    const [row] = await db
      .select()
      .from(item)
      .where(and(...conds))
      .limit(1);
    return row ?? null;
  }

  /**
   * The user's catalog bead with the same brand + code (compared like findByCode), if it has no
   * stock item yet. New items link to it automatically.
   */
  async function unlinkedBeadFor(rawCode: string | null | undefined, rawBrand: string | null | undefined) {
    // A Bead's brand and code are stored without control characters, or as they were before (ADR 0009): either is matched.
    if (!rawCode || !stripControls(rawCode)) return null;
    const conds = brandAndCode({ brand: bead.brand, code: bead.manufacturerCode }, rawCode, rawBrand);
    const [row] = await db
      .select({ id: bead.id })
      .from(bead)
      .leftJoin(item, and(eq(item.userId, userId), eq(item.beadId, bead.id)))
      .where(and(eq(bead.userId, userId), ...conds, isNull(item.id)))
      .limit(1);
    return row?.id ?? null;
  }

  /** Items at or below their alert level; `lowStock` is the active ones. */
  const atAlertLevel = and(isNotNull(item.minQuantity), lte(item.quantity, item.minQuantity))!;
  const lowStock = and(active, atAlertLevel)!;

  /** Items joined with their category and location names. Callers add where, order and paging. */
  function selectWithNames() {
    return db
      .select({
        item,
        categoryName: category.name,
        locationName: location.name,
      })
      .from(item)
      .leftJoin(category, eq(category.id, item.categoryId))
      .leftJoin(location, eq(location.id, item.locationId));
  }

  function withNames(r: { item: Item; categoryName: string | null; locationName: string | null }): ItemWithNames {
    return { ...r.item, categoryName: r.categoryName, locationName: r.locationName };
  }

  async function search(filter: ItemFilter) {
    const conds: SQL[] = [own];
    if (!filter.showArchived) conds.push(active);
    if (filter.lowStock) conds.push(atAlertLevel);
    if (filter.q) {
      const q = `%${escapeLike(filter.q)}%`;
      conds.push(
        or(
          sql`${item.name} like ${q} escape '\\'`,
          sql`${item.manufacturerCode} like ${q} escape '\\'`,
          sql`${item.colorName} like ${q} escape '\\'`,
          sql`${item.series} like ${q} escape '\\'`,
          sql`${item.brand} like ${q} escape '\\'`,
          sql`${item.notes} like ${q} escape '\\'`,
        )!,
      );
    }
    if (filter.categoryId) {
      const ids = await categoryService(db, userId).descendantIds(filter.categoryId);
      conds.push(inArray(item.categoryId, ids));
    }
    if (filter.locationId) conds.push(eq(item.locationId, filter.locationId));
    if (filter.colorFamily) conds.push(eq(item.colorFamily, filter.colorFamily));
    if (filter.finish) conds.push(eq(item.finish, filter.finish));
    if (filter.shape) conds.push(eq(item.shape, filter.shape));
    if (filter.sizeLabel) conds.push(eq(item.sizeLabel, filter.sizeLabel));

    const order =
      filter.sort === "updated"
        ? [desc(item.updatedAt)]
        : filter.sort === "quantity"
          ? [asc(item.quantity), asc(item.name)]
          : filter.sort === "code"
            ? [asc(item.manufacturerCode), asc(item.name)]
            : [asc(item.name)];

    const where = and(...conds);
    const [rows, [{ total }]] = await Promise.all([
      selectWithNames()
        .where(where)
        .orderBy(...order)
        .limit(filter.limit)
        .offset(filter.offset),
      db.select({ total: sql<number>`count(*)` }).from(item).where(where),
    ]);
    return {
      total,
      items: rows.map(withNames),
    };
  }

  /** Every low-stock item (no limit, so totals are complete) with to-buy, packs, cost, per-currency totals and skipped count. */
  async function lowStockReport(): Promise<RestockReport<ItemWithNames>> {
    const rows = await selectWithNames().where(and(own, lowStock)).orderBy(asc(item.quantity), asc(item.name));
    return restockReport(rows.map(withNames));
  }

  /**
   * `opts.remoteImageUrl`: a photo to copy into R2 for the new item (unless `imageKey` is set). It is fetched only
   * after the input parsed and the references and the code checked out, and removed again if the insert fails.
   * A photo that cannot be fetched or is not an image is skipped; the item is still created.
   */
  async function create(raw: ItemInput, opts: { reason?: "purchase" | "adjustment"; remoteImageUrl?: string | null } = {}) {
    const input = parseInput(itemCreateSchema, raw);
    await assertRefs(input);
    if (input.manufacturerCode && (await findByCode(input.manufacturerCode, input.brand))) {
      throw new InventoryError("duplicate", `An item with code ${input.manufacturerCode} already exists`);
    }
    const quantity = input.quantity ?? 0;
    // Before the photo is fetched: a refused item stores nothing.
    await caps.assertRoom({ items: 1, stockMovements: quantity > 0 ? 1 : 0 });
    const id = crypto.randomUUID();
    const beadId = input.beadId !== undefined ? input.beadId : await unlinkedBeadFor(input.manufacturerCode, input.brand);
    // Set only when this call copied the photo into R2.
    let storedKey: string | null = null;
    if (!input.imageKey && opts.remoteImageUrl) {
      try {
        storedKey = await store.storeRemote(opts.remoteImageUrl);
      } catch (e) {
        if (!(e instanceof ImageError)) throw e;
      }
    }
    const values = newItemRow(input, { id, userId, quantity, beadId, imageKey: storedKey ?? input.imageKey ?? null });
    try {
      return await insertNew(id, values, quantity, opts.reason ?? "purchase");
    } catch (e) {
      if (storedKey) await store.delete(storedKey);
      // item_user_bead_uq: the bead got (or already had) another stock item.
      if (isUniqueViolation(e, "item.bead_id")) {
        throw new InventoryError("already_linked", "This bead is already linked to another item", "beadId");
      }
      // Same brand + code inserted between the pre-check and the write.
      if (isUniqueViolation(e, "item.manufacturer_code")) {
        throw new InventoryError("duplicate", `An item with code ${input.manufacturerCode} already exists`, "manufacturerCode");
      }
      throw e;
    }
  }

  async function insertNew(id: string, values: Item, quantity: number, reason: "purchase" | "adjustment") {
    const insertItem = db.insert(item).values(values).returning();
    if (quantity > 0) {
      const [[row]] = await db.batch([
        insertItem,
        db.insert(stockMovement).values({
          userId,
          itemId: id,
          delta: quantity,
          quantityAfter: quantity,
          reason,
          note: null,
        }),
      ]);
      return row;
    }
    const [row] = await insertItem;
    return row;
  }

  async function update(id: string, raw: ItemUpdate) {
    const input = parseInput(itemUpdateSchema, raw);
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Item not found");
    // quantity changes only through adjustStock; the bead link only through beads.linkItem.
    const { quantity, beadId: _beadId, ...rest } = input;
    await assertRefs(rest);
    // Brand and code as they are stay what they are, so the Item has not moved.
    if (repostsStoredText(rest.manufacturerCode, current.manufacturerCode)) delete rest.manufacturerCode;
    if (repostsStoredText(rest.brand, current.brand)) delete rest.brand;
    const code = rest.manufacturerCode !== undefined ? rest.manufacturerCode : current.manufacturerCode;
    const brand = rest.brand !== undefined ? rest.brand : current.brand;
    const moves = rest.manufacturerCode !== undefined || rest.brand !== undefined;
    if (code && moves) {
      const clash = await findByCode(code, brand);
      if (clash && clash.id !== id) throw new InventoryError("duplicate", `An item with code ${code} already exists`);
    }
    // A new quantity is a stock movement: refused before anything of the edit is written.
    if (quantity != null && round3(quantity) !== current.quantity) await caps.assertRoom({ stockMovements: 1 });
    // Nothing left to write (e.g. only beadId or quantity was sent): skip the UPDATE, Drizzle refuses an empty SET.
    const hasValues = Object.values(rest).some((v) => v !== undefined);
    let row: typeof current;
    if (hasValues) {
      try {
        [row] = await db
          .update(item)
          .set(rest)
          .where(and(own, eq(item.id, id)))
          .returning();
      } catch (e) {
        // Same brand + code written by someone else between the pre-check and the write.
        if (isUniqueViolation(e, "item.manufacturer_code")) {
          throw new InventoryError("duplicate", `An item with code ${code} already exists`, "manufacturerCode");
        }
        throw e;
      }
    } else {
      row = current;
    }
    if (quantity != null && quantity !== current.quantity) return await setQuantity(id, round3(quantity));
    return row;
  }

  /**
   * Sets the stock to `quantity`, as counted: an `adjustment` movement and the write, in one batch. Not through
   * `adjustStock`: from an Item over the limit the change may be more than one delta takes, and a delta worked out in
   * JavaScript would round the new quantity away next to a huge one.
   */
  async function setQuantity(id: string, quantity: number) {
    const [, [row]] = await db.batch([
      insertMovementFromItem(db, {
        userId,
        itemId: id,
        delta: sql`round(${quantity} - ${countedStock(item.quantity)}, 3)`,
        quantityAfter: sql`${quantity}`,
        reason: "adjustment",
        note: null,
        at: Date.now(),
        when: ne(item.quantity, quantity),
      }),
      db
        .update(item)
        .set({ quantity })
        .where(and(own, eq(item.id, id)))
        .returning(),
    ]);
    return row;
  }

  /**
   * Replaces the item's photo with an upload: stores the new one, points the row at it, then deletes the old one.
   * An unknown item is refused before anything is stored; if the write fails the new photo is deleted again.
   * An image that is too large or not a supported type is an ImageError.
   */
  async function replaceImage(id: string, body: ArrayBuffer | Uint8Array) {
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Item not found");
    const key = await store.store(body, current.imageKey);
    let replaced: string | null = null;
    let row: Item | undefined;
    try {
      // The old key is read with the write, so of two replacements at once each deletes the photo it replaced.
      const [[before], [after]] = await db.batch([
        db
          .select({ imageKey: item.imageKey })
          .from(item)
          .where(and(own, eq(item.id, id))),
        db
          .update(item)
          .set({ imageKey: key })
          .where(and(own, eq(item.id, id)))
          .returning(),
      ]);
      replaced = before?.imageKey ?? null;
      row = after;
    } catch (e) {
      await store.delete(key).catch(() => {}); // best effort: the original error is the one to report
      throw e;
    }
    if (!row) {
      await store.delete(key).catch(() => {}); // best effort: the original error is the one to report
      throw new InventoryError("not_found", "Item not found");
    }
    await store.delete(replaced);
    return row;
  }

  /** Clears the item's photo and deletes it from R2. */
  async function removeImage(id: string) {
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Item not found");
    const [row] = await db
      .update(item)
      .set({ imageKey: null })
      .where(and(own, eq(item.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Item not found");
    await store.delete(current.imageKey);
    return row;
  }

  async function adjustStock(id: string, raw: AdjustStockInput) {
    const input = parseInput(adjustStockSchema, raw);
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Item not found");
    // There is no true result of adding to such a stock or removing from it.
    if (isUnreadableStock(current.quantity)) throw new InventoryError("unreadable_stock", UNREADABLE_STOCK_MESSAGE);
    await caps.assertRoom({ stockMovements: 1 });
    const after = sql`round(${item.quantity} + ${input.delta}, 3)`;
    // A removal stops at zero, an addition at the limit; an addition to a stock already below zero is taken.
    const fits = input.delta > 0 ? fitsAfterAdding(input.delta) : sql`${after} >= 0`;
    // One D1 transaction. The movement comes first, so both statements see the same stock and write only while it fits.
    const [, written] = await db.batch([
      insertMovementFromItem(db, {
        userId,
        itemId: id,
        delta: input.delta,
        quantityAfter: after,
        reason: input.reason,
        note: input.note ?? null,
        at: Date.now(),
        when: fits,
      }),
      db
        .update(item)
        .set({ quantity: after })
        .where(and(own, eq(item.id, id), fits))
        .returning({ id: item.id }),
    ]);
    if (!written.length) {
      // Nothing was written: the Item is gone since the read, or its stock as it is now does not take the change.
      const now = await get(id);
      if (!now) throw new InventoryError("not_found", "Item not found");
      if (input.delta > 0) throw stockLimitError(now.unit);
      throw new InventoryError(
        "insufficient_stock",
        `Not enough stock: ${now.quantity} ${now.unit} available, tried to remove ${-input.delta}`,
      );
    }
    const updated = (await get(id))!;
    return { item: updated, previousQuantity: current.quantity };
  }

  async function setArchived(id: string, archived: boolean) {
    const [row] = await db
      .update(item)
      .set({ archivedAt: archived ? new Date() : null })
      .where(and(own, eq(item.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Item not found");
    return row;
  }

  function movements(id: string, limit = 50) {
    return db
      .select()
      .from(stockMovement)
      .where(and(eq(stockMovement.userId, userId), eq(stockMovement.itemId, id)))
      .orderBy(desc(stockMovement.occurredAt))
      .limit(limit);
  }

  async function summary() {
    const [totals] = await db
      .select({
        items: sql<number>`count(*)`,
        lowStock: sql<number>`sum(case when ${item.minQuantity} is not null and ${item.quantity} <= ${item.minQuantity} then 1 else 0 end)`,
        outOfStock: sql<number>`sum(case when ${item.quantity} <= 0 then 1 else 0 end)`,
        value: sql<number>`sum(coalesce(${item.price}, 0) * case when coalesce(${item.packageSize}, 0) >= ${MIN_PACKAGE_SIZE} then ${item.quantity} / ${item.packageSize} else 0 end)`,
      })
      .from(item)
      .where(and(own, active));
    const byCategory = await db
      .select({ categoryId: item.categoryId, name: category.name, count: sql<number>`count(*)` })
      .from(item)
      .leftJoin(category, eq(category.id, item.categoryId))
      .where(and(own, active))
      .groupBy(item.categoryId, category.name)
      .orderBy(desc(sql`count(*)`));
    return {
      items: totals?.items ?? 0,
      lowStock: totals?.lowStock ?? 0,
      outOfStock: totals?.outOfStock ?? 0,
      estimatedValue: Math.round((totals?.value ?? 0) * 100) / 100,
      byCategory,
    };
  }

  return {
    get,
    findByCode,
    search,
    lowStockReport,
    create,
    update,
    replaceImage,
    removeImage,
    adjustStock,
    setArchived,
    movements,
    summary,
  };
}

export type ItemWithNames = Item & { categoryName: string | null; locationName: string | null };
