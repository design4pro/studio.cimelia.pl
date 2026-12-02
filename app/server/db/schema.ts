import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { ColorFamily, Currency, Finish, MovementReason, Shape, Unit } from "~/lib/domain";
import { user } from "./auth-schema";

export * from "./auth-schema";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => new Date()),
};

export const category = sqliteTable(
  "category",
  {
    id: id(),
    userId: userId(),
    parentId: text("parent_id"),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("category_user_slug_uq").on(t.userId, t.slug)],
);

export const location = sqliteTable(
  "location",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    description: text("description"),
    ...timestamps,
  },
  (t) => [index("location_user_idx").on(t.userId)],
);

export const item = sqliteTable(
  "item",
  {
    id: id(),
    userId: userId(),
    categoryId: text("category_id").references(() => category.id, { onDelete: "set null" }),
    locationId: text("location_id").references(() => location.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    brand: text("brand"),
    series: text("series"),
    manufacturerCode: text("manufacturer_code"),
    sku: text("sku"),
    sizeLabel: text("size_label"),
    sizeMm: real("size_mm"),
    holeMm: real("hole_mm"),
    shape: text("shape").$type<Shape>(),
    material: text("material"),
    colorName: text("color_name"),
    colorFamily: text("color_family").$type<ColorFamily>(),
    finish: text("finish").$type<Finish>(),
    unit: text("unit").$type<Unit>().notNull().default("g"),
    packageSize: real("package_size"),
    quantity: real("quantity").notNull().default(0),
    minQuantity: real("min_quantity"),
    price: real("price"),
    currency: text("currency").$type<Currency>().default("PLN"),
    supplier: text("supplier"),
    sourceUrl: text("source_url"),
    imageKey: text("image_key"),
    notes: text("notes"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    index("item_user_idx").on(t.userId, t.archivedAt),
    index("item_user_category_idx").on(t.userId, t.categoryId),
    uniqueIndex("item_user_brand_code_uq")
      .on(t.userId, t.brand, t.manufacturerCode)
      .where(sql`${t.manufacturerCode} is not null`),
  ],
);

export const stockMovement = sqliteTable(
  "stock_movement",
  {
    id: id(),
    userId: userId(),
    itemId: text("item_id")
      .notNull()
      .references(() => item.id, { onDelete: "cascade" }),
    delta: real("delta").notNull(),
    quantityAfter: real("quantity_after").notNull(),
    reason: text("reason").$type<MovementReason>().notNull(),
    note: text("note"),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("movement_item_idx").on(t.itemId, t.occurredAt)],
);

export type Category = typeof category.$inferSelect;
export type Location = typeof location.$inferSelect;
export type Item = typeof item.$inferSelect;
export type NewItem = typeof item.$inferInsert;
export type StockMovement = typeof stockMovement.$inferSelect;
