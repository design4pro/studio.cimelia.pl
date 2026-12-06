import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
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
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";

// Plan §7: the same module called with form strings (through formInput) and with MCP-shaped values
// stores the same row, and a bad form reports every failing field.

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
const raw = (v: unknown) => v as never;
async function fieldsOf(p: Promise<unknown>): Promise<Record<string, string[]>> {
  const e = await p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe("invalid");
  return (e as InventoryError & { fields: Record<string, string[]> }).fields;
}
const stripIds = <T extends Record<string, unknown>>(row: T) => {
  const { id: _id, createdAt: _c, updatedAt: _u, userId: _uid, ...rest } = row;
  return rest;
};

type U = Awaited<ReturnType<typeof makeUser>>;

describe("items: form-shaped and MCP-shaped input store the same row", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("create", async () => {
    const fromForm = await alice.inv.items.create(
      formInput(itemCreateSchema, {
        name: " Toho Round 8/0 ",
        brand: "TOHO",
        manufacturerCode: "TR-08-8",
        sizeMm: "2,5",
        packageSize: "10",
        quantity: "10,5",
        minQuantity: "",
        price: "4,30",
        currency: "PLN",
        unit: "",
        shape: "",
        notes: "",
        tags: "a, b,,c",
        intent: "create",
      }),
    );
    const fromMcp = await alice.inv.items.create(
      raw({
        name: " Toho Round 8/0 ",
        brand: "TOHO",
        manufacturerCode: "TR-08-8-mcp",
        sizeMm: 2.5,
        packageSize: 10,
        quantity: 10.5,
        minQuantity: null,
        price: 4.3,
        currency: "PLN",
        shape: null,
        notes: null,
        tags: ["a", "b", "c"],
      }),
    );
    expect(stripIds({ ...fromForm, manufacturerCode: null })).toEqual(stripIds({ ...fromMcp, manufacturerCode: null }));
    expect(fromForm).toMatchObject({
      name: "Toho Round 8/0",
      unit: "g",
      sizeMm: 2.5,
      quantity: 10.5,
      price: 4.3,
      tags: ["a", "b", "c"],
      minQuantity: null,
    });
  });

  it("update from a form with only some fields keeps the unit", async () => {
    const row = await alice.inv.items.create(raw({ name: "Charms", unit: "pcs", quantity: 3 }));
    const after = await alice.inv.items.update(
      row.id,
      formInput(itemUpdateSchema, { notes: "from the form", price: "1,5", intent: "update" }),
    );
    expect(after).toMatchObject({ unit: "pcs", notes: "from the form", price: 1.5, name: "Charms" });
  });

  it("adjustStock: the amount with a comma and a reason", async () => {
    const row = await alice.inv.items.create(raw({ name: "Thread", unit: "m", quantity: 10 }));
    const { item } = await alice.inv.items.adjustStock(row.id, formInput(adjustStockSchema, { delta: "-2,5", reason: "used", note: "" }));
    expect(item.quantity).toBe(7.5);
    expect((await alice.inv.items.movements(row.id))[0]).toMatchObject({ delta: -2.5, reason: "used", note: null });
  });

  it("a bad item form lists every failing field", async () => {
    const fields = await fieldsOf(
      alice.inv.items.create(
        formInput(itemCreateSchema, { name: "", sizeMm: "-1", unit: "kg", sourceUrl: "javascript:alert(1)", quantity: "-3" }),
      ),
    );
    expect(Object.keys(fields).sort()).toEqual(["name", "quantity", "sizeMm", "sourceUrl", "unit"]);
  });

  it("a bad adjust-stock form lists delta and reason", async () => {
    const row = await alice.inv.items.create(raw({ name: "Thread", quantity: 4 }));
    const fields = await fieldsOf(alice.inv.items.adjustStock(row.id, formInput(adjustStockSchema, { delta: "", reason: "" })));
    expect(Object.keys(fields).sort()).toEqual(["delta", "reason"]);
    expect((await alice.inv.items.get(row.id))?.quantity).toBe(4);
  });

  it("a zero amount is refused", async () => {
    const row = await alice.inv.items.create(raw({ name: "Thread", quantity: 4 }));
    expect(
      Object.keys(await fieldsOf(alice.inv.items.adjustStock(row.id, formInput(adjustStockSchema, { delta: "0", reason: "used" })))),
    ).toEqual(["delta"]);
  });
});

describe("categories and locations from forms", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("category: an empty parent becomes null; a blank name is refused", async () => {
    const row = await alice.inv.categories.create(formInput(categoryInputSchema, { name: " Findings ", parentId: "", intent: "create" }));
    expect(row).toMatchObject({ name: "Findings", parentId: null });
    expect(Object.keys(await fieldsOf(alice.inv.categories.create(formInput(categoryInputSchema, { name: "  ", parentId: "" }))))).toEqual([
      "name",
    ]);
  });

  it("location: an empty description becomes null; a long one is refused with the blank name", async () => {
    const row = await alice.inv.locations.create(formInput(locationInputSchema, { name: "Box", description: "" }));
    expect(row).toMatchObject({ name: "Box", description: null });
    const fields = await fieldsOf(alice.inv.locations.create(formInput(locationInputSchema, { name: "", description: "d".repeat(301) })));
    expect(Object.keys(fields).sort()).toEqual(["description", "name"]);
  });
});

describe("beads from forms", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("create reads a Polish decimal comma, empty strings as null, and defaults the unit to g", async () => {
    const row = await alice.inv.beads.create(
      formInput(beadCreateSchema, { name: "x", diameterMm: "2,5", price: "4,30", holeMm: "", colorHex: "", unit: "", notes: "" }),
    );
    expect(row).toMatchObject({ diameterMm: 2.5, price: 4.3, holeMm: null, colorHex: null, unit: "g", notes: null });
  });

  it("the colour intent: colorHex and colorSource only; the unit stays", async () => {
    const row = await alice.inv.beads.create(raw({ name: "Charm bead", unit: "pcs" }));
    const after = await alice.inv.beads.update(
      row.id,
      formInput(beadUpdateSchema, { colorHex: "#1A2B3C", colorSource: "manual", intent: "color" }),
    );
    expect(after).toMatchObject({ unit: "pcs", colorHex: "#1a2b3c", colorSource: "manual" });
  });

  it("the geometry intent: an empty override clears it, a comma value is read", async () => {
    const row = await alice.inv.beads.create(raw({ name: "x", diameterMm: 3, holeMm: 1 }));
    const after = await alice.inv.beads.update(row.id, formInput(beadUpdateSchema, { diameterMm: "2,5", holeMm: "", intent: "geometry" }));
    expect(after).toMatchObject({ diameterMm: 2.5, holeMm: null, name: "x" });
  });

  it("a bad geometry form lists every failing field", async () => {
    const row = await alice.inv.beads.create(raw({ name: "x" }));
    const fields = await fieldsOf(
      alice.inv.beads.update(row.id, formInput(beadUpdateSchema, { diameterMm: "0", holeMm: "11", beadsPerGram: "5001" })),
    );
    expect(Object.keys(fields).sort()).toEqual(["beadsPerGram", "diameterMm", "holeMm"]);
  });
});
