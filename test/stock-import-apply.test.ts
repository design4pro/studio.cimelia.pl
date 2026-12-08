/**
 * `stockImport.apply` (spec #76, ticket #89; ADR 0007): all matched rows are written, or none. D1 integration in
 * workerd, the main seam. What each row matches is proved in test/stock-import.test.ts; here: what the database holds
 * afterwards.
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { StockImportInput } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead as beadTable, item as itemTable, stockMovement } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { db, makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

let alice: U;
beforeEach(async () => {
  alice = await makeUser("stka-alice");
});

const item = (u: U, code: string, over: Record<string, unknown> = {}) =>
  u.inv.items.create({ name: `Item ${code}`, brand: "TOHO", manufacturerCode: code, unit: "g", quantity: 10, ...over });

const bead = (u: U, code: string, over: Record<string, unknown> = {}) =>
  u.inv.beads.create({ name: `Bead ${code}`, brand: "TOHO", manufacturerCode: code, ...over });

const apply = (u: U, rows: StockImportInput["rows"], over: Partial<StockImportInput> = {}) =>
  u.inv.stockImport.apply({ mode: "add", rows, ...over });

const quantityOf = async (u: U, id: string) => (await u.inv.items.get(id))!.quantity;

/** The Item's Stock movements, newest first, without the `before` it had already (`item` above writes one). */
const movementsOf = async (u: U, id: string, before = 1) => {
  const all = await u.inv.items.movements(id);
  return all.slice(0, all.length - before).map((m) => ({ delta: m.delta, quantityAfter: m.quantityAfter, reason: m.reason }));
};

describe("Add", () => {
  it("decision U3: adds each quantity to its Item as a purchase Stock movement", async () => {
    const a = await item(alice, "25C");
    const b = await item(alice, "26C", { quantity: 0.1 });
    expect(
      await apply(alice, [
        ["25C", 5],
        ["26C", 0.2],
      ]),
    ).toEqual({ changed: 2, created: 0, unmatched: [] });
    expect([await quantityOf(alice, a.id), await quantityOf(alice, b.id)]).toEqual([15, 0.3]);
    expect(await movementsOf(alice, a.id)).toEqual([{ delta: 5, quantityAfter: 15, reason: "purchase" }]);
    expect(await movementsOf(alice, b.id)).toEqual([{ delta: 0.2, quantityAfter: 0.3, reason: "purchase" }]);
  });
});

/** Every field a Bead can give its first Item. */
const FULL_BEAD = {
  series: "Round",
  shape: "round",
  sizeLabel: "11/0",
  finish: "matte",
  colorName: "Cobalt",
  colorFamily: "blue",
  material: "glass",
  colorHex: "#2980b9",
  diameterMm: 2.2,
  lengthMm: 1.5,
  holeMm: 0.8,
  beadsPerGram: 110,
  unit: "pcs",
  packageSize: 50,
  price: 6.5,
  currency: "EUR",
  supplier: "royal-stone",
  sourceUrl: "https://example.com/25c",
  notes: "the Bead's own note",
};

describe("a Bead with no Item", () => {
  it("decision 11: gets the Item addToStock would make, with the suggested Category", async () => {
    const suggested = await alice.inv.categories.create({ name: "TOHO Round" });
    await alice.inv.categories.create({ name: "TOHO Rounds" });
    const imported = await bead(alice, "25C", FULL_BEAD);
    const byHand = await bead(alice, "26C", { ...FULL_BEAD, name: "Bead 25C" });

    expect(await apply(alice, [["25C", 7]])).toEqual({ changed: 0, created: 1, unmatched: [] });
    const made = (await alice.inv.items.findByCode("25C"))!;
    const expected = (await alice.inv.beads.addToStock(byHand.id, { quantity: 7 })).item;

    const { id, beadId, manufacturerCode, createdAt, updatedAt, ...fields } = made;
    const { id: _id, beadId: _bead, manufacturerCode: _code, createdAt: _c, updatedAt: _u, ...same } = expected;
    expect(fields).toEqual(same);
    expect(fields).toMatchObject({ categoryId: suggested.id, imageKey: null, quantity: 7 });
    expect([beadId, manufacturerCode]).toEqual([imported.id, "25C"]);
    expect(await movementsOf(alice, id, 0)).toEqual([{ delta: 7, quantityAfter: 7, reason: "purchase" }]);
  });

  it("decision 12: has no photo, though the Bead has one", async () => {
    const found = await bead(alice, "25C");
    await db.update(beadTable).set({ imageKey: "beads/photo.webp" }).where(eq(beadTable.id, found.id));
    await apply(alice, [["25C", 1]]);
    expect((await alice.inv.items.findByCode("25C"))!.imageKey).toBeNull();
  });
});

describe("Set", () => {
  const set = (u: U, rows: StockImportInput["rows"]) => apply(u, rows, { mode: "set" });

  it("decision U3: brings each Item to the quantity with an adjustment movement, up, down and to zero", async () => {
    const up = await item(alice, "25C");
    const down = await item(alice, "26C", { quantity: 0.3 });
    const none = await item(alice, "27C");
    expect(
      await set(alice, [
        ["25C", 12],
        ["26C", 0.1],
        ["27C", 0],
      ]),
    ).toEqual({ changed: 3, created: 0, unmatched: [] });
    expect([await quantityOf(alice, up.id), await quantityOf(alice, down.id), await quantityOf(alice, none.id)]).toEqual([12, 0.1, 0]);
    expect(await movementsOf(alice, up.id)).toEqual([{ delta: 2, quantityAfter: 12, reason: "adjustment" }]);
    expect(await movementsOf(alice, down.id)).toEqual([{ delta: -0.2, quantityAfter: 0.1, reason: "adjustment" }]);
    expect(await movementsOf(alice, none.id)).toEqual([{ delta: -10, quantityAfter: 0, reason: "adjustment" }]);
  });

  it("decision 11: writes nothing for an Item that already has the quantity, and only for that one", async () => {
    const same = await item(alice, "25C");
    const near = await item(alice, "26C");
    const before = (await alice.inv.items.get(same.id))!.updatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(
      await set(alice, [
        ["25C", 10],
        ["26C", 10.001],
      ]),
    ).toEqual({ changed: 1, created: 0, unmatched: [] });
    expect(await movementsOf(alice, same.id)).toEqual([]);
    expect((await alice.inv.items.get(same.id))!.updatedAt).toEqual(before);
    expect(await movementsOf(alice, near.id)).toEqual([{ delta: 0.001, quantityAfter: 10.001, reason: "adjustment" }]);
  });

  it("decision 13: a Bead with no Item gets one at 0 and an adjustment movement to the quantity", async () => {
    await bead(alice, "25C");
    expect(await set(alice, [["25C", 4]])).toEqual({ changed: 0, created: 1, unmatched: [] });
    const made = (await alice.inv.items.findByCode("25C"))!;
    expect(made.quantity).toBe(4);
    expect(await movementsOf(alice, made.id, 0)).toEqual([{ delta: 4, quantityAfter: 4, reason: "adjustment" }]);
  });

  it("decision 13: Set to 0 on a Bead with no Item creates the Item, with no movement of nothing", async () => {
    await bead(alice, "25C");
    await item(alice, "26C");
    expect(
      await set(alice, [
        ["25C", 0],
        ["26C", 11],
      ]),
    ).toEqual({ changed: 1, created: 1, unmatched: [] });
    const made = (await alice.inv.items.findByCode("25C"))!;
    expect(made.quantity).toBe(0);
    expect(await movementsOf(alice, made.id, 0)).toEqual([]);
  });
});

/** Everything of the user's that an apply may write. */
const stockOf = async (u: U) => ({
  items: (await db.select().from(itemTable).where(eq(itemTable.userId, u.id))).sort((a, b) => a.id.localeCompare(b.id)),
  movements: (await db.select().from(stockMovement).where(eq(stockMovement.userId, u.id))).sort((a, b) => a.id.localeCompare(b.id)),
});
const beadsOf = async (u: U) => (await db.select().from(beadTable).where(eq(beadTable.userId, u.id))).length;

describe("what apply takes from the list", () => {
  it("decision 6: matches every row again, so a change after the preview counts", async () => {
    const stock = await item(alice, "25C");
    const retired = await item(alice, "26C");
    const rows: StockImportInput["rows"] = [
      ["25C", 5],
      ["26C", 5],
    ];
    await alice.inv.stockImport.preview({ mode: "add", rows });
    await alice.inv.items.adjustStock(stock.id, { delta: 1, reason: "adjustment" });
    await alice.inv.items.setArchived(retired.id, true);

    expect(await apply(alice, rows)).toEqual({
      changed: 1,
      created: 0,
      unmatched: [{ code: "26C", brand: null, outcome: "unmatched", reason: "archived" }],
    });
    expect([await quantityOf(alice, stock.id), await quantityOf(alice, retired.id)]).toEqual([16, 10]);
  });

  it("decision 6: writes the matched rows only, and an Unmatched row never creates a Bead or an Item", async () => {
    const stock = await item(alice, "25C");
    await item(alice, "25C", { brand: "Miyuki" });
    await bead(alice, "NO-PACK");
    const before = await beadsOf(alice);
    const result = await apply(alice, [
      ["25C", 1, "TOHO"],
      ["NOPE", 1],
      ["25C", 1],
      ["NO-PACK", "pack"],
      ["25C", 1, "toho"],
    ]);
    expect(result).toMatchObject({ changed: 1, created: 0 });
    expect(result.unmatched.map((r) => r.reason)).toEqual(["not_in_catalog", "ambiguous", "bad_quantity", "duplicate_row"]);
    expect(await quantityOf(alice, stock.id)).toBe(11);
    expect((await stockOf(alice)).items).toHaveLength(2);
    expect(await beadsOf(alice)).toBe(before);
  });

  it("a quantity too large to round is an Unmatched row, not a write", async () => {
    const stock = await item(alice, "25C");
    for (const mode of ["add", "set"] as const) {
      const result = await apply(alice, [["25C", 1e308]], { mode });
      expect(result).toMatchObject({ changed: 0, unmatched: [{ reason: "bad_quantity" }] });
    }
    expect(await quantityOf(alice, stock.id)).toBe(10);
  });

  it("another user's Items and Beads are never matched or changed", async () => {
    const bob = await makeUser("stka-bob");
    const theirs = await item(bob, "25C");
    await bead(bob, "26C");
    const own = await item(alice, "25C");
    const bobBefore = await stockOf(bob);

    expect(
      await apply(
        alice,
        [
          ["25C", 5],
          ["26C", 5],
        ],
        { mode: "set" },
      ),
    ).toMatchObject({ changed: 1, created: 0, unmatched: [{ code: "26C", reason: "not_in_catalog" }] });
    expect(await quantityOf(alice, own.id)).toBe(5);
    expect(await quantityOf(bob, theirs.id)).toBe(10);
    expect(await stockOf(bob)).toEqual(bobBefore);
  });
});

describe("after apply", () => {
  it("story 31: the low-stock report and a Design's shortfalls come from the new quantity", async () => {
    // 100 beads per gram and 300 cells: the Design needs 3 g and the 1 g in stock is short.
    const { bead: used } = await makeBead(alice, { code: "25C", item: { quantity: 1 } });
    const stock = (await alice.inv.beads.get(used.id))!.stock!;
    await alice.inv.items.update(stock.itemId, { minQuantity: 2 });
    const design = await makeDesign(alice, [{ kind: "bead", beadId: used.id }], [300]);
    expect((await alice.inv.items.lowStockReport()).items).toHaveLength(1);
    expect((await alice.inv.shopping.addShortfalls(design.id)).added).toHaveLength(1);

    await apply(alice, [["25C", 20]]);

    expect((await alice.inv.items.lowStockReport()).items).toEqual([]);
    expect(await alice.inv.shopping.addShortfalls(design.id)).toMatchObject({ added: [], enough: 1 });
  });
});

/**
 * The user's inventory over a D1 client that runs `meanwhile` between the matching reads and the apply's batch: what
 * another tab does at that moment.
 */
const racing = (u: U, meanwhile: () => Promise<unknown>) =>
  inventory(
    createDb({
      prepare: (query: string) => env.DB.prepare(query),
      batch: async (statements: D1PreparedStatement[]) => {
        await meanwhile();
        return env.DB.batch(statements);
      },
    } as unknown as D1Database),
    u.id,
  ).stockImport;

describe("all rows or none", () => {
  /** An Item to change, a Bead to create an Item for: one row for each statement of the batch to write. */
  async function setUp() {
    const stock = await item(alice, "25C");
    const fresh = await bead(alice, "26C");
    const rows: StockImportInput["rows"] = [
      ["25C", 5],
      ["26C", 5],
    ];
    return { stock, fresh, rows };
  }

  it("decision 6: a failure in the last statement leaves nothing written", async () => {
    const { stock, rows } = await setUp();
    const before = await stockOf(alice);
    await env.DB.prepare(
      `create trigger forced_failure before update of quantity on item when new.id = '${stock.id}' begin select raise(abort, 'forced'); end`,
    ).run();
    try {
      await expect(apply(alice, rows)).rejects.toThrow("forced");
    } finally {
      await env.DB.prepare("drop trigger forced_failure").run();
    }
    expect(await stockOf(alice)).toEqual(before);
  });

  /** `change` happens between matching and the batch: apply answers `conflict` and writes nothing of its own. */
  async function conflicts(rows: StockImportInput["rows"], change: () => Promise<unknown>) {
    let after: Awaited<ReturnType<typeof stockOf>> | undefined;
    const attempt = racing(alice, async () => {
      await change();
      after = await stockOf(alice);
    }).apply({ mode: "add", rows });
    await expect(attempt).rejects.toMatchObject({ code: "conflict" });
    expect(await stockOf(alice)).toEqual(after);
  }

  it("decision 11: conflict when a Bead gains an Item under another code", async () => {
    const { fresh, rows } = await setUp();
    const other = await item(alice, "SHOP-9");
    await conflicts(rows, () => alice.inv.beads.linkItem(fresh.id, other.id));
  });

  it("decision 11: conflict when an Item with the Bead's brand and code appears", async () => {
    const { rows } = await setUp();
    await conflicts(rows, () => item(alice, "26C", { beadId: null }));
  });

  it("conflict when a matched Item is archived", async () => {
    const { stock, rows } = await setUp();
    await conflicts(rows, () => alice.inv.items.setArchived(stock.id, true));
  });

  it("conflict when a matched Bead is deleted", async () => {
    const { fresh, rows } = await setUp();
    await conflicts(rows, () => alice.inv.beads.remove(fresh.id));
  });

  it("conflict when the suggested Category is deleted", async () => {
    const suggested = await alice.inv.categories.create({ name: "TOHO Round" });
    await item(alice, "25C");
    await bead(alice, "26C", { series: "Round" });
    await conflicts(
      [
        ["25C", 5],
        ["26C", 5],
      ],
      () => alice.inv.categories.remove(suggested.id),
    );
  });

  it("conflict when a matched Item no longer has room for its row", async () => {
    const { stock, rows } = await setUp();
    // 10 + 999 986 leaves room for 4 of the row's 5.
    await conflicts(rows, () => alice.inv.items.adjustStock(stock.id, { delta: 999_986, reason: "adjustment" }));
  });

  it("a change that leaves the matched rows alone is not a conflict, and Add keeps it", async () => {
    const { stock, rows } = await setUp();
    const result = await racing(alice, () => alice.inv.items.adjustStock(stock.id, { delta: 1, reason: "adjustment" })).apply({
      mode: "add",
      rows,
    });
    expect(result).toEqual({ changed: 1, created: 1, unmatched: [] });
    expect(await quantityOf(alice, stock.id)).toBe(16);
  });
});

describe("5 000 rows", () => {
  const HALF = 2500;

  /** 2 500 Items and 2 500 Beads with no Item, written set-based: through the services it would take minutes. */
  async function seed(u: U) {
    const codes = JSON.stringify(Array.from({ length: HALF }, (_, i) => i));
    await env.DB.batch([
      env.DB.prepare(
        `insert into item (id, user_id, name, brand, manufacturer_code, quantity)
         select ?2 || '-i' || value, ?2, 'Item ' || value, 'TOHO', 'I' || value, 10 from json_each(?1)`,
      ).bind(codes, u.id),
      env.DB.prepare(
        `insert into bead (id, user_id, name, brand, manufacturer_code)
         select ?2 || '-b' || value, ?2, 'Bead ' || value, 'TOHO', 'B' || value from json_each(?1)`,
      ).bind(codes, u.id),
    ]);
    return Array.from({ length: HALF }, (_, i): StockImportInput["rows"] => [
      [`I${i}`, 1],
      [`B${i}`, 1],
    ]).flat();
  }

  it("decision 11: the batch reads rows in proportion to the list, not to its square", async () => {
    const rows = await seed(alice);
    const reads: number[] = [];
    const service = inventory(
      createDb({
        prepare: (query: string) => env.DB.prepare(query),
        batch: async (statements: D1PreparedStatement[]) => {
          const results = await env.DB.batch(statements);
          reads.push(...results.map((r) => r.meta.rows_read));
          return results;
        },
      } as unknown as D1Database),
      alice.id,
    ).stockImport;

    expect(await service.apply({ mode: "add", rows })).toEqual({ changed: HALF, created: HALF, unmatched: [] });
    expect(reads).toHaveLength(3);
    // The quadratic join reads millions of rows (2 500 Items by 2 500 rows); a linear plan a few for each row.
    for (const read of reads) {
      expect(read).toBeGreaterThanOrEqual(HALF);
      expect(read).toBeLessThan(rows.length * 8);
    }
  }, 30_000);
});
