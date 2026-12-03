import { z } from "zod";
import {
  BEAD_UNITS,
  COLOR_FAMILIES,
  COLOR_SOURCES,
  CURRENCIES,
  FINISHES,
  MOVEMENT_REASONS,
  SHAPES,
  UNITS,
} from "./domain";

// Form fields arrive as strings; empty strings mean "not set".
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optText = (max = 200) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());
// "2,5" and "2.5" both parse as 2.5 (Polish decimal comma).
const toNumber = (v: unknown) => {
  const e = emptyToNull(v);
  return typeof e === "string" ? Number(e.replace(",", ".")) : e;
};
const optNumber = () => z.preprocess(toNumber, z.number().finite().nonnegative().nullable().optional());
// Only http(s) links: a stored "javascript:" or "data:" URL would end up in an <a href>.
const optHttpUrl = () => z.preprocess(emptyToNull, z.url({ protocol: /^https?$/ }).max(2000).nullable().optional());
const optEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(emptyToNull, z.enum(values).nullable().optional());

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
          ? v.split(",").map((t) => t.trim()).filter(Boolean)
          : v,
      z.array(z.string().trim().min(1).max(40)).max(30),
    )
    .optional(),
});
export type ItemInput = z.infer<typeof itemInputSchema>;

export const itemUpdateSchema = itemInputSchema.partial();
export type ItemUpdate = z.infer<typeof itemUpdateSchema>;

export const adjustStockSchema = z.object({
  delta: z.coerce.number().finite().refine((n) => n !== 0, "Delta must not be zero"),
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
const optPositive = (max: number) =>
  z.preprocess(toNumber, z.number().finite().positive().max(max).nullable().optional());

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
