/**
 * `stockImport.preview` (spec #76, ticket #85; ADR 0007): what each row of a Stock import would do. D1 integration in
 * workerd, the main seam. Every rule that reads user data has a second user who must not be seen.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { StockImportInput } from "~/lib/schemas";
import { makeUser, type U } from "./design-materials-fixtures";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("stk-alice");
  bob = await makeUser("stk-bob");
});

const item = (u: U, code: string, over: Record<string, unknown> = {}) =>
  u.inv.items.create({ name: `Item ${code}`, brand: "TOHO", manufacturerCode: code, unit: "g", quantity: 10, ...over });

const preview = (u: U, rows: StockImportInput["rows"], over: Partial<StockImportInput> = {}) =>
  u.inv.stockImport.preview({ mode: "add", rows, ...over });

/** What each row came to, in one word: the unmatched reason, or the outcome. */
const outcomes = async (u: U, rows: StockImportInput["rows"], over: Partial<StockImportInput> = {}) =>
  (await preview(u, rows, over)).rows.map((r) => (r.outcome === "unmatched" ? r.reason : r.outcome));

describe("an Item by brand + code", () => {
  it("decision 4: shows the matched Item, its quantity now and after, in its own unit", async () => {
    const found = await item(alice, "25C", { unit: "pcs", quantity: 12 });
    expect((await preview(alice, [["25C", 5]], { brand: "TOHO" })).rows).toEqual([
      {
        code: "25C",
        brand: "TOHO",
        outcome: "item",
        itemId: found.id,
        name: "Item 25C",
        unit: "pcs",
        amount: 5,
        before: 12,
        after: 17,
        noChange: false,
      },
    ]);
  });

  it("decision 15: spaces and letter case are ignored, on the code and on the brand", async () => {
    await item(alice, "25C");
    await item(alice, "ŁÓ-1");
    expect(
      await outcomes(
        alice,
        [
          ["  25c ", 1],
          ["łó-1", 1],
        ],
        { brand: " toho " },
      ),
    ).toEqual(["item", "item"]);
  });

  it("decision 4: near misses are not in the catalog, there is no further normalisation", async () => {
    await item(alice, "TR-25C");
    expect(
      await outcomes(alice, [
        ["TR-25", 1],
        ["TR-25CF", 1],
        ["TR 25C", 1],
        ["TR25C", 1],
        ["25C", 1],
        ["LO-25C", 1],
      ]),
    ).toEqual(Array(6).fill("not_in_catalog"));
  });

  it("another user's Items are never matched", async () => {
    await item(alice, "25C");
    expect(await outcomes(bob, [["25C", 1]])).toEqual(["not_in_catalog"]);
    expect(await outcomes(bob, [["25C", 1]], { brand: "TOHO" })).toEqual(["not_in_catalog"]);
  });

  it("writes nothing", async () => {
    const found = await item(alice, "25C");
    await alice.inv.beads.create({ name: "New", brand: "TOHO", manufacturerCode: "99" });
    await preview(
      alice,
      [
        ["25C", 5],
        ["99", 5],
      ],
      { mode: "set" },
    );
    expect((await alice.inv.items.get(found.id))!.quantity).toBe(10);
    expect(await alice.inv.items.movements(found.id)).toHaveLength(1);
    expect((await alice.inv.items.search({ limit: 200, offset: 0 })).total).toBe(1);
  });
});

const bead = (u: U, code: string, over: Record<string, unknown> = {}) =>
  u.inv.beads.create({ name: `Bead ${code}`, brand: "TOHO", manufacturerCode: code, ...over });

describe("a Bead", () => {
  it("decision 4: a Bead with no Item would get a new Item, from 0, in the Bead's unit", async () => {
    const found = await bead(alice, "25C", { unit: "pcs" });
    expect((await preview(alice, [[" 25c ", 7]])).rows).toEqual([
      { code: "25c", brand: null, outcome: "new_item", beadId: found.id, name: "Bead 25C", unit: "pcs", amount: 7, before: 0, after: 7 },
    ]);
  });

  it("another user's Beads are never matched", async () => {
    await bead(alice, "25C");
    expect(await outcomes(bob, [["25C", 1]])).toEqual(["not_in_catalog"]);
  });

  it("a Bead linked to an Item under another code matches that Item, never a second one", async () => {
    const stock = await alice.inv.items.create({ name: "Cobalt in a jar", unit: "g", quantity: 4 });
    const linked = await bead(alice, "25C");
    await alice.inv.beads.linkItem(linked.id, stock.id);
    expect((await preview(alice, [["25C", 1]], { brand: "TOHO" })).rows[0]).toMatchObject({
      outcome: "item",
      itemId: stock.id,
      name: "Cobalt in a jar",
      before: 4,
      after: 5,
    });
  });
});

describe("quantities", () => {
  it.each([
    ["add", null],
    ["add", -1],
    ["add", 0],
    ["add", 0.0004],
    ["set", null],
    ["set", -0.5],
  ] as const)("decision 6: %s %s is a bad quantity", async (mode, quantity) => {
    await item(alice, "25C");
    expect(await outcomes(alice, [["25C", quantity]], { mode })).toEqual(["bad_quantity"]);
  });

  it("decision 6: near misses, Set takes zero and the smallest step is a quantity", async () => {
    await item(alice, "25C");
    await item(alice, "26C");
    expect(await outcomes(alice, [["25C", 0]], { mode: "set" })).toEqual(["item"]);
    expect((await preview(alice, [["26C", 0.001]])).rows[0]).toMatchObject({ outcome: "item", amount: 0.001, after: 10.001 });
  });

  it("decision U3: Add sums without float noise, Set replaces", async () => {
    await item(alice, "25C", { quantity: 0.1 });
    expect((await preview(alice, [["25C", 0.2]])).rows[0]).toMatchObject({ before: 0.1, after: 0.3 });
    expect((await preview(alice, [["25C", 2]], { mode: "set" })).rows[0]).toMatchObject({ before: 0.1, after: 2 });
  });

  it("decision 16: Set to the quantity the Item already has is no change, and only then", async () => {
    await item(alice, "25C", { quantity: 12 });
    await item(alice, "26C", { quantity: 12 });
    const rows = (
      await preview(
        alice,
        [
          ["25C", 12],
          ["26C", 12.001],
        ],
        { mode: "set" },
      )
    ).rows;
    expect(rows.map((r) => (r.outcome === "item" ? r.noChange : r.outcome))).toEqual([true, false]);
    // Add never leaves an Item as it was: zero is refused above.
    expect((await preview(alice, [["25C", 12]])).rows[0]).toMatchObject({ noChange: false });
  });

  it("Set to 0 on a Bead with no Item is a new Item, not 'no change'", async () => {
    await bead(alice, "25C");
    expect((await preview(alice, [["25C", 0]], { mode: "set" })).rows[0]).toMatchObject({ outcome: "new_item", after: 0 });
  });

  it("decision 3: 'pack' is the Item's package size, or the Bead's for a new Item", async () => {
    await item(alice, "25C", { packageSize: 8.2, quantity: 1 });
    await bead(alice, "26C", { packageSize: 5 });
    expect(
      (
        await preview(alice, [
          ["25C", "pack"],
          ["26C", "pack"],
        ])
      ).rows,
    ).toMatchObject([
      { amount: 8.2, after: 9.2 },
      { outcome: "new_item", amount: 5, after: 5 },
    ]);
  });

  it("'pack' of something with no package size is a bad quantity, never a guess", async () => {
    await item(alice, "25C");
    await bead(alice, "26C");
    expect(
      await outcomes(alice, [
        ["25C", "pack"],
        ["26C", "pack"],
      ]),
    ).toEqual(["bad_quantity", "bad_quantity"]);
    expect(await outcomes(alice, [["25C", "pack"]], { mode: "set" })).toEqual(["bad_quantity"]);
  });

  // The row has no quantity to fix, so the screen has to say something else than for a bad one.
  it("decision 6: a bad quantity says when it is the package size that is missing, in preview and apply", async () => {
    await item(alice, "25C");
    await item(alice, "26C", { packageSize: 5 });
    const rows: StockImportInput["rows"] = [
      ["25C", "pack"],
      ["26C", -1],
      ["26C", null],
    ];
    const expected = [
      { code: "25C", reason: "bad_quantity", noPackage: true },
      { code: "26C", reason: "bad_quantity" },
      { code: "26C", reason: "bad_quantity" },
    ];
    for (const result of [(await preview(alice, rows)).rows, (await alice.inv.stockImport.apply({ mode: "add", rows })).unmatched]) {
      expect(result).toMatchObject(expected);
      expect(result.map((row) => "noPackage" in row)).toEqual([true, false, false]);
    }
  });

  it("a bad quantity is reported before the code is looked up", async () => {
    expect(
      await outcomes(alice, [
        ["NOPE", -1],
        ["NOPE", "pack"],
      ]),
    ).toEqual(["bad_quantity", "not_in_catalog"]);
  });
});

describe("duplicate rows", () => {
  it("decision 14: only the first row for an Item counts, whatever the spelling", async () => {
    await item(alice, "25C");
    await item(alice, "26C");
    expect(
      await outcomes(alice, [
        ["25C", 1],
        [" 25c ", 2],
        ["26C", 1],
      ]),
    ).toEqual(["item", "duplicate_row", "item"]);
    expect(
      await outcomes(alice, [
        ["25C", 1, "TOHO"],
        ["25C", 1, ""],
      ]),
    ).toEqual(["item", "duplicate_row"]);
  });

  it("decision 14: duplicates are by what the code resolves to, not by the code", async () => {
    const stock = await item(alice, "SHOP-9");
    const linked = await bead(alice, "25C");
    await alice.inv.beads.linkItem(linked.id, stock.id);
    await bead(alice, "26C");
    expect(
      await outcomes(alice, [
        ["SHOP-9", 1],
        ["25C", 1],
        ["26C", 1],
        ["26c", 1],
      ]),
    ).toEqual(["item", "duplicate_row", "new_item", "duplicate_row"]);
  });

  it("near miss: one code under two brands is two things", async () => {
    await item(alice, "25C");
    await item(alice, "25C", { brand: "Miyuki" });
    expect(
      await outcomes(alice, [
        ["25C", 1, "TOHO"],
        ["25C", 1, "Miyuki"],
      ]),
    ).toEqual(["item", "item"]);
  });

  it("a row that cannot be applied does not count as the first", async () => {
    await item(alice, "25C");
    expect(
      await outcomes(alice, [
        ["25C", -1],
        ["25C", "pack"],
        ["25C", 1],
        ["25C", 1],
      ]),
    ).toEqual(["bad_quantity", "bad_quantity", "item", "duplicate_row"]);
  });
});

describe("archived", () => {
  it("decision 13: a matched Item that is archived is unmatched, and stays archived", async () => {
    const found = await item(alice, "25C");
    await alice.inv.items.setArchived(found.id, true);
    expect(
      await outcomes(alice, [
        ["25C", 1],
        ["25C", 1],
      ]),
    ).toEqual(["archived", "archived"]);
    expect((await alice.inv.items.get(found.id))!.archivedAt).not.toBeNull();
  });

  it("decision 13: an archived Item is never replaced by a new Item from a Bead of the same code", async () => {
    const found = await item(alice, "25C");
    await alice.inv.items.setArchived(found.id, true);
    await bead(alice, "25C");
    expect(await outcomes(alice, [["25C", 1]])).toEqual(["archived"]);
  });

  it("decision 13: a Bead whose Item is archived is unmatched too", async () => {
    const stock = await item(alice, "SHOP-9");
    const linked = await bead(alice, "25C");
    await alice.inv.beads.linkItem(linked.id, stock.id);
    await alice.inv.items.setArchived(stock.id, true);
    expect(await outcomes(alice, [["25C", 1]])).toEqual(["archived"]);
  });
});

describe("the preview as a whole", () => {
  it("decision 16: counts what would be written, what would not change and what is unmatched", async () => {
    await item(alice, "25C", { quantity: 3 });
    await item(alice, "26C", { quantity: 3 });
    await bead(alice, "27C");
    const rows: StockImportInput["rows"] = [
      ["25C", 3],
      ["26C", 4],
      ["27C", 1],
      ["NOPE", 1],
      ["26C", 9],
    ];
    expect((await preview(alice, rows, { mode: "set" })).counts).toEqual({ matched: 3, newItems: 1, noChange: 1, unmatched: 2 });
  });

  it("decision 6: refuses more than 5 000 rows, and a body that is not rows", async () => {
    const rows = (n: number): StockImportInput["rows"] => Array.from({ length: n }, (_, i) => [`C${i}`, 1]);
    expect((await preview(alice, rows(5000))).counts.unmatched).toBe(5000);
    await expect(preview(alice, rows(5001))).rejects.toMatchObject({ code: "invalid" });
    for (const raw of [
      {},
      { mode: "add" },
      { mode: "replace", rows: [] },
      { mode: "add", rows: [["A"]] },
      { mode: "add", rows: [["A", "5"]] },
    ])
      await expect(alice.inv.stockImport.preview(raw)).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("ambiguous: a code under two brands", () => {
  it("decision 15: with no brand it is ambiguous, whether the brands are on Items, Beads or one of each", async () => {
    await item(alice, "I-I");
    await item(alice, "I-I", { brand: "Miyuki" });
    await bead(alice, "B-B");
    await bead(alice, "B-B", { brand: "Miyuki" });
    await item(alice, "I-B");
    await bead(alice, "I-B", { brand: "Miyuki" });
    expect(
      await outcomes(alice, [
        ["I-I", 1],
        ["B-B", 1],
        ["I-B", 1],
      ]),
    ).toEqual(["ambiguous", "ambiguous", "ambiguous"]);
  });

  it("the import's brand, or the row's own, picks one; a brand that does not have the code finds nothing", async () => {
    const toho = await item(alice, "25C");
    const miyuki = await item(alice, "25C", { brand: "Miyuki" });
    expect((await preview(alice, [["25C", 1]], { brand: "miyuki" })).rows[0]).toMatchObject({ itemId: miyuki.id });
    expect((await preview(alice, [["25C", 1, "TOHO"]], { brand: "Miyuki" })).rows[0]).toMatchObject({ itemId: toho.id });
    expect(await outcomes(alice, [["25C", 1]], { brand: "Preciosa" })).toEqual(["not_in_catalog"]);
  });

  it("a row of a brand column with an empty brand matches across brands, whatever the import says", async () => {
    await item(alice, "25C");
    expect(await outcomes(alice, [["25C", 1, ""]], { brand: "Miyuki" })).toEqual(["item"]);
  });

  it("near miss: one brand written two ways, on a Bead and on its Item, is one brand", async () => {
    await bead(alice, "25C", { brand: "TOHO" });
    await item(alice, "25C", { brand: "Toho " });
    expect(await outcomes(alice, [["25C", 1]])).toEqual(["item"]);
  });

  it("another user's brands do not make a code ambiguous", async () => {
    await item(alice, "25C");
    await item(bob, "25C", { brand: "Miyuki" });
    expect(await outcomes(alice, [["25C", 1]])).toEqual(["item"]);
  });

  it("two Items under one code, one of them with no brand, are not guessed between", async () => {
    await item(alice, "25C", { brand: null });
    await item(alice, "25C");
    expect(await outcomes(alice, [["25C", 1]])).toEqual(["ambiguous"]);
    expect(await outcomes(alice, [["25C", 1]], { brand: "TOHO" })).toEqual(["item"]);
  });
});
