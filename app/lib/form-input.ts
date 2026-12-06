import { z } from "zod";

/** Strips optional, nullable and default wrappers; reports what it found. */
function unwrap(field: z.ZodType) {
  let inner = field;
  let nullable = false;
  let hasDefault = false;
  for (;;) {
    if (inner instanceof z.ZodOptional) inner = inner.unwrap() as z.ZodType;
    else if (inner instanceof z.ZodNullable) {
      nullable = true;
      inner = inner.unwrap() as z.ZodType;
    } else if (inner instanceof z.ZodDefault) {
      hasDefault = true;
      inner = inner.unwrap() as z.ZodType;
    } else return { inner, nullable, hasDefault };
  }
}

/** "2,5" and "2.5" both read as 2.5 (Polish decimal comma). Text that is no number stays text, for the module to refuse. */
function toNumber(text: string): number | string {
  const n = Number(text.replace(",", "."));
  return Number.isNaN(n) ? text : n;
}

/**
 * Turns form strings into values for a core schema (`app/lib/schemas.ts`), so UI routes can hand them to an
 * inventory module, which parses them. Driven by the schema's shape: an empty number is null (or absent when
 * the field is not nullable), "2,5" is 2.5, a list is split on commas, an empty nullable field is null and an
 * empty field with a default is absent (the default applies). Keys that are not in the schema are dropped.
 * It never validates.
 */
export function formInput<S extends z.ZodObject>(schema: S, values: Record<string, string | undefined>): z.input<S> {
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const raw = values[key];
    if (raw === undefined) continue;
    const { inner, nullable, hasDefault } = unwrap(field as z.ZodType);
    const blank = raw.trim() === "";
    if (inner instanceof z.ZodArray) {
      out[key] = raw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    } else if (blank && hasDefault) {
    } else if (blank && nullable) {
      out[key] = null;
    } else if (inner instanceof z.ZodNumber) {
      if (!blank) out[key] = toNumber(raw);
    } else {
      out[key] = raw;
    }
  }
  return out as z.input<S>;
}
