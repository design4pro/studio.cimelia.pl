import { z } from "zod";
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

// Form fields arrive as strings; empty strings mean "not set".
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = (max = 200) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
// "2,5" and "2.5" both parse as 2.5 (Polish decimal comma).
const toNumber = (v: unknown) => {
  const e = emptyToNull(v);
  return typeof e === "string" ? Number(e.replace(",", ".")) : e;
};
const optNumber = () => z.preprocess(toNumber, z.number().finite().nonnegative().nullable().optional());
// Only http(s) links: a stored "javascript:" or "data:" URL would end up in an <a href>.
const optHttpUrl = () =>
  z.preprocess(
    emptyToNull,
    z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullable()
      .optional(),
  );
const optEnum = <T extends readonly [string, ...string[]]>(values: T) => z.preprocess(emptyToNull, z.enum(values).nullable().optional());

export const itemInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  beadId: optText(64),
  categoryId: optText(64),
  locationId: optText(64),
  brand: optText(),
  series: optText(),
  manufacturerCode: optText(64),
  sku: optText(64),
  sizeLabel: optText(32),
  sizeMm: optNumber(),
  holeMm: optNumber(),
  shape: optEnum(SHAPES),
  material: optText(),
  colorName: optText(),
  colorFamily: optEnum(COLOR_FAMILIES),
  finish: optEnum(FINISHES),
  unit: z.enum(UNITS).default("g"),
  packageSize: optNumber(),
  quantity: optNumber(),
  minQuantity: optNumber(),
  price: optNumber(),
  currency: optEnum(CURRENCIES),
  supplier: optText(),
  sourceUrl: optHttpUrl(),
  imageKey: optText(300),
  notes: optText(5000),
  tags: z
    .preprocess(
      (v) =>
        typeof v === "string"
          ? v
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
          : v,
      z.array(z.string().trim().min(1).max(40)).max(30),
    )
    .optional(),
});
export type ItemInput = z.infer<typeof itemInputSchema>;

export const itemUpdateSchema = itemInputSchema.partial();
export type ItemUpdate = z.infer<typeof itemUpdateSchema>;

export const adjustStockSchema = z.object({
  delta: z.coerce
    .number()
    .finite()
    .refine((n) => n !== 0, "Delta must not be zero"),
  reason: z.enum(MOVEMENT_REASONS),
  note: optText(500),
});
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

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

// No imageKey: a bead's photo is set only through beads.setImage (the image / removeImage intents)
// and inside the service (saveImported, addToStock), never from form or tool input.
export const beadInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  brand: optText(),
  series: optText(),
  manufacturerCode: optText(64),
  shape: optEnum(SHAPES),
  sizeLabel: optText(32),
  finish: optEnum(FINISHES),
  colorName: optText(),
  colorFamily: optEnum(COLOR_FAMILIES),
  material: optText(),
  colorHex: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .transform((v) => v.toLowerCase())
      .nullable()
      .optional(),
  ),
  colorSource: optEnum(COLOR_SOURCES),
  diameterMm: optPositive(30),
  lengthMm: optPositive(30),
  holeMm: optPositive(10),
  beadsPerGram: optPositive(5000),
  unit: z.enum(BEAD_UNITS).default("g"),
  packageSize: optNumber(),
  price: optNumber(),
  currency: optEnum(CURRENCIES),
  supplier: optText(),
  sourceUrl: optHttpUrl(),
  notes: optText(5000),
});
export type BeadInput = z.infer<typeof beadInputSchema>;

export const beadUpdateSchema = beadInputSchema.partial();
export type BeadUpdate = z.infer<typeof beadUpdateSchema>;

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
  parentId: optText(64),
});
export const locationInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: optText(300),
});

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

export const designFilterSchema = z.object({
  q: optText(100),
  /** 2b: the collection filter. */
  collection: optText(80),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  offset: z.coerce.number().int().min(0).default(0),
});
export type DesignFilter = z.infer<typeof designFilterSchema>;

// ---------------------------------------------------------------------------------------------
// Settings → Connected apps (plan oauth-revoke-tokens §3.4). Only fields the signed-in user sets: the
// user id comes from the session and the client id from the consent row, never from the form.
export const connectedAppRevokeSchema = z.object({
  intent: z.literal("revoke"),
  id: z.string().min(1).max(200),
});
