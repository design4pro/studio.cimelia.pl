import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { AdjustStockInput, ItemFilter, ItemInput, ItemUpdate } from "~/lib/schemas";
import type { Db } from "../db/client";
import { ownsImage } from "../images";
import { category, item, location, stockMovement, type Item } from "../db/schema";
import { categoryService } from "./categories";
import { restockReport, type RestockReport } from "./restock";

export class InventoryError extends Error {
  constructor(
    public code: "not_found" | "duplicate" | "invalid" | "insufficient_stock",
    message: string,
    /** The input field the error is about ("categoryId", "locationId", "imageKey"), when there is one. */
    public field?: string,
  ) {
    super(message);
  }
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function itemService(db: Db, userId: string) {
  const own = eq(item.userId, userId);
  const active = isNull(item.archivedAt);

  async function assertRefs(input: Pick<ItemUpdate, "categoryId" | "locationId" | "imageKey">) {
    if (input.imageKey && !ownsImage(userId, input.imageKey)) throw new InventoryError("invalid", "Image not found", "imageKey");
    if (input.categoryId) {
      const [c] = await db.select({ id: category.id }).from(category)
        .where(and(eq(category.userId, userId), eq(category.id, input.categoryId)));
      if (!c) throw new InventoryError("invalid", "Category not found", "categoryId");
    }
    if (input.locationId) {
      const [l] = await db.select({ id: location.id }).from(location)
        .where(and(eq(location.userId, userId), eq(location.id, input.locationId)));
      if (!l) throw new InventoryError("invalid", "Location not found", "locationId");
    }
  }

  async function get(id: string) {
    const [row] = await db.select().from(item).where(and(own, eq(item.id, id)));
    return row ?? null;
  }

  async function findByCode(manufacturerCode: string, brand?: string | null) {
    const conds = [own, eq(sql`lower(${item.manufacturerCode})`, manufacturerCode.toLowerCase())];
    if (brand) conds.push(eq(sql`lower(${item.brand})`, brand.toLowerCase()));
    const [row] = await db.select().from(item).where(and(...conds)).limit(1);
    return row ?? null;
  }

  /** Active items at or below their alert level. */
  const lowStock = and(active, isNotNull(item.minQuantity), lte(item.quantity, item.minQuantity))!;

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
    const conds: SQL[] = [own, filter.lowStock ? lowStock : active];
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
      filter.sort === "updated" ? [desc(item.updatedAt)]
      : filter.sort === "quantity" ? [asc(item.quantity), asc(item.name)]
      : filter.sort === "code" ? [asc(item.manufacturerCode), asc(item.name)]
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
    const rows = await selectWithNames()
      .where(and(own, lowStock))
      .orderBy(asc(item.quantity), asc(item.name));
    return restockReport(rows.map(withNames));
  }

  async function create(input: ItemInput, opts: { reason?: "purchase" | "adjustment" } = {}) {
    await assertRefs(input);
    if (input.manufacturerCode && (await findByCode(input.manufacturerCode, input.brand))) {
      throw new InventoryError("duplicate", `An item with code ${input.manufacturerCode} already exists`);
    }
    const quantity = input.quantity ?? 0;
    const id = crypto.randomUUID();
    const values = { ...input, id, userId, quantity, tags: input.tags ?? [] };
    const insertItem = db.insert(item).values(values).returning();
    if (quantity > 0) {
      const [[row]] = await db.batch([
        insertItem,
        db.insert(stockMovement).values({
          userId,
          itemId: id,
          delta: quantity,
          quantityAfter: quantity,
          reason: opts.reason ?? "purchase",
          note: null,
        }),
      ]);
      return row;
    }
    const [row] = await insertItem;
    return row;
  }

  async function update(id: string, input: ItemUpdate) {
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Item not found");
    await assertRefs(input);
    const { quantity, ...rest } = input; // quantity changes only through adjustStock
    const code = rest.manufacturerCode !== undefined ? rest.manufacturerCode : current.manufacturerCode;
    const brand = rest.brand !== undefined ? rest.brand : current.brand;
    if (code) {
      const clash = await findByCode(code, brand);
      if (clash && clash.id !== id) throw new InventoryError("duplicate", `An item with code ${code} already exists`);
    }
    const [row] = await db.update(item).set(rest).where(and(own, eq(item.id, id))).returning();
    if (quantity != null && quantity !== current.quantity) {
      return (await adjustStock(id, { delta: quantity - current.quantity, reason: "adjustment", note: null })).item;
    }
    return row;
  }

  async function adjustStock(id: string, input: AdjustStockInput) {
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Item not found");
    const next = Math.round((current.quantity + input.delta) * 1000) / 1000;
    if (next < 0) {
      throw new InventoryError(
        "insufficient_stock",
        `Not enough stock: ${current.quantity} ${current.unit} available, tried to remove ${-input.delta}`,
      );
    }
    // Both statements run in one D1 transaction; the movement records the quantity after the change.
    await db.batch([
      db.update(item)
        .set({ quantity: sql`round(${item.quantity} + ${input.delta}, 3)` })
        .where(and(own, eq(item.id, id))),
      db.insert(stockMovement).select(
        db
          .select({
            id: sql<string>`${crypto.randomUUID()}`.as("id"),
            userId: item.userId,
            itemId: item.id,
            delta: sql<number>`${input.delta}`.as("delta"),
            quantityAfter: item.quantity,
            reason: sql<string>`${input.reason}`.as("reason"),
            note: sql<string | null>`${input.note ?? null}`.as("note"),
            occurredAt: sql<number>`${Date.now()}`.as("occurred_at"),
            createdAt: sql<number>`${Date.now()}`.as("created_at"),
          })
          .from(item)
          .where(and(own, eq(item.id, id))),
      ),
    ]);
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
        value: sql<number>`sum(coalesce(${item.price}, 0) * case when coalesce(${item.packageSize}, 0) > 0 then ${item.quantity} / ${item.packageSize} else 0 end)`,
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

  return { get, findByCode, search, lowStockReport, create, update, adjustStock, setArchived, movements, summary };
}

export type ItemWithNames = Item & { categoryName: string | null; locationName: string | null };
