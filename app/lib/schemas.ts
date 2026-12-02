import { z } from "zod";
import {
  COLOR_FAMILIES,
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
const optNumber = () =>
  z.preprocess(
    (v) => {
      const e = emptyToNull(v);
      return typeof e === "string" ? Number(e.replace(",", ".")) : e;
    },
    z.number().finite().nonnegative().nullable().optional(),
  );
const optEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(emptyToNull, z.enum(values).nullable().optional());

export const itemInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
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
  sourceUrl: z.preprocess(emptyToNull, z.url().max(2000).nullable().optional()),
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

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  parentId: optText(64),
});
export const locationInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: optText(300),
});
