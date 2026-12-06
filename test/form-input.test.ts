import { describe, expect, it } from "vitest";
// app/lib/form-input.ts is planned (plan §4) and does not exist yet: this whole file fails at import until it does.
import { formInput } from "~/lib/form-input";
import {
  adjustStockSchema,
  beadCreateSchema,
  beadUpdateSchema,
  categoryInputSchema,
  itemCreateSchema,
  itemUpdateSchema,
  locationInputSchema,
} from "~/lib/schemas";

// The form adapter alone: form strings in, values for a core schema out. It never validates.

const form = (schema: Parameters<typeof formInput>[0], values: Record<string, string | undefined>) =>
  formInput(schema, values) as Record<string, unknown>;

describe("formInput numbers", () => {
  it('reads a Polish decimal comma ("2,5" -> 2.5) and a dot', () => {
    const out = form(itemCreateSchema, { name: "x", sizeMm: "2,5", price: "4.30", quantity: "10" });
    expect(out).toMatchObject({ sizeMm: 2.5, price: 4.3, quantity: 10 });
  });

  it("an empty number field is null when the field is nullable", () => {
    const out = form(itemCreateSchema, { name: "x", sizeMm: "", holeMm: "", price: "" });
    expect(out).toMatchObject({ sizeMm: null, holeMm: null, price: null });
  });

  it("an empty number field is undefined when it is not nullable (adjust-stock delta)", () => {
    const out = form(adjustStockSchema, { delta: "", reason: "used" });
    expect(out.delta).toBeUndefined();
  });

  it("reads a negative delta with a comma", () => {
    expect(form(adjustStockSchema, { delta: "-2,5", reason: "used" }).delta).toBe(-2.5);
  });

  it("reads bead geometry numbers with a comma, empty as null", () => {
    expect(form(beadCreateSchema, { name: "x", diameterMm: "2,5", holeMm: "" })).toMatchObject({ diameterMm: 2.5, holeMm: null });
  });

  it("does not validate: a range error or text in a number field does not throw", () => {
    expect(() => form(itemCreateSchema, { name: "x", quantity: "-5", sizeMm: "abc" })).not.toThrow();
    expect(form(itemCreateSchema, { name: "x", quantity: "-5" }).quantity).toBe(-5);
  });
});

describe("formInput tags", () => {
  it("splits on commas, trims and drops empties", () => {
    expect(form(itemCreateSchema, { name: "x", tags: "a, b,,  c ," }).tags).toEqual(["a", "b", "c"]);
  });

  it("an empty tags string is an empty list", () => {
    expect(form(itemCreateSchema, { name: "x", tags: "" }).tags).toEqual([]);
  });

  it("a missing tags key stays absent", () => {
    expect(form(itemCreateSchema, { name: "x" }).tags).toBeUndefined();
  });
});

describe("formInput text, enums and defaults", () => {
  it("an empty nullable text or enum field is null", () => {
    const out = form(itemCreateSchema, {
      name: "x",
      brand: "",
      categoryId: "",
      shape: "",
      colorFamily: "",
      currency: "",
      sourceUrl: "",
      notes: "",
    });
    expect(out).toMatchObject({
      brand: null,
      categoryId: null,
      shape: null,
      colorFamily: null,
      currency: null,
      sourceUrl: null,
      notes: null,
    });
  });

  it("a filled text, enum or url field is passed on as typed", () => {
    const out = form(itemCreateSchema, { name: "Toho", brand: "TOHO", shape: "round", sourceUrl: "https://shop.example/a" });
    expect(out).toMatchObject({ name: "Toho", brand: "TOHO", shape: "round", sourceUrl: "https://shop.example/a" });
  });

  it("an empty field with a default (unit) is undefined, so the default applies", () => {
    expect(form(itemCreateSchema, { name: "x", unit: "" }).unit).toBeUndefined();
    expect(form(beadCreateSchema, { name: "x", unit: "" }).unit).toBeUndefined();
  });

  it("a required text field keeps its empty string, for the module to refuse", () => {
    expect(form(itemCreateSchema, { name: "" }).name).toBe("");
    expect(form(categoryInputSchema, { name: "" }).name).toBe("");
    expect(form(locationInputSchema, { name: "", description: "" })).toMatchObject({ name: "", description: null });
  });

  it("an empty bead colorHex is null", () => {
    expect(form(beadCreateSchema, { name: "x", colorHex: "" }).colorHex).toBeNull();
  });
});

describe("formInput keys", () => {
  it("drops keys that are not in the schema (intent, CSRF, ids)", () => {
    const out = form(itemCreateSchema, { name: "x", intent: "create", _csrf: "t", userId: "someone-else", id: "abc" });
    expect(Object.keys(out)).toEqual(["name"]);
  });

  it("drops unknown keys of the category and location schemas", () => {
    expect(Object.keys(form(categoryInputSchema, { name: "x", intent: "create" }))).toEqual(["name"]);
    expect(Object.keys(form(locationInputSchema, { name: "x", extra: "y" }))).toEqual(["name"]);
  });

  it("leaves absent and undefined keys absent or undefined", () => {
    const out = form(itemCreateSchema, { name: "x", brand: undefined });
    expect(out.brand).toBeUndefined();
    expect(out.price).toBeUndefined();
  });
});

describe("formInput on every core schema (R5: reads zod's class shape)", () => {
  const schemas = {
    itemCreateSchema,
    itemUpdateSchema,
    adjustStockSchema,
    categoryInputSchema,
    locationInputSchema,
    beadCreateSchema,
    beadUpdateSchema,
  };

  it.each(Object.entries(schemas))("%s: every key of the shape accepts an empty string without throwing", (_name, schema) => {
    for (const key of Object.keys(schema.shape)) {
      expect(() => formInput(schema, { [key]: "" }), key).not.toThrow();
    }
  });

  it.each(Object.entries(schemas))("%s: an empty form returns only keys of the shape", (_name, schema) => {
    const allowed = new Set(Object.keys(schema.shape));
    for (const key of Object.keys(form(schema, {}))) expect(allowed.has(key), key).toBe(true);
  });

  it.each(Object.entries(schemas))("%s: output of an empty form never contains a default value", (_name, schema) => {
    // The adapter does not fill defaults; the module's parse does.
    expect(form(schema, {}).unit).toBeUndefined();
  });

  it("the update schemas carry no defaults, so an empty update form stays empty", () => {
    expect(Object.keys(form(itemUpdateSchema, {}))).toEqual([]);
    expect(Object.keys(form(beadUpdateSchema, {}))).toEqual([]);
  });
});
