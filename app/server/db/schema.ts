import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { Colorway, PaletteEntry } from "~/lib/beading/palette";
import type { Preview } from "~/lib/beading/preview";
import type { ReferenceImage } from "~/lib/beading/reference-image";
import type { StampColor } from "~/lib/beading/stamp";
import type {
  BeadShapeForDesign,
  BeadUnit,
  ColorFamily,
  ColorSource,
  Cord,
  Currency,
  Finish,
  LoomEnding,
  MovementReason,
  Shape,
  Stitch,
  Unit,
} from "~/lib/domain";
import { user } from "./auth-schema";

export * from "./auth-schema";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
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

/** A user's catalog of beads they use or want. Separate from stock (`item`), which links to it with `item.beadId`. */
export const bead = sqliteTable(
  "bead",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    brand: text("brand"),
    series: text("series"),
    manufacturerCode: text("manufacturer_code"),
    shape: text("shape").$type<Shape>(),
    sizeLabel: text("size_label"),
    finish: text("finish").$type<Finish>(),
    colorName: text("color_name"),
    colorFamily: text("color_family").$type<ColorFamily>(),
    material: text("material"),
    colorHex: text("color_hex"),
    colorSource: text("color_source").$type<ColorSource>(),
    // Geometry overrides only: null means "use the default" from ~/lib/beading/geometry.
    diameterMm: real("diameter_mm"),
    lengthMm: real("length_mm"),
    holeMm: real("hole_mm"),
    beadsPerGram: real("beads_per_gram"),
    unit: text("unit").$type<BeadUnit>().notNull().default("g"),
    packageSize: real("package_size"),
    price: real("price"),
    currency: text("currency").$type<Currency>().default("PLN"),
    supplier: text("supplier"),
    sourceUrl: text("source_url"),
    imageKey: text("image_key"),
    notes: text("notes"),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    /** Swatch made: when the user beaded a test piece with this bead, null for not yet. */
    swatchMadeAt: integer("swatch_made_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [
    index("bead_user_name_idx").on(t.userId, t.name),
    index("bead_user_archived_idx").on(t.userId, t.archivedAt),
    uniqueIndex("bead_user_brand_code_uq").on(t.userId, t.brand, t.manufacturerCode).where(sql`${t.manufacturerCode} is not null`),
  ],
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
    beadId: text("bead_id").references(() => bead.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("item_user_idx").on(t.userId, t.archivedAt),
    index("item_user_category_idx").on(t.userId, t.categoryId),
    uniqueIndex("item_user_brand_code_uq").on(t.userId, t.brand, t.manufacturerCode).where(sql`${t.manufacturerCode} is not null`),
    uniqueIndex("item_user_bead_uq").on(t.userId, t.beadId).where(sql`${t.beadId} is not null`),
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

/**
 * A bead design (plan bead-designer-phase-2 §3.1). `grid` is one character per cell (~/lib/beading/grid);
 * `palette`, `preview`, `beadworkLengthMm` and `revision` are written only by the design service.
 */
export const design = sqliteTable(
  "design",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    stitch: text("stitch").$type<Stitch>().notNull(),
    beadSize: text("bead_size").notNull(),
    beadShape: text("bead_shape").$type<BeadShapeForDesign>().notNull(),
    cols: integer("cols").notNull(),
    rows: integer("rows").notNull(),
    // The Drop count (ADR 0010): how many beads one Stitch group holds, 1 to 3, fixed when the design is created. Only a
    // peyote or brick design has more than 1. Existing rows read as 1.
    drop: integer("drop").notNull().default(1),
    // The Fringe of a brick design (ADR 0010): the last this many of its `rows` grid rows, 0 for none. Existing rows read as 0.
    fringeRows: integer("fringe_rows").notNull().default(0),
    grid: text("grid").notNull(),
    mask: text("mask"),
    // The Palette of the Current colourway (ADR 0008): every reader of the design's colours reads this one.
    palette: text("palette", { mode: "json" }).$type<PaletteEntry[]>().notNull(),
    // The name of the Current colourway, null while it is unnamed.
    colorwayName: text("colorway_name"),
    // The Colourways that are not current (ADR 0008), null (never []) when there are none. Written only by the design
    // service; a switch is a save that swaps one of them with `palette` and `colorway_name`.
    colorways: text("colorways", { mode: "json" }).$type<Colorway[]>(),
    preview: text("preview", { mode: "json" }).$type<Preview>().notNull(),
    beadworkLengthMm: real("beadwork_length_mm").notNull(),
    revision: text("revision").notNull(),
    wristCm: real("wrist_cm"),
    easeCm: real("ease_cm"),
    claspMm: real("clasp_mm"),
    cord: text("cord").$type<Cord>(),
    // A loom design's look in its Design thumbnail (ADR 0012): the Ending, whether its Warps are shown, and the one Warp
    // colour (null = black). Drawing only; no count depends on them. Written only on a loom design; other stitches keep
    // the defaults. Existing rows read as Square, Warps off.
    loomEnding: text("loom_ending").$type<LoomEnding>().notNull().default("square"),
    warpShown: integer("warp_shown", { mode: "boolean" }).notNull().default(false),
    warpHex: text("warp_hex"),
    collection: text("collection"),
    // Bead Mode Progress (ADR 0003): one nullable JSON document per design, null until the user starts. The shape is
    // owned by the Bead Mode module; a save that changes cols or rows resets it, `duplicate` never copies it.
    trackerState: text("tracker_state", { mode: "json" }).$type<Record<string, unknown>>(),
    // The Reference image (ADR 0005), null for none. Written only by the design service's own methods; never part of
    // a save body or a Design file.
    referenceImage: text("reference_image", { mode: "json" }).$type<ReferenceImage>(),
    ...timestamps,
  },
  (t) => [index("design_user_updated_idx").on(t.userId, t.updatedAt), index("design_user_collection_idx").on(t.userId, t.collection)],
);

/**
 * Why a colour cannot be subtracted from stock, in the order the rules check:
 * no linked item (a custom colour has none), an archived item, an item unit other than g or pcs, or a gram item
 * whose bead has no beads per gram. Never guess a conversion (ADR 0001).
 */
export type SkipReason = "no_item" | "archived_item" | "unsupported_unit" | "no_beads_per_gram";

/**
 * The stored lines of a Deduction (ADR 0001). Undo reads only `itemId` and `subtracted` from `items`, so a deleted bead
 * (`beadId` null) never loses the item to add back to. `skipped` lists the colours that could not be subtracted, with why.
 * `colorwayName` is the Current colourway's name at that time (ADR 0008); absent for an unnamed one, and in rows made
 * before Colourways.
 */
export type DeductionLines = {
  colorwayName?: string;
  items: {
    itemId: string;
    beadId: string | null;
    code: string | null;
    label: string;
    unit: BeadUnit;
    subtracted: number;
    short: number;
  }[];
  skipped: { beadId: string | null; code: string | null; label: string; reason: SkipReason }[];
};

/** The one Deduction of a design (ADR 0001): unique on `design_id`, gone with the design; the stock movements stay. */
export const designDeduction = sqliteTable(
  "design_deduction",
  {
    id: id(),
    userId: userId(),
    designId: text("design_id")
      .notNull()
      .references(() => design.id, { onDelete: "cascade" }),
    createdAt: timestamps.createdAt,
    lines: text("lines", { mode: "json" }).$type<DeductionLines>().notNull(),
  },
  (t) => [uniqueIndex("design_deduction_design_uq").on(t.designId)],
);

/** A catalog bead to buy (ADR 0002): one row per user and bead, gone with the bead; the source design may go (set null). */
export const shoppingItem = sqliteTable(
  "shopping_item",
  {
    id: id(),
    userId: userId(),
    beadId: text("bead_id")
      .notNull()
      .references(() => bead.id, { onDelete: "cascade" }),
    quantity: real("quantity").notNull(),
    unit: text("unit").$type<BeadUnit>().notNull(),
    boughtAt: integer("bought_at", { mode: "timestamp_ms" }),
    sourceDesignId: text("source_design_id").references(() => design.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("shopping_item_user_bead_uq").on(t.userId, t.beadId)],
);

/**
 * A Stamp (issue #253): `cells` is a grid string (~/lib/beading/grid) of cols × rows that starts on a stagger boundary,
 * its indexes pointing into `colors`. `fromFringe` is true for a cut from a brick design's Fringe rows, false for one from
 * body rows (every other Stitch has only those). No key on a bead id in there, so deleting a Bead is never blocked.
 * Written only by the stamp service, which holds a user to the Stamp cap.
 */
export const stamp = sqliteTable(
  "stamp",
  {
    id: id(),
    userId: userId(),
    name: text("name").notNull(),
    stitch: text("stitch").$type<Stitch>().notNull(),
    drop: integer("drop").notNull(),
    cols: integer("cols").notNull(),
    rows: integer("rows").notNull(),
    cells: text("cells").notNull(),
    fromFringe: integer("from_fringe", { mode: "boolean" }).notNull(),
    colors: text("colors", { mode: "json" }).$type<StampColor[]>().notNull(),
    ...timestamps,
  },
  (t) => [index("stamp_user_match_idx").on(t.userId, t.stitch, t.drop)],
);

export type Bead = typeof bead.$inferSelect;
export type NewBead = typeof bead.$inferInsert;
export type Category = typeof category.$inferSelect;
export type Location = typeof location.$inferSelect;
export type Item = typeof item.$inferSelect;
export type NewItem = typeof item.$inferInsert;
export type StockMovement = typeof stockMovement.$inferSelect;
export type Design = typeof design.$inferSelect;
export type NewDesign = typeof design.$inferInsert;
export type DesignDeduction = typeof designDeduction.$inferSelect;
export type ShoppingItem = typeof shoppingItem.$inferSelect;
export type Stamp = typeof stamp.$inferSelect;
