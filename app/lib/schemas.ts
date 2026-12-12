import { z } from "zod";
import { BEAD_VIEWS, FLIPS, ROTATIONS } from "./beading/bead-mode";
import { emptyGridText, GRID_ALPHABET, isMaskText, maskLength, MAX_CELLS, MAX_COLORS, MAX_COLS, MAX_ROWS } from "./beading/grid";
import { colorwayNameKey, isSymbol, stripControls } from "./beading/palette";
import { DESIGN_BEAD_KEYS } from "./beading/sizing";
import { cutRegion } from "./beading/stamp";
import { colsProblems, fringeProblem, hasDropCount, MAX_DROP } from "./beading/stitches";
import { STOCK_IMPORT_MAX_BRAND, STOCK_IMPORT_MAX_CODE, STOCK_IMPORT_MAX_ROWS, STOCK_IMPORT_MODES } from "./stock-import";
import {
  BEAD_UNITS,
  COLOR_FAMILIES,
  COLOR_SOURCES,
  CORDS,
  CURRENCIES,
  DESIGN_STITCHES,
  type DesignStitch,
  FINISHES,
  LOOM_ENDINGS,
  MOVEMENT_REASONS,
  SHAPES,
  UNITS,
} from "./domain";

// The longest values of the texts that more than one input names. The MCP tools bound their own fields with them too.
export const MAX_ID = 64;
export const MAX_CODE = 64;
export const MAX_BRAND = 200;
export const MAX_SIZE_LABEL = 32;
export const MAX_QUERY = 100;
export const MAX_COLLECTION = 80;
export const MAX_URL = 2000;

// The largest values of the numbers. The MCP tools bound their own fields with them too.
/** The most of one stock amount (a quantity, a package size, one change), and the most an addition may leave an Item with. */
export const MAX_STOCK_AMOUNT = 1_000_000;
/** The smallest package size above 0 (0 is "no package size"): the precision of quantities. */
export const MIN_PACKAGE_SIZE = 0.001;
export const MAX_PRICE = 1_000_000;
/** The size and the hole of an Item, in mm. */
export const MAX_ITEM_MM = 1_000;
/** Shop packages bought in one import. */
export const MAX_PACKAGES = 1_000;
/** How far a list is paged. */
export const MAX_OFFSET = 1_000_000;

// Two kinds of text, for these schemas and the MCP tools. Functions, so the bounds test does not walk them as schemas.
/** Trimmed, then measured: padding does not count. A tool field that a schema here parses again takes this, as it trims. */
export const trimmedText = (max: number) => z.string().trim().max(max);
/** Measured and matched as sent: padding counts and is part of the value. */
export const exactText = (max: number) => z.string().max(max);

// Helpers of the filter and design schemas, which still read form strings themselves (an empty string means "not set").
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = (max = 200) => z.preprocess(emptyToNull, trimmedText(max).nullable().optional());
// "2,5" and "2.5" both parse as 2.5 (Polish decimal comma).
const toNumber = (v: unknown) => {
  const e = emptyToNull(v);
  return typeof e === "string" ? Number(e.replace(",", ".")) : e;
};
const optEnum = <T extends readonly [string, ...string[]]>(values: T) => z.preprocess(emptyToNull, z.enum(values).nullable().optional());
const flag = () => z.preprocess((v) => v === true || v === "1" || v === "true", z.boolean()).optional();

// ---------------------------------------------------------------------------------------------
// Core schemas (plan service-input-parsing §3): the one schema per entity that an inventory module parses
// its input with, and that MCP gets as the tool `inputSchema`. Plain types, no string coercion: "5" for a
// number is refused. They only trim, lowercase a hex colour, turn an empty text into null, drop control characters and
// lone surrogates from the text of a Bead and of a design file and from an Item's brand and code (`cleanText`,
// ADR 0009) and fill defaults,
// so parsing twice (the MCP SDK first, then the module) gives the same result. Strings from a form are
// turned into values by `formInput` (~/lib/form-input) before the module parses them.
// A `.describe()` goes before `.default()`: unwrapping a default drops a description set after it.

/** Text up to `max`; blank becomes null. */
const plainText = (max = 200) =>
  trimmedText(max)
    .nullable()
    .optional()
    .overwrite((v) => (v === "" ? null : v));
/** A label or name: control characters and lone surrogates are dropped (`stripControls`), then trimmed. */
const cleanText = () => z.string().overwrite(stripControls).trim();
/** `plainText` with control characters and lone surrogates dropped first, so a text that is only those becomes null. */
const cleanPlainText = (max = 200) =>
  cleanText()
    .max(max)
    .nullable()
    .optional()
    .overwrite((v) => (v === "" ? null : v));
const plainNumber = (max: number) => z.number().nonnegative().max(max).nullable().optional();
/** A tiny size would divide a quantity into more packages than a number holds. */
const plainPackageSize = () =>
  z
    .number()
    .nonnegative()
    .max(MAX_STOCK_AMOUNT)
    .refine((n) => n === 0 || n >= MIN_PACKAGE_SIZE, `Package size is 0 (none) or at least ${MIN_PACKAGE_SIZE}`)
    .nullable()
    .optional();
/** A positive number up to `max` (geometry overrides: 0 would break the gram converters). */
const plainPositive = (max: number) => z.number().positive().max(max).nullable().optional();
// Only http(s) links: a stored "javascript:" or "data:" URL would end up in an <a href>.
const plainUrl = () =>
  z
    .url({ protocol: /^https?$/ })
    .max(MAX_URL)
    .nullable()
    .optional();
const plainEnum = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values).nullable().optional();
/** The length of a hex colour like #1a2b3c. */
const HEX_LENGTH = 7;
/** `text` held to a hex colour, in lower case. Without a `message`, zod's own is the one a caller reads. */
const hexColor = (text = z.string(), message?: string) =>
  text
    .regex(/^#[0-9a-fA-F]{6}$/, message)
    .max(HEX_LENGTH)
    .overwrite((v) => v.toLowerCase());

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
  beadId: plainText(MAX_ID),
  categoryId: plainText(MAX_ID).describe("Category id from list_categories"),
  locationId: plainText(MAX_ID).describe("Location id from list_locations"),
  brand: cleanPlainText(MAX_BRAND).describe("Manufacturer, e.g. TOHO, Miyuki"),
  series: plainText().describe("Product line, e.g. Round, Treasure, Delica"),
  manufacturerCode: cleanPlainText(MAX_CODE).describe("Manufacturer/shop code, e.g. TR-08-8"),
  sku: plainText(64),
  sizeLabel: plainText(MAX_SIZE_LABEL).describe("Seed bead size, e.g. 8/0, 11/0"),
  sizeMm: plainNumber(MAX_ITEM_MM),
  holeMm: plainNumber(MAX_ITEM_MM),
  shape: plainEnum(SHAPES),
  material: plainText(),
  colorName: plainText().describe("Manufacturer color name, e.g. 'Transparent Cobalt'"),
  colorFamily: plainEnum(COLOR_FAMILIES),
  finish: plainEnum(FINISHES),
  unit: z.enum(UNITS).describe("Stock unit").default("g"),
  packageSize: plainPackageSize().describe("Amount in one shop package, in `unit`: 0 (none) or at least 0.001"),
  quantity: plainNumber(MAX_STOCK_AMOUNT).describe("Stock in `unit`; on create it is the starting stock, recorded as a purchase"),
  minQuantity: plainNumber(MAX_STOCK_AMOUNT).describe("Low stock alert threshold, in `unit`"),
  price: plainNumber(MAX_PRICE).describe("Price per package"),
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
    .min(-MAX_STOCK_AMOUNT)
    .max(MAX_STOCK_AMOUNT)
    .refine((n) => n !== 0, "Delta must not be zero")
    .describe("Amount to add (positive) or remove (negative), in the item's unit"),
  reason: z
    .enum(MOVEMENT_REASONS)
    .describe("'purchase' for buying, 'used' for consumption in a project, 'adjustment' for corrections after counting"),
  note: plainText(MAX_STOCK_NOTE),
});
export type AdjustStockInput = z.input<typeof adjustStockSchema>;

// Stock import (spec #76, ADR 0007). Rows are tuples, so that 5 000 of them fit the route's 256 KiB: [code, quantity],
// or [code, quantity, brand] when the CSV has a brand column. A quantity of null is one the browser could not read;
// "pack" is one package of whatever the row matches.
const stockImportQuantity = z.union([z.number(), z.literal("pack"), z.null()]);
const stockImportCode = trimmedText(STOCK_IMPORT_MAX_CODE);
const stockImportBrand = trimmedText(STOCK_IMPORT_MAX_BRAND);
export const stockImportSchema = z.object({
  mode: z.enum(STOCK_IMPORT_MODES),
  /** The brand of every row that has no brand of its own. */
  brand: stockImportBrand.optional(),
  rows: z
    .array(z.union([z.tuple([stockImportCode, stockImportQuantity]), z.tuple([stockImportCode, stockImportQuantity, stockImportBrand])]))
    .max(STOCK_IMPORT_MAX_ROWS),
});
export type StockImportInput = z.infer<typeof stockImportSchema>;
export type StockImportRow = StockImportInput["rows"][number];

/**
 * The Bead page's Swatch made checkbox: the form's `made` is "true" or "false". Nothing else is read as unticked, which
 * would lose the date.
 */
export const swatchMadeSchema = z.object({ made: z.enum(["true", "false"]).transform((v) => v === "true") });

/** The most Items one list shows, and so the most one Bulk action takes. */
export const MAX_LISTED_ITEMS = 200;

// Bulk actions (spec #76): one variant per action, with the fields that action needs.
/** Where the Items go; null is "none" and has to be said, so a lost field is not read as it. */
const bulkTargetSchema = z.string().min(1).max(64).nullable();
export const bulkActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("archive") }),
  z.object({ type: z.literal("unarchive") }),
  z.object({ type: z.literal("moveToLocation"), locationId: bulkTargetSchema }),
  z.object({ type: z.literal("setCategory"), categoryId: bulkTargetSchema }),
  z.object({ type: z.literal("topUpOnePackage") }),
  z.object({ type: z.literal("markSwatchMade") }),
]);
export type BulkAction = z.infer<typeof bulkActionSchema>;
export const bulkSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).max(MAX_LISTED_ITEMS),
  action: bulkActionSchema,
});

export const SORTS = ["name", "updated", "quantity", "code"] as const;
export const itemFilterSchema = z.object({
  q: optText(MAX_QUERY),
  categoryId: optText(MAX_ID),
  locationId: optText(MAX_ID),
  colorFamily: optEnum(COLOR_FAMILIES),
  finish: optEnum(FINISHES),
  shape: optEnum(SHAPES),
  sizeLabel: optText(MAX_SIZE_LABEL),
  lowStock: flag(),
  showArchived: flag(),
  sort: z.preprocess(emptyToNull, z.enum(SORTS).nullable().optional()),
  limit: z.coerce.number().int().min(1).max(MAX_LISTED_ITEMS).default(60),
  offset: z.coerce.number().int().min(0).max(MAX_OFFSET).default(0),
});
export type ItemFilter = z.infer<typeof itemFilterSchema>;

/** A positive number up to `max` (geometry overrides: 0 would break the gram converters). Accepts "2,5". */
const optPositive = (max: number) => z.preprocess(toNumber, z.number().finite().positive().max(max).nullable().optional());

// No imageKey: a bead's photo is set only through beads.replaceImage / removeImage (the image / removeImage intents)
// and inside the service (saveImported, addToStock), never from form or tool input.
// The name, brand and code are copied into every Palette entry of a Design, so control characters and lone surrogates
// (six bytes each in JSON) are dropped from them, not refused (ADR 0009): brand + code are compared as stripped.
export const beadCreateSchema = z.object({
  name: cleanText().min(1).max(200),
  brand: cleanPlainText(MAX_BRAND),
  series: plainText(),
  manufacturerCode: cleanPlainText(MAX_CODE),
  shape: plainEnum(SHAPES),
  sizeLabel: plainText(MAX_SIZE_LABEL),
  finish: plainEnum(FINISHES),
  colorName: plainText(),
  colorFamily: plainEnum(COLOR_FAMILIES),
  material: plainText(),
  colorHex: hexColor(z.string().trim()).nullable().optional(),
  colorSource: plainEnum(COLOR_SOURCES),
  diameterMm: plainPositive(30),
  lengthMm: plainPositive(30),
  holeMm: plainPositive(10),
  beadsPerGram: plainPositive(5000),
  unit: z.enum(BEAD_UNITS).default("g"),
  packageSize: plainPackageSize(),
  price: plainNumber(MAX_PRICE),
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

export const beadFilterSchema = z.object({
  q: optText(MAX_QUERY),
  brand: optText(MAX_BRAND),
  sizeLabel: optText(MAX_SIZE_LABEL),
  finish: optEnum(FINISHES),
  colorFamily: optEnum(COLOR_FAMILIES),
  shape: optEnum(SHAPES),
  inStock: flag(),
  showArchived: flag(),
  /** Swatch made: "yes" for Beads with the mark, "no" for those without it, left out for any. */
  swatchMade: optEnum(["yes", "no"]),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).max(MAX_OFFSET).default(0),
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
  collection: optText(MAX_COLLECTION),
};

/**
 * What only a loom Design has, set in settings and not at create (ADR 0012); the service drops them on another stitch.
 * `warpShown` reads "true" from the dialog's hidden field, and anything else as off. An empty `warpHex` clears the Warp
 * colour back to null (black).
 */
const loomLookFields = {
  loomEnding: z.enum(LOOM_ENDINGS),
  warpShown: flag(),
  warpHex: z.preprocess(emptyToNull, hexColor(z.string().trim()).nullable().optional()),
};

/**
 * The column rule of the stitch geometry (`colsProblems`): stringing one column, peyote and brick two Stitch groups of
 * `drop` beads. Only peyote and brick have a Drop count above 1 (ADR 0010).
 */
function checkStitchCols(stitch: DesignStitch, cols: number, drop: number | undefined, ctx: z.RefinementCtx) {
  if (drop !== undefined && drop > 1 && stitch !== "peyote" && stitch !== "brick") {
    ctx.addIssue({ code: "custom", path: ["drop"], message: "Only peyote and brick have a Drop count above 1" });
  }
  for (const message of colsProblems({ stitch, cols, drop })) ctx.addIssue({ code: "custom", path: ["cols"], message });
}

/** The size cap of a design, in cells. */
function checkCellCap(cols: number, rows: number, ctx: z.RefinementCtx) {
  if (cols * rows > MAX_CELLS) ctx.addIssue({ code: "custom", path: ["rows"], message: `At most ${MAX_CELLS} cells` });
}

/** Settings: name, collection, wrist, ease, clasp, cord, and a loom's Ending, Warps shown and Warp colour. All optional; absent fields are not changed. */
export const designSettingsSchema = z.object({ ...designSettingsFields, ...loomLookFields }).partial();
export type DesignSettingsInput = z.infer<typeof designSettingsSchema>;

// Every symbol is one character.
const symbolSchema = z.string().refine(isSymbol, "Unknown symbol").max(1);

/** The longest label of a custom colour (and of a colour in a design file once it is imported). */
export const MAX_LABEL = 80;
/** The `format` and `version` of a design file this Studio writes (ADR 0011); it also reads versions 1 and 2 (`readDesignFile`). */
export const DESIGN_FILE_FORMAT = "cimelia-design";
export const DESIGN_FILE_VERSION = 3;

// A bead entry carries only its bead: hex, code and label are copied from the bead row by the server.
const saveBeadSchema = z.object({ kind: z.literal("bead"), beadId: z.string().min(1).max(64) });
const saveCustomSchema = z.object({ kind: z.literal("custom"), hex: hexColor(), label: cleanText().min(1).max(MAX_LABEL) });

const savePaletteEntrySchema = z.discriminatedUnion("kind", [
  saveBeadSchema.extend({ symbol: symbolSchema }),
  saveCustomSchema.extend({ symbol: symbolSchema }),
]);
export type SavePaletteEntry = z.infer<typeof savePaletteEntrySchema>;

/** The most Colourways of a design, the Current one included. */
export const MAX_COLORWAYS = 10;

/** The longest name of a Colourway, trimmed. */
export const MAX_COLORWAY_NAME = 40;
/** A Colourway's name, cleaned (`cleanText`); null for the one unnamed Colourway. */
const colorwayNameSchema = cleanText().min(1).max(MAX_COLORWAY_NAME).nullable();

/** Colours in order, with no symbol: a Colourway's beside the Current one, and a Stamp's. */
const unsymbolledColorsSchema = z.array(z.discriminatedUnion("kind", [saveBeadSchema, saveCustomSchema])).max(MAX_COLORS);

/**
 * A Colourway that is not current, as a save sends it. Its entries carry no symbol: the server copies the symbol of the
 * Current colourway's entry at the same place.
 */
const saveColorwaySchema = z.object({
  name: colorwayNameSchema,
  palette: unsymbolledColorsSchema,
});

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

/** The pattern fields a save body and a design file share: size, grid string and mask string. */
const patternFields = {
  cols: z
    .number("Columns must be a number")
    .int("Columns must be a whole number")
    .min(1, `Columns must be 1 to ${MAX_COLS}`)
    .max(MAX_COLS, `Columns must be 1 to ${MAX_COLS}`),
  rows: z
    .number("Rows must be a number")
    .int("Rows must be a whole number")
    .min(1, `Rows must be 1 to ${MAX_ROWS}`)
    .max(MAX_ROWS, `Rows must be 1 to ${MAX_ROWS}`),
  grid: z
    .string("Grid must be text")
    .max(MAX_CELLS, `Grid is longer than ${MAX_CELLS} cells`)
    .regex(/^[.0-9A-Za-z]*$/, "Grid has a character that is not . 0-9 A-Z a-z"),
  /** Locked cells, 6 per character in base64url (plan §3.15.1): at most ceil(30 000 / 6) = 5 000 characters. */
  mask: z
    .string("Mask must be text or null")
    .max(maskLength(MAX_CELLS), "Mask is longer than a mask of the largest design")
    .regex(/^[A-Za-z0-9_-]*$/, "Mask has a character that is not base64url")
    .nullable(),
};

/**
 * What a save body and a design file must both hold: the size is within the cap, the grid is cols × rows long and
 * uses only colours of the palette, and the mask is a well-formed mask of cols × rows cells.
 */
function checkPattern(v: { cols: number; rows: number; grid: string; mask: string | null }, paletteSize: number, ctx: z.RefinementCtx) {
  const cells = v.cols * v.rows;
  checkCellCap(v.cols, v.rows, ctx);
  if (v.grid.length !== cells) {
    ctx.addIssue({ code: "custom", path: ["grid"], message: "Grid length must be cols × rows" });
  } else if (maxGridIndex(v.grid) >= paletteSize) {
    ctx.addIssue({ code: "custom", path: ["grid"], message: "Grid uses a colour that is not in the palette" });
  }
  if (v.mask != null && !isMaskText(v.mask, cells)) {
    ctx.addIssue({ code: "custom", path: ["mask"], message: "Mask must be a 6-cells-per-character mask of cols × rows" });
  }
}

/** The palette symbols of a design are all different: the Symbol chart needs one symbol per colour. */
function checkSymbols(palette: readonly { symbol: string }[], ctx: z.RefinementCtx) {
  const symbols = new Set<string>();
  palette.forEach((entry, i) => {
    if (symbols.has(entry.symbol)) {
      ctx.addIssue({ code: "custom", path: ["palette", i, "symbol"], message: "This symbol is already used" });
    }
    symbols.add(entry.symbol);
  });
}

/**
 * The pattern a save writes, and a create may start with: the size, grid and mask rules, and a palette that uses each
 * symbol once. One Bead may sit in several entries (spec #105).
 */
function checkDesignPattern(
  v: { cols: number; rows: number; grid: string; mask: string | null; palette: readonly SavePaletteEntry[] },
  ctx: z.RefinementCtx,
) {
  checkPattern(v, v.palette.length, ctx);
  checkSymbols(v.palette, ctx);
}

/**
 * The Colourways of a save (spec #105): every Palette has the current one's length, and every name is used once, case
 * ignored. At most one Colourway is unnamed.
 */
function checkColorways(
  v: {
    palette: readonly unknown[];
    colorwayName?: string | null;
    colorways?: readonly { name: string | null; palette: readonly unknown[] }[] | null;
  },
  ctx: z.RefinementCtx,
) {
  // Half of a switch would leave a name over the wrong Palette.
  if ((v.colorwayName === undefined) !== (v.colorways === undefined)) {
    ctx.addIssue({ code: "custom", path: ["colorways"], message: "Send colorwayName and colorways together" });
  }
  const names = new Set([v.colorwayName ? colorwayNameKey(v.colorwayName) : null]);
  v.colorways?.forEach((colorway, i) => {
    if (colorway.palette.length !== v.palette.length) {
      ctx.addIssue({ code: "custom", path: ["colorways", i, "palette"], message: "A colourway has as many colours as the current one" });
    }
    const key = colorway.name === null ? null : colorwayNameKey(colorway.name);
    if (names.has(key)) {
      ctx.addIssue({ code: "custom", path: ["colorways", i, "name"], message: "This colourway name is already used" });
    }
    names.add(key);
  });
}

/** The Fringe length of a save body and of a design file: whole rows, 0 for none (the stitch and body rows are checked apart). */
const fringeRowsField = z
  .number("Fringe rows must be a number")
  .int("Fringe rows must be a whole number")
  .min(0, "Fringe rows must be 0 or more")
  .max(MAX_ROWS, `Fringe rows must be at most ${MAX_ROWS}`);

/** JSON body of POST /designs/:id/save. */
export const designSaveSchema = z
  .object({
    /** The revision the browser started from; only compared. */
    revision: z.string().min(1).max(64),
    ...patternFields,
    /**
     * The Fringe length of a brick design (ADR 0010), sent beside cols and rows; a change of it resets Progress. Left out
     * it stays as stored. Whether the stored stitch may have one, and whether a body row is left, the service checks.
     */
    fringeRows: fringeRowsField.optional(),
    /** The Palette of the Current colourway. */
    palette: z.array(savePaletteEntrySchema).max(MAX_COLORS),
    /**
     * The name of the Current colourway. Sent with `colorways` or not at all: a body with neither leaves the stored ones,
     * and is refused for a design that has more than one Colourway.
     */
    colorwayName: colorwayNameSchema.optional(),
    /** The other Colourways, null when there are none. */
    colorways: z
      .array(saveColorwaySchema)
      .max(MAX_COLORWAYS - 1)
      .nullable()
      .optional(),
  })
  .superRefine((v, ctx) => {
    checkDesignPattern(v, ctx);
    checkColorways(v, ctx);
  });
export type DesignSaveInput = z.infer<typeof designSaveSchema>;

/** Text that is not JSON stays text, which an object schema then refuses. */
const fromJson = (v: unknown) => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return v;
  }
};

/**
 * The `pattern` field of the /designs/new form: a Photo to pattern result as JSON `{ grid, palette }`, or no field at
 * all for an empty grid. Half a pattern is refused.
 */
export const designPatternFieldSchema = z.preprocess(
  fromJson,
  z.object({ grid: patternFields.grid, palette: z.array(savePaletteEntrySchema).max(MAX_COLORS) }).optional(),
);

/**
 * The `offerPhoto` field of the /designs/new form: the number the browser gave the photo it holds, so that the editor
 * offers that photo as the Reference image (spec #60, decision 9). Anything else offers nothing and refuses nothing.
 */
export const designPhotoOfferSchema = z.coerce.number().int().positive().optional().catch(undefined);

/**
 * A new Design. `grid` and `palette` start it with a pattern (spec #60: Photo to pattern from /designs/new), checked as
 * a save checks them; without them the grid and the palette are empty.
 */
export const designCreateSchema = z
  .object({
    ...designSettingsFields,
    stitch: z.enum(DESIGN_STITCHES),
    bead: z.enum(DESIGN_BEAD_KEYS),
    cols: intIn(1, MAX_COLS),
    rows: intIn(1, MAX_ROWS),
    /** The Drop count (ADR 0010), 1 to 3, 1 when absent. Set here and never again: no other schema has it. */
    drop: intIn(1, MAX_DROP).optional(),
    grid: patternFields.grid.optional(),
    palette: z.array(savePaletteEntrySchema).max(MAX_COLORS).optional(),
  })
  .superRefine((v, ctx) => {
    checkStitchCols(v.stitch, v.cols, v.drop, ctx);
    const grid = v.grid ?? emptyGridText(v.cols, v.rows);
    checkDesignPattern({ ...v, grid, mask: null, palette: v.palette ?? [] }, ctx);
  });
export type DesignCreateInput = z.infer<typeof designCreateSchema>;

const fileHex = hexColor(z.string(), "Colour must be a hex colour like #1a2b3c");
/** A label longer than a custom colour's own limit (`MAX_LABEL`) is accepted and shortened by the import; this is only a sanity cap. */
const FILE_LABEL_CAP = 200;
const fileLabel = () => cleanText().max(FILE_LABEL_CAP).min(1, "Colour label is empty");
/** A colour of a design file. Brand and code, when the colour was a Bead, are how an import finds the user's own Bead (ADR 0011). */
const filePaletteEntrySchema = z.discriminatedUnion(
  "kind",
  [
    z.object({
      kind: z.literal("bead"),
      symbol: symbolSchema,
      hex: fileHex,
      label: fileLabel(),
      // The limits of a Bead's own brand and manufacturer code, stripped like a Bead's, so that a file written from a Bead
      // that still has control characters finds the stripped one (ADR 0009). An empty text is left out, like no brand.
      brand: cleanText()
        .max(200)
        .transform((v) => v || undefined)
        .optional(),
      code: cleanText()
        .max(64)
        .transform((v) => v || undefined)
        .optional(),
    }),
    z.object({ kind: z.literal("custom"), symbol: symbolSchema, hex: fileHex, label: fileLabel() }),
  ],
  { error: 'Colour kind must be "bead" or "custom"' },
);
export type DesignFilePaletteEntry = z.infer<typeof filePaletteEntrySchema>;

/** A settings number of a design file: a plain JSON number in range, or null for no value. */
const fileNumber = (what: string, max: number, { positive = false } = {}) => {
  const n = z.number(`${what} must be a number`).finite(`${what} must be a number`);
  return (positive ? n.positive(`${what} must be above 0`) : n.nonnegative(`${what} must not be negative`))
    .max(max, `${what} must be at most ${max}`)
    .nullable();
};

function checkFringe(stitch: DesignStitch, rows: number, fringeRows: number, ctx: z.RefinementCtx) {
  const message = fringeProblem(stitch, rows, fringeRows);
  if (message) ctx.addIssue({ code: "custom", path: ["fringeRows"], message });
}

/**
 * A design file, version 3 (ADR 0011; `readDesignFile` brings a version 1 or 2 file forward first). The keys are in the
 * order a file is written in. The pattern rules are the save body's (`checkPattern`), the size rules are the create
 * form's (`checkStitchCols`, with the file's Drop count), and the symbols are all different. Nothing here names a row
 * of the database: no ids, no revision, no preview, no Progress, no Deduction. Keys that are not listed are dropped, so
 * a file cannot carry a field of ours. `wrist` and `ease` are in cm, `clasp` in mm.
 */
export const designFileSchema = z
  .object({
    format: z.literal(DESIGN_FILE_FORMAT),
    version: z.literal(DESIGN_FILE_VERSION),
    name: z.string().trim().min(1, "Name is empty").max(120, "Name is longer than 120 characters"),
    stitch: z.enum(DESIGN_STITCHES, { error: `Unknown stitch (one of ${DESIGN_STITCHES.join(", ")})` }),
    bead: z.enum(DESIGN_BEAD_KEYS, { error: `Unknown bead key (one of ${DESIGN_BEAD_KEYS.join(", ")})` }),
    cols: patternFields.cols,
    rows: patternFields.rows,
    drop: z
      .number("Drop count must be a number")
      .int("Drop count must be a whole number")
      .min(1, `Drop count must be 1 to ${MAX_DROP}`)
      .max(MAX_DROP, `Drop count must be 1 to ${MAX_DROP}`),
    fringeRows: fringeRowsField,
    grid: patternFields.grid,
    mask: patternFields.mask,
    palette: z.array(filePaletteEntrySchema).max(MAX_COLORS, `At most ${MAX_COLORS} colours`),
    wrist: fileNumber("Wrist", 40, { positive: true }),
    ease: fileNumber("Ease", 10),
    clasp: fileNumber("Clasp", 100),
    cord: z.enum(CORDS, { error: `Cord must be one of ${CORDS.join(", ")}` }).nullable(),
    // The loom look (ADR 0012). Every Design has the three; a Design that is not a loom is written with the defaults.
    ending: z.enum(LOOM_ENDINGS, { error: `Ending must be ${LOOM_ENDINGS.join(" or ")}` }),
    warpShown: z.boolean("Warps shown must be true or false"),
    warpHex: hexColor(
      z.string("Warp colour must be a hex colour like #1a2b3c").trim(),
      "Warp colour must be a hex colour like #1a2b3c",
    ).nullable(),
    collection: trimmedText(MAX_COLLECTION)
      .transform((v) => v || null)
      .nullable(),
  })
  .superRefine((v, ctx) => {
    checkStitchCols(v.stitch, v.cols, v.drop, ctx);
    checkFringe(v.stitch, v.rows, v.fringeRows, ctx);
    checkPattern(v, v.palette.length, ctx);
    checkSymbols(v.palette, ctx);
  });
export type DesignFile = z.infer<typeof designFileSchema>;

/**
 * JSON body of POST /designs/:id/tracker: Bead Mode Progress (ADR 0003), the fields a user sets and nothing else. Only
 * the shape is checked here; the reducer's `normalise` checks the corner, the Start method and the Done lines against the stored stitch
 * and size and clamps the Line and the Bead step to a bead that exists. A field left out takes the reducer's default.
 */
export const designTrackerSchema = z.object({
  corner: z.string().max(20).optional(),
  /** The Start method (ADR 0010); `normalise` checks it against the stored stitch. Left out is the stitch's default. */
  method: z.string().max(20).optional(),
  // No Line and no Bead step is past the cells of the largest design.
  line: z.number().finite().max(MAX_CELLS).optional(),
  bead: z.number().finite().max(MAX_CELLS).optional(),
  /** Done lines, the mask encoding. The cap is the grid's own (a mask of the largest design); `normalise` holds the 4 000-Line rule (`MAX_DONE_LINES`). */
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

/**
 * Where the browser first fits a Reference image (spec #60, decision U1; units in ~/lib/beading/reference-image), sent
 * with the upload. Any finite position and positive scale: the service clamps them to `REFERENCE_LIMITS`
 * (~/lib/beading/reference-image), the one place the ranges are written. No key, opacity or lock: those are the server's.
 */
export const referencePlacementSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.number().positive(),
});

/**
 * What the user sets on a Reference image in the editor (ticket #65). Any finite number: the service clamps it to its
 * range. All five, as the editor holds them. No key: that is the server's.
 */
export const referenceSettingsSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.number(),
  opacity: z.number(),
  locked: z.boolean(),
});

export const designFilterSchema = z.object({
  q: optText(MAX_QUERY),
  /** 2b: the collection filter. */
  collection: optText(MAX_COLLECTION),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).max(MAX_OFFSET).default(0),
});
export type DesignFilter = z.infer<typeof designFilterSchema>;

// Shopping list (spec #26, ticket #36, ADR 0002). Only what the user sets on a row: the bead, the unit and the source
// design are the server's, so a caller cannot name them.
/** The most one shopping list row may ask for; a bead count or a weight far beyond any real order is a typo. */
export const MAX_SHOPPING_QUANTITY = MAX_STOCK_AMOUNT;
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

// ---------------------------------------------------------------------------------------------
// Stamps (issue #253, spec #247).

/** The longest name of a Stamp, after control characters are dropped. */
export const MAX_STAMP_NAME = 60;
/** Cleaned like a Bead's name (`cleanText`); two Stamps may have the same one. */
const stampNameSchema = cleanText().min(1).max(MAX_STAMP_NAME);

/** What a Stamp is usable on: a Design with the same Stitch and Drop count. */
const stampMatchFields = { stitch: z.enum(DESIGN_STITCHES), drop: z.number().int().min(1).max(MAX_DROP) };

/**
 * What `stamps.create` takes: the cut of a Design's grid, with `col` and `row` of its top left cell there, the Design's
 * own `designRows` and `fringeRows` (which tell body rows from Fringe rows), and only the colours its cells use. A bead
 * colour carries only its bead: the server copies the rest from the bead row.
 */
export const stampCreateSchema = z
  .object({
    name: stampNameSchema,
    ...stampMatchFields,
    col: z.number().int().min(0).max(MAX_COLS),
    row: z.number().int().min(0).max(MAX_ROWS),
    cols: z.number().int().min(1).max(MAX_COLS),
    rows: z.number().int().min(1).max(MAX_ROWS),
    // Both required: a caller that left them out would save a Fringe cut as a body one.
    designRows: z.number().int().min(1).max(MAX_ROWS),
    fringeRows: fringeRowsField,
    cells: patternFields.grid,
    colors: unsymbolledColorsSchema,
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.drop > 1 && !hasDropCount(v.stitch)) issue("drop", "Only peyote and brick have a Drop count above 1");
    // The cut lies within a Design there can be, which also bounds the padded Stamp.
    const cols = v.col + v.cols;
    if (v.stitch === "stringing" && cols > 1) issue("cols", "A stringing design has one column");
    if (cols > MAX_COLS) issue("cols", `Columns must end by ${MAX_COLS}`);
    checkCellCap(cols, v.designRows, ctx);
    const fringe = fringeProblem(v.stitch, v.designRows, v.fringeRows);
    if (fringe) issue("fringeRows", fringe);
    if (v.row + v.rows > v.designRows) issue("rows", "The cut ends below its Design");
    else if (!fringe && cutRegion(v) === "both") issue("rows", "Body rows and Fringe rows can't be in one Stamp");
    if (v.cells.length !== v.cols * v.rows) return issue("cells", "Cells length must be cols × rows");
    // Every colour is used, so placing a Stamp never adds a Palette entry that no bead has.
    const used = new Set(v.cells);
    used.delete(".");
    if (!used.size) issue("cells", "A Stamp needs at least one bead");
    if (maxGridIndex(v.cells) >= v.colors.length) issue("cells", "Cells use a colour that is not there");
    else if (used.size !== v.colors.length) issue("colors", "Every colour must be used by a cell");
  });
export type StampCreateInput = z.input<typeof stampCreateSchema>;

export const stampRenameSchema = z.object({ name: stampNameSchema });
export type StampRenameInput = z.input<typeof stampRenameSchema>;

export const stampMatchSchema = z.object(stampMatchFields);
export type StampMatchInput = z.input<typeof stampMatchSchema>;
