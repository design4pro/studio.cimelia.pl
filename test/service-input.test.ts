import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "~/server/db/client";
import { bead, user } from "~/server/db/schema";
import type { ImportedProduct } from "~/server/import";
import { inventory, InventoryError } from "~/server/inventory";
import { saveImported } from "~/server/inventory/import-item";

// Plan docs/plans/2026-12-06-service-input-parsing.md §3 and §7: every inventory module parses its
// own input. Raw, MCP-shaped values go straight in (no schema.parse by the caller); a bad call is
// InventoryError("invalid") whose `fields` map holds EVERY failing field. The form-shaped side is in
// service-input-form.test.ts (it needs the planned app/lib/form-input.ts).

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}

/** Raw input as an MCP client or a hand-written caller would send it. Not typed on purpose. */
const raw = (v: unknown) => v as never;

async function errorOf(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => {
      throw new Error("expected a rejection, but the call resolved");
    },
    (e: unknown) => e,
  );
}
/** The call is refused as invalid; returns its field map. */
async function invalidFields(p: Promise<unknown>): Promise<Record<string, string[]>> {
  const e = await errorOf(p);
  expect(e, `got ${String(e)}`).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe("invalid");
  const fields = (e as InventoryError & { fields?: Record<string, string[]> }).fields;
  expect(fields, "InventoryError.fields").toBeTruthy();
  for (const msgs of Object.values(fields!)) {
    expect(Array.isArray(msgs)).toBe(true);
    expect(msgs.length).toBeGreaterThan(0);
  }
  return fields!;
}
const keysOf = (f: Record<string, string[]>) => Object.keys(f).sort();
const firstField = async (p: Promise<unknown>) => ((await errorOf(p)) as InventoryError).field;

type U = Awaited<ReturnType<typeof makeUser>>;

describe("items.create parses its input", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("lists every failing field, not just the first", async () => {
    const fields = await invalidFields(
      alice.inv.items.create(raw({ name: "  ", unit: "kg", sourceUrl: "javascript:alert(1)", sizeMm: -1, tags: "a,b" })),
    );
    expect(keysOf(fields)).toEqual(["name", "sizeMm", "sourceUrl", "tags", "unit"]);
  });

  it("keeps `field` as the first failing field (design and route callers rely on it)", async () => {
    expect(await firstField(alice.inv.items.create(raw({ name: "", unit: "kg" })))).toBe("name");
  });

  it("refuses a 201-character name and a missing name", async () => {
    expect(keysOf(await invalidFields(alice.inv.items.create(raw({ name: "x".repeat(201) }))))).toEqual(["name"]);
    expect(keysOf(await invalidFields(alice.inv.items.create(raw({}))))).toEqual(["name"]);
  });

  it("does not coerce strings: a numeric field sent as text is refused", async () => {
    const fields = await invalidFields(alice.inv.items.create(raw({ name: "Bead", quantity: "10", price: "4,30" })));
    expect(keysOf(fields)).toEqual(["price", "quantity"]);
  });

  it("refuses a negative quantity, a note over 5000 characters and a tag over 40 characters", async () => {
    const fields = await invalidFields(
      alice.inv.items.create(raw({ name: "Bead", quantity: -1, notes: "n".repeat(5001), tags: ["t".repeat(41)] })),
    );
    expect(keysOf(fields)).toEqual(["notes", "quantity", "tags"]);
  });

  it("refuses ftp: and data: source URLs", async () => {
    for (const sourceUrl of ["ftp://shop.example/x", "data:text/html,hi"]) {
      expect(keysOf(await invalidFields(alice.inv.items.create(raw({ name: "Bead", sourceUrl }))))).toEqual(["sourceUrl"]);
    }
  });

  it("trims the name and defaults the unit to g", async () => {
    const row = await alice.inv.items.create(raw({ name: "  Toho Round  " }));
    expect(row).toMatchObject({ name: "Toho Round", unit: "g", quantity: 0, tags: [] });
  });

  it("stores nothing when the input is invalid", async () => {
    await errorOf(alice.inv.items.create(raw({ name: "ok", unit: "kg", quantity: 5 })));
    expect((await alice.inv.items.search({ limit: 10, offset: 0 } as never)).total).toBe(0);
  });
});

describe("items.update parses its input", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("with only notes keeps the unit (a partial update has no defaults)", async () => {
    for (const unit of ["pcs", "m", "spool", "pack"]) {
      const row = await alice.inv.items.create(raw({ name: `Item ${unit}`, unit, quantity: 2 }));
      const after = await alice.inv.items.update(row.id, raw({ notes: "hello" }));
      expect(after).toMatchObject({ unit, notes: "hello", quantity: 2, name: `Item ${unit}` });
    }
  });

  it("an empty update changes nothing", async () => {
    const row = await alice.inv.items.create(raw({ name: "Charms", unit: "pcs" }));
    expect(await alice.inv.items.update(row.id, raw({}))).toMatchObject({ unit: "pcs", name: "Charms" });
  });

  it("lists every failing field", async () => {
    const row = await alice.inv.items.create(raw({ name: "Charms", unit: "pcs" }));
    const fields = await invalidFields(
      alice.inv.items.update(row.id, raw({ name: "", sizeMm: -1, unit: "kg", sourceUrl: "javascript:1" })),
    );
    expect(keysOf(fields)).toEqual(["name", "sizeMm", "sourceUrl", "unit"]);
    expect(await alice.inv.items.get(row.id)).toMatchObject({ name: "Charms", unit: "pcs" });
  });

  it("a blank name is refused, not stored", async () => {
    const row = await alice.inv.items.create(raw({ name: "Charms" }));
    expect(keysOf(await invalidFields(alice.inv.items.update(row.id, raw({ name: "   " }))))).toEqual(["name"]);
  });

  it("still reports an unknown id as not_found for valid input", async () => {
    const e = await errorOf(alice.inv.items.update("no-such-id", raw({ notes: "x" })));
    expect(e).toMatchObject({ code: "not_found" });
  });
});

describe("items.adjustStock parses its input", () => {
  let alice: U;
  let itemId: string;
  beforeEach(async () => {
    alice = await makeUser("alice");
    itemId = (await alice.inv.items.create(raw({ name: "Thread", unit: "m", quantity: 10 }))).id;
  });

  it("lists every failing field: zero delta, unknown reason, long note", async () => {
    const fields = await invalidFields(alice.inv.items.adjustStock(itemId, raw({ delta: 0, reason: "stolen", note: "n".repeat(501) })));
    expect(keysOf(fields)).toEqual(["delta", "note", "reason"]);
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(10);
  });

  it("refuses a delta sent as a string, NaN and Infinity", async () => {
    for (const delta of ["5", Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(keysOf(await invalidFields(alice.inv.items.adjustStock(itemId, raw({ delta, reason: "purchase" }))))).toEqual(["delta"]);
    }
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(10);
  });

  it("refuses a missing reason and a missing delta", async () => {
    expect(keysOf(await invalidFields(alice.inv.items.adjustStock(itemId, raw({}))))).toEqual(["delta", "reason"]);
  });

  it("applies a valid adjustment and trims the note", async () => {
    const { item, previousQuantity } = await alice.inv.items.adjustStock(itemId, raw({ delta: -2.5, reason: "used", note: "  bracelet " }));
    expect(previousQuantity).toBe(10);
    expect(item.quantity).toBe(7.5);
    expect((await alice.inv.items.movements(itemId))[0]).toMatchObject({ delta: -2.5, reason: "used", note: "bracelet" });
  });
});

describe("categories parse their input", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("create refuses a blank name, an 81-character name and a non-string parentId, all fields listed", async () => {
    expect(keysOf(await invalidFields(alice.inv.categories.create(raw({ name: "   " }))))).toEqual(["name"]);
    expect(keysOf(await invalidFields(alice.inv.categories.create(raw({ name: "x".repeat(81) }))))).toEqual(["name"]);
    expect(keysOf(await invalidFields(alice.inv.categories.create(raw({ name: "", parentId: 5 }))))).toEqual(["name", "parentId"]);
    expect(await alice.inv.categories.list()).toHaveLength(0);
  });

  it("create trims the name", async () => {
    expect(await alice.inv.categories.create(raw({ name: "  Findings " }))).toMatchObject({ name: "Findings", slug: "findings" });
  });

  it("update refuses a blank name and leaves the row", async () => {
    const cat = await alice.inv.categories.create(raw({ name: "Threads" }));
    expect(keysOf(await invalidFields(alice.inv.categories.update(cat.id, raw({ name: " " }))))).toEqual(["name"]);
    expect((await alice.inv.categories.list())[0].name).toBe("Threads");
  });

  it("update is a full replace: an absent parentId clears the parent", async () => {
    const parent = await alice.inv.categories.create(raw({ name: "Beads" }));
    const child = await alice.inv.categories.create(raw({ name: "Toho", parentId: parent.id }));
    expect((await alice.inv.categories.update(child.id, raw({ name: "Toho Round" })))?.parentId).toBeNull();
  });
});

describe("locations parse their input", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("create refuses a blank name and a 301-character description, all fields listed", async () => {
    expect(keysOf(await invalidFields(alice.inv.locations.create(raw({ name: "  " }))))).toEqual(["name"]);
    expect(keysOf(await invalidFields(alice.inv.locations.create(raw({ name: "", description: "d".repeat(301) }))))).toEqual([
      "description",
      "name",
    ]);
    expect(await alice.inv.locations.list()).toHaveLength(0);
  });

  it("create trims name and description", async () => {
    expect(await alice.inv.locations.create(raw({ name: " Box 1 ", description: " top shelf " }))).toMatchObject({
      name: "Box 1",
      description: "top shelf",
    });
  });

  it("update refuses a blank name and leaves the row", async () => {
    const loc = await alice.inv.locations.create(raw({ name: "Drawer" }));
    expect(keysOf(await invalidFields(alice.inv.locations.update(loc.id, raw({ name: "" }))))).toEqual(["name"]);
    expect((await alice.inv.locations.list())[0].name).toBe("Drawer");
  });
});

describe("beads parse their input", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("create lists every failing field", async () => {
    const fields = await invalidFields(
      alice.inv.beads.create(raw({ name: "", colorHex: "red", diameterMm: 0, beadsPerGram: 5001, unit: "m", sourceUrl: "javascript:1" })),
    );
    expect(keysOf(fields)).toEqual(["beadsPerGram", "colorHex", "diameterMm", "name", "sourceUrl", "unit"]);
  });

  it.each(["#12345", "red", "#gggggg", "1a2b3c"])("create refuses colorHex %j", async (colorHex) => {
    expect(keysOf(await invalidFields(alice.inv.beads.create(raw({ name: "x", colorHex }))))).toEqual(["colorHex"]);
  });

  it.each([
    ["diameterMm", 0],
    ["diameterMm", 31],
    ["lengthMm", -1],
    ["holeMm", 11],
    ["beadsPerGram", 0],
    ["beadsPerGram", 5001],
  ])("create refuses %s = %s", async (field, value) => {
    expect(keysOf(await invalidFields(alice.inv.beads.create(raw({ name: "x", [field]: value }))))).toEqual([field]);
  });

  it("create does not coerce strings", async () => {
    expect(keysOf(await invalidFields(alice.inv.beads.create(raw({ name: "x", diameterMm: "2,5" }))))).toEqual(["diameterMm"]);
  });

  it("create still lowercases the hex, normalises the size label and defaults the unit", async () => {
    const row = await alice.inv.beads.create(raw({ name: "x", sizeLabel: "11o", colorHex: "#1A2B3C" }));
    expect(row).toMatchObject({ sizeLabel: "11/0", colorHex: "#1a2b3c", unit: "g" });
  });

  it("update with only colorHex keeps the unit (the same defect as update_item)", async () => {
    const row = await alice.inv.beads.create(raw({ name: "Charm bead", unit: "pcs" }));
    const after = await alice.inv.beads.update(row.id, raw({ colorHex: "#1A2B3C" }));
    expect(after).toMatchObject({ unit: "pcs", colorHex: "#1a2b3c", name: "Charm bead" });
  });

  it("update lists every failing field and stores nothing", async () => {
    const row = await alice.inv.beads.create(raw({ name: "Charm bead", unit: "pcs" }));
    const fields = await invalidFields(alice.inv.beads.update(row.id, raw({ colorHex: "nope", holeMm: 11, name: " " })));
    expect(keysOf(fields)).toEqual(["colorHex", "holeMm", "name"]);
    expect(await alice.inv.beads.update(row.id, raw({}))).toMatchObject({ name: "Charm bead", colorHex: null });
  });

  it("update ignores keys outside the schema (userId is never writable)", async () => {
    const row = await alice.inv.beads.create(raw({ name: "x" }));
    const after = await alice.inv.beads.update(row.id, raw({ notes: "n", userId: "someone-else" }));
    expect(after).toMatchObject({ notes: "n", userId: alice.id });
  });

  it("saveImported edits go through the parse", async () => {
    const product = shopProduct({ imageUrl: null });
    const fields = await invalidFields(alice.inv.beads.saveImported(product, raw({ colorHex: "nope", holeMm: 11 })));
    expect(keysOf(fields)).toEqual(["colorHex", "holeMm"]);
    const ok = await alice.inv.beads.saveImported(product, raw({ colorHex: "#ABCDEF", unit: "pcs" }));
    expect(ok.bead).toMatchObject({ colorHex: "#abcdef", unit: "pcs" });
  });

  it("addToStock passes the bead through the item parse", async () => {
    // A row that a validated create could not have written: a name over the 200-character limit.
    const id = crypto.randomUUID();
    await db.insert(bead).values({ id, userId: alice.id, name: "n".repeat(250), unit: "g" });
    const fields = await invalidFields(alice.inv.beads.addToStock(id, { quantity: 1 }));
    expect(keysOf(fields)).toEqual(["name"]);
    expect((await alice.inv.items.search({ limit: 10, offset: 0 } as never)).total).toBe(0);
  });
});

// R2 (approved by the user): imports go through the same parse.
function shopProduct(overrides: Partial<ImportedProduct> = {}): ImportedProduct {
  return {
    name: "Toho Round 8/0 Transparent Cobalt",
    brand: "TOHO",
    series: "Round",
    manufacturerCode: `TR-08-${crypto.randomUUID().slice(0, 8)}`,
    sku: null,
    sizeLabel: "8/0",
    sizeMm: 3,
    holeMm: null,
    shape: null,
    material: null,
    colorName: null,
    colorFamily: null,
    finish: null,
    unit: "g",
    packageSize: 10,
    price: null,
    currency: null,
    supplier: null,
    sourceUrl: "https://shop.example/product.html",
    imageUrl: null,
    categoryPath: [],
    ...overrides,
  };
}

describe("saveImported (R2)", () => {
  let alice: U;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("clips the `Import: <url>` stock note to 500 characters instead of failing", async () => {
    const product = shopProduct();
    await saveImported(alice.inv, alice.id, product);
    const longUrl = `https://shop.example/product.html?${"q=1&".repeat(200)}`;
    expect(`Import: ${longUrl}`.length).toBeGreaterThan(500);
    const { created, item } = await saveImported(alice.inv, alice.id, { ...product, sourceUrl: longUrl });
    expect(created).toBe(false);
    const moves = await alice.inv.items.movements(item.id);
    expect(moves).toHaveLength(2);
    const note = moves[0].note ?? "";
    expect(note.length).toBeLessThanOrEqual(500);
    expect(note.startsWith("Import: https://shop.example/product.html?q=1")).toBe(true);
    expect(item.quantity).toBe(20);
  });

  it("keeps a short note whole", async () => {
    const product = shopProduct();
    await saveImported(alice.inv, alice.id, product);
    const { item } = await saveImported(alice.inv, alice.id, product);
    expect((await alice.inv.items.movements(item.id))[0].note).toBe("Import: https://shop.example/product.html");
  });

  it("refuses a page without a name as invalid, naming the field, and creates nothing", async () => {
    const e = await errorOf(saveImported(alice.inv, alice.id, shopProduct({ name: null })));
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).code).toBe("invalid");
    expect(Object.keys((e as InventoryError & { fields?: Record<string, string[]> }).fields ?? {})).toContain("name");
    expect((await alice.inv.items.search({ limit: 10, offset: 0 } as never)).total).toBe(0);
  });

  it("refuses an over-long shop name as invalid", async () => {
    const e = await errorOf(saveImported(alice.inv, alice.id, shopProduct({ name: "x".repeat(201) })));
    expect(e).toMatchObject({ code: "invalid" });
  });
});

describe("misses are not_found", () => {
  it("locations.update of an unknown id throws not_found", async () => {
    const alice = await makeUser("alice");
    expect(await errorOf(alice.inv.locations.update(crypto.randomUUID(), raw({ name: "Ghost" })))).toMatchObject({ code: "not_found" });
  });

  it("categories.remove of an unknown id throws not_found", async () => {
    const alice = await makeUser("alice");
    expect(await errorOf(alice.inv.categories.remove(crypto.randomUUID()))).toMatchObject({ code: "not_found" });
  });

  it("categories.remove of another user's id throws not_found and leaves the category and its children alone", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    const parent = await alice.inv.categories.create(raw({ name: "Parent" }));
    const child = await alice.inv.categories.create(raw({ name: "Child", parentId: parent.id }));
    expect(await errorOf(bob.inv.categories.remove(parent.id))).toMatchObject({ code: "not_found" });
    const rows = await alice.inv.categories.list();
    expect(rows.find((c) => c.id === parent.id)?.name).toBe("Parent");
    expect(rows.find((c) => c.id === child.id)?.parentId).toBe(parent.id);
  });
});

describe("user isolation of parsed writes", () => {
  it("user B cannot update, adjust or rename user A's rows, and the refusal is not_found, not invalid", async () => {
    const alice = await makeUser("alice");
    const bob = await makeUser("bob");
    const it1 = await alice.inv.items.create(raw({ name: "Mine", unit: "pcs", quantity: 4 }));
    const cat = await alice.inv.categories.create(raw({ name: "Mine" }));
    const loc = await alice.inv.locations.create(raw({ name: "Mine" }));
    const b = await alice.inv.beads.create(raw({ name: "Mine", unit: "pcs" }));

    expect(await errorOf(bob.inv.items.update(it1.id, raw({ notes: "x" })))).toMatchObject({ code: "not_found" });
    expect(await errorOf(bob.inv.items.adjustStock(it1.id, raw({ delta: 1, reason: "purchase" })))).toMatchObject({ code: "not_found" });
    expect(await errorOf(bob.inv.beads.update(b.id, raw({ notes: "x" })))).toMatchObject({ code: "not_found" });
    expect(await errorOf(bob.inv.categories.update(cat.id, raw({ name: "Stolen" })))).toMatchObject({ code: "not_found" });
    expect(await errorOf(bob.inv.locations.update(loc.id, raw({ name: "Stolen" })))).toMatchObject({ code: "not_found" });

    expect(await alice.inv.items.get(it1.id)).toMatchObject({ notes: null, quantity: 4, unit: "pcs" });
    expect((await alice.inv.categories.list())[0].name).toBe("Mine");
    expect((await alice.inv.locations.list())[0].name).toBe("Mine");
  });
});
