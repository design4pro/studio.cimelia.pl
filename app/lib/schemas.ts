import { z } from "zod";
import { BEAD_VIEWS, FLIPS, ROTATIONS } from "./beading/bead-mode";
import { GRID_ALPHABET, isMaskText, maskLength, MAX_CELLS, MAX_COLORS, MAX_COLS, MAX_ROWS } from "./beading/grid";
import { isSymbol } from "./beading/palette";
import { DESIGN_BEAD_KEYS } from "./beading/sizing";
import { minCols } from "./beading/stitches";
import {
  BEAD_UNITS,
  COLOR_FAMILIES,
  COLOR_SOURCES,
  CORDS,
  CURRENCIES,
  DESIGN_STITCHES,
  FINISHES,
  MOVEMENT_REASONS,
  SHAPES,
  UNITS,
} from "./domain";

// Helpers of the filter and design schemas, which still read form strings themselves (an empty string means "not set").
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = (max = 200) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
// "2,5" and "2.5" both parse as 2.5 (Polish decimal comma).
const toNumber = (v: unknown) => {
  const e = emptyToNull(v);
  return typeof e === "string" ? Number(e.replace(",", ".")) : e;
};
const optEnum = <T extends readonly [string, ...string[]]>(values: T) => z.preprocess(emptyToNull, z.enum(values).nullable().optional());

// ---------------------------------------------------------------------------------------------
// Core schemas (plan service-input-parsing §3): the one schema per entity that an inventory module parses
// its input with, and that MCP gets as the tool `inputSchema`. Plain types, no string coercion: "5" for a
// number is refused. They only trim, lowercase a hex colour, turn an empty text into null and fill defaults,
// so parsing twice (the MCP SDK first, then the module) gives the same result. Strings from a form are
// turned into values by `formInput` (~/lib/form-input) before the module parses them.
// A `.describe()` goes before `.default()`: unwrapping a default drops a description set after it.

/** Text up to `max`; blank becomes null. */
const plainText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .overwrite((v) => (v === "" ? null : v));
const plainNumber = () => z.number().nonnegative().nullable().optional();
/** A positive number up to `max` (geometry overrides: 0 would break the gram converters). */
const plainPositive = (max: number) => z.number().positive().max(max).nullable().optional();
// Only http(s) links: a stored "javascript:" or "data:" URL would end up in an <a href>.
const plainUrl = () =>
  z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .nullable()
    .optional();
const plainEnum = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values).nullable().optional();

type WithoutDefaults<Shape extends z.ZodRawShape> = { [K in keyof Shape]: Shape[K] extends z.ZodDefault<infer T> ? T : Shape[K] };
/**
 * The update schema of a create schema: every field optional and none with a default. A plain `.partial()`
 * keeps the defaults, so an update without `unit` would reset the unit to "g".
 */
function updateOf<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>) {
  const shape = Object.fromEntries(Object.entries(schema.shape).map(([k, v]) => [k, v instanceof z.ZodDefault ? v.unwrap() : v]));
  return z.object(shape as WithoutDefaults<Shape>).partial();
}

export const itemCreateSchema = z.object({
  name: z.string().trim().min(1).max(200).describe("Display name, e.g. 'Toho Round 8/0 Transparent Cobalt'"),
  beadId: plainText(64),
  categoryId: plainText(64).describe("Category id from list_categories"),
  locationId: plainText(64).describe("Location id from list_locations"),
  brand: plainText().describe("Manufacturer, e.g. TOHO, Miyuki"),
  series: plainText().describe("Product line, e.g. Round, Treasure, Delica"),
  manufacturerCode: plainText(64).describe("Manufacturer/shop code, e.g. TR-08-8"),
  sku: plainText(64),
  sizeLabel: plainText(32).describe("Seed bead size, e.g. 8/0, 11/0"),
  sizeMm: plainNumber(),
  holeMm: plainNumber(),
  shape: plainEnum(SHAPES),
  material: plainText(),
  colorName: plainText().describe("Manufacturer color name, e.g. 'Transparent Cobalt'"),
  colorFamily: plainEnum(COLOR_FAMILIES),
  finish: plainEnum(FINISHES),
  unit: z.enum(UNITS).describe("Stock unit").default("g"),
  packageSize: plainNumber().describe("Amount in one shop package, in `unit`"),
  quantity: plainNumber().describe("Stock in `unit`; on create it is the starting stock, recorded as a purchase"),
  minQuantity: plainNumber().describe("Low stock alert threshold, in `unit`"),
  price: plainNumber().describe("Price per package"),
  currency: plainEnum(CURRENCIES),
  supplier: plainText(),
  sourceUrl: plainUrl(),
  imageKey: plainText(300),
  notes: plainText(5000),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
});
/** What `items.create` takes. */
export type ItemInput = z.input<typeof itemCreateSchema>;

export const itemUpdateSchema = updateOf(itemCreateSchema);
/** What `items.update` takes. */
export type ItemUpdate = z.input<typeof itemUpdateSchema>;

/** Longest stock movement note. */
export const MAX_STOCK_NOTE = 500;
export const adjustStockSchema = z.object({
  delta: z
    .number()
    .refine((n) => n !== 0, "Delta must not be zero")
    .describe("Amount to add (positive) or remove (negative), in the item's unit"),
  reason: z
    .enum(MOVEMENT_REASONS)
    .describe("'purchase' for buying, 'used' for consumption in a project, 'adjustment' for corrections after counting"),
  note: plainText(MAX_STOCK_NOTE),
});
export type AdjustStockInput = z.input<typeof adjustStockSchema>;

export const SORTS = ["name", "updated", "quantity", "code"] as const;
export const itemFilterSchema = z.object({
  q: optText(100),
  categoryId: optText(64),
  locationId: optText(64),
  colorFamily: optEnum(COLOR_FAMILIES),
  finish: optEnum(FINISHES),
  shape: optEnum(SHAPES),
  sizeLabel: optText(32),
  lowStock: z.preprocess((v) => v === true || v === "1" || v === "true", z.boolean()).optional(),
  sort: z.preprocess(emptyToNull, z.enum(SORTS).nullable().optional()),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ItemFilter = z.infer<typeof itemFilterSchema>;

/** A positive number up to `max` (geometry overrides: 0 would break the gram converters). Accepts "2,5". */
const optPositive = (max: number) => z.preprocess(toNumber, z.number().finite().positive().max(max).nullable().optional());

// No imageKey: a bead's photo is set only through beads.replaceImage / removeImage (the image / removeImage intents)
// and inside the service (saveImported, addToStock), never from form or tool input.
export const beadCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  brand: plainText(),
  series: plainText(),
  manufacturerCode: plainText(64),
  shape: plainEnum(SHAPES),
  sizeLabel: plainText(32),
  finish: plainEnum(FINISHES),
  colorName: plainText(),
  colorFamily: plainEnum(COLOR_FAMILIES),
  material: plainText(),
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .overwrite((v) => v.toLowerCase())
    .nullable()
    .optional(),
  colorSource: plainEnum(COLOR_SOURCES),
  diameterMm: plainPositive(30),
  lengthMm: plainPositive(30),
  holeMm: plainPositive(10),
  beadsPerGram: plainPositive(5000),
  unit: z.enum(BEAD_UNITS).default("g"),
  packageSize: plainNumber(),
  price: plainNumber(),
  currency: plainEnum(CURRENCIES),
  supplier: plainText(),
  sourceUrl: plainUrl(),
  notes: plainText(5000),
});
/** What `beads.create` takes. */
export type BeadInput = z.input<typeof beadCreateSchema>;

export const beadUpdateSchema = updateOf(beadCreateSchema);
/** What `beads.update` and the edits of `beads.saveImported` take. */
export type BeadUpdate = z.input<typeof beadUpdateSchema>;

const flag = () => z.preprocess((v) => v === true || v === "1" || v === "true", z.boolean()).optional();

export const beadFilterSchema = z.object({
  q: optText(100),
  brand: optText(),
  sizeLabel: optText(32),
  finish: optEnum(FINISHES),
  colorFamily: optEnum(COLOR_FAMILIES),
  shape: optEnum(SHAPES),
  inStock: flag(),
  showArchived: flag(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0),
});
export type BeadFilter = z.infer<typeof beadFilterSchema>;

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  parentId: plainText(64),
});
export type CategoryInput = z.input<typeof categoryInputSchema>;
export const locationInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: plainText(300),
});
export type LocationInput = z.input<typeof locationInputSchema>;

// ---------------------------------------------------------------------------------------------
// Designs (plan bead-designer-phase-2 §3.11). Each schema lists only fields a user may set; the
// service builds its own values field by field. Server-owned fields (id, userId, stored revision,
// preview, beadworkLengthMm, the hex/code/label copies of bead entries, timestamps) are in none of them.

/** A non-negative number up to `max`. Accepts "2,5". */
const optNumberMax = (max: number) => z.preprocess(toNumber, z.number().finite().nonnegative().max(max).nullable().optional());
/** A whole number in [min, max]. Accepts form strings ("12"). */
const intIn = (min: number, max: number) => z.preprocess((v) => toNumber(v) ?? undefined, z.number().int().min(min).max(max));

/** Fields of the create form a user may also change later in settings. */
const designSettingsFields = {
  name: z.string().trim().min(1).max(120),
  wristCm: optPositive(40),
  easeCm: optNumberMax(10),
  claspMm: optNumberMax(100),
  cord: optEnum(CORDS),
  collection: optText(80),
};

export const designCreateSchema = z
  .object({
    ...designSettingsFields,
    stitch: z.enum(DESIGN_STITCHES),
    bead: z.enum(DESIGN_BEAD_KEYS),
    cols: intIn(1, MAX_COLS),
    rows: intIn(1, MAX_ROWS),
  })
  .superRefine((v, ctx) => {
    if (v.stitch === "stringing" && v.cols !== 1) {
      ctx.addIssue({ code: "custom", path: ["cols"], message: "A stringing design has one column" });
    }
    const min = minCols(v.stitch);
    if (v.cols < min) {
      ctx.addIssue({ code: "custom", path: ["cols"], message: `At least ${min} columns` });
    }
    if (v.cols * v.rows > MAX_CELLS) {
      ctx.addIssue({ code: "custom", path: ["rows"], message: `At most ${MAX_CELLS} cells` });
    }
  });
export type DesignCreateInput = z.infer<typeof designCreateSchema>;

/** Settings: name, collection, wrist, ease, clasp, cord. All optional; absent fields are not changed. */
export const designSettingsSchema = z.object(designSettingsFields).partial();
export type DesignSettingsInput = z.infer<typeof designSettingsSchema>;

const symbolSchema = z.string().refine(isSymbol, "Unknown symbol");

const savePaletteEntrySchema = z.discriminatedUnion("kind", [
  // A bead entry carries only its bead and symbol: hex, code and label are copied from the bead row by the server.
  z.object({ kind: z.literal("bead"), beadId: z.string().min(1).max(64), symbol: symbolSchema }),
  z.object({
    kind: z.literal("custom"),
    hex: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .transform((v) => v.toLowerCase()),
    label: z.string().trim().min(1).max(80),
    symbol: symbolSchema,
  }),
]);
export type SavePaletteEntry = z.infer<typeof savePaletteEntrySchema>;

/** Highest palette index used in a grid string of the grid alphabet, -1 for none, -2 for a bad character. */
function maxGridIndex(grid: string): number {
  let max = -1;
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i];
    if (c === ".") continue;
    const k = GRID_ALPHABET.indexOf(c);
    if (k < 0) return -2;
    if (k > max) max = k;
  }
  return max;
}

/** JSON body of POST /designs/:id/save. */
export const designSaveSchema = z
  .object({
    /** The revision the browser started from; only compared. */
    revision: z.string().min(1).max(64),
    cols: z.number().int().min(1).max(MAX_COLS),
    rows: z.number().int().min(1).max(MAX_ROWS),
    grid: z
      .string()
      .max(MAX_CELLS)
      .regex(/^[.0-9A-Za-z]*$/),
    /** Locked cells, 6 per character in base64url (plan §3.15.1): at most ceil(30 000 / 6) = 5 000 characters. */
    mask: z
      .string()
      .max(maskLength(MAX_CELLS))
      .regex(/^[A-Za-z0-9_-]*$/)
      .nullable(),
    palette: z.array(savePaletteEntrySchema).max(MAX_COLORS),
  })
  .superRefine((v, ctx) => {
    const cells = v.cols * v.rows;
    if (cells > MAX_CELLS) ctx.addIssue({ code: "custom", path: ["rows"], message: `At most ${MAX_CELLS} cells` });
    if (v.grid.length !== cells) {
      ctx.addIssue({ code: "custom", path: ["grid"], message: "Grid length must be cols × rows" });
    } else if (maxGridIndex(v.grid) >= v.palette.length) {
      ctx.addIssue({ code: "custom", path: ["grid"], message: "Grid uses a colour that is not in the palette" });
    }
    if (v.mask != null && !isMaskText(v.mask, cells)) {
      ctx.addIssue({ code: "custom", path: ["mask"], message: "Mask must be a 6-cells-per-character mask of cols × rows" });
    }
    const beadIds = new Set<string>();
    const symbols = new Set<string>();
    v.palette.forEach((entry, i) => {
      if (entry.kind === "bead") {
        if (beadIds.has(entry.beadId)) {
          ctx.addIssue({ code: "custom", path: ["palette", i, "beadId"], message: "This bead is already in the palette" });
        }
        beadIds.add(entry.beadId);
      }
      if (symbols.has(entry.symbol)) {
        ctx.addIssue({ code: "custom", path: ["palette", i, "symbol"], message: "This symbol is already used" });
      }
      symbols.add(entry.symbol);
    });
  });
export type DesignSaveInput = z.infer<typeof designSaveSchema>;

/**
 * JSON body of POST /designs/:id/tracker: Bead Mode Progress (ADR 0003), the fields a user sets and nothing else. Only
 * the shape is checked here; the reducer's `normalise` checks the corner and the Done lines against the stored stitch
 * and size and clamps the Line and the Bead step to a bead that exists. A field left out takes the reducer's default.
 */
export const designTrackerSchema = z.object({
  corner: z.string().max(20).optional(),
  line: z.number().finite().optional(),
  bead: z.number().finite().optional(),
  /** Done lines, the mask encoding. The cap is the grid's own (a mask of the largest design); `normalise` holds the 2 000-Line rule. */
  done: z
    .string()
    .max(maskLength(MAX_CELLS))
    .regex(/^[A-Za-z0-9_-]*$/)
    .optional(),
  rotate: z.literal([...ROTATIONS]).optional(),
  flip: z.literal([...FLIPS]).optional(),
  autoTurn: z.boolean().optional(),
  view: z.literal([...BEAD_VIEWS]).optional(),
});
export type DesignTrackerInput = z.infer<typeof designTrackerSchema>;

export const designFilterSchema = z.object({
  q: optText(100),
  /** 2b: the collection filter. */
  collection: optText(80),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).default(0),
});
export type DesignFilter = z.infer<typeof designFilterSchema>;

// Shopping list (spec #26, ticket #36, ADR 0002). Only what the user sets on a row: the bead, the unit and the source
// design are the server's, so a caller cannot name them.
/** The most one shopping list row may ask for; a bead count or a weight far beyond any real order is a typo. */
export const MAX_SHOPPING_QUANTITY = 1_000_000;
export const shoppingUpdateSchema = z.object({
  quantity: z.number().min(0.001).max(MAX_SHOPPING_QUANTITY).describe("How much to buy, in the row's own unit"),
});
export type ShoppingUpdateInput = z.infer<typeof shoppingUpdateSchema>;
export const shoppingBoughtSchema = z.object({ bought: z.boolean() });
export type ShoppingBoughtInput = z.infer<typeof shoppingBoughtSchema>;

// ---------------------------------------------------------------------------------------------
// Settings → Connected apps (plan oauth-revoke-tokens §3.4). Only fields the signed-in user sets: the
// user id comes from the session and the client id from the consent row, never from the form.
export const connectedAppRevokeSchema = z.object({
  intent: z.literal("revoke"),
  id: z.string().min(1).max(200),
});
