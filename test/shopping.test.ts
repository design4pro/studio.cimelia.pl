/**
 * Phase 4 spec #26, ticket #36, seam A: the shopping list service through `inventory(db, userId)` on D1
 * (`addShortfalls`, `list`, `update`, `setBought`, `remove`). ADR 0002: catalog beads only, one row per user and bead.
 * Every test that reads or writes user data has a second user who must not see or change the first user's rows.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_SHOPPING_QUANTITY } from "~/lib/schemas";
import { InventoryError } from "~/server/inventory";
import { makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("shopping.addShortfalls", () => {
  it("lists each short bead at its exact Shortfall, in the unit, with the packs as a hint", async () => {
    // 250 beads at 100 per gram need 2.5 g; 1 g in stock, packs of 10 g: short 1.5 g, 1 pack.
    const { bead } = await makeBead(alice, { code: "TR-01", bpg: 100, item: { quantity: 1, packageSize: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.added).toEqual([{ beadId: bead.id, label: "Bead TR-01", code: "TR-01", quantity: 1.5, unit: "g" }]);
    expect(result.notAdded).toEqual([]);
    const [row] = await alice.inv.shopping.list();
    expect(row).toMatchObject({
      beadId: bead.id,
      name: "Bead TR-01",
      code: "TR-01",
      quantity: 1.5,
      unit: "g",
      packs: 1,
      bought: false,
      sourceDesign: { id: d.id, name: "Loom cuff" },
    });
  });
});

describe("shopping.addShortfalls: one Bead in several Palette entries", () => {
  it("spec #105 story 30: sums the need per Bead, so the list gets one amount and the stock covers it once", async () => {
    // Two entries of 2.5 g each against 3 g: each alone is covered, together 2 g short.
    const { bead } = await makeBead(alice, { code: "TR-20", bpg: 100, item: { quantity: 3, packageSize: 10 } });
    const ref = { kind: "bead" as const, beadId: bead.id };
    const d = await makeDesign(alice, [ref, ref], [250, 250]);

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.added).toEqual([{ beadId: bead.id, label: "Bead TR-20", code: "TR-20", quantity: 2, unit: "g" }]);
    expect(result).toMatchObject({ notAdded: [], enough: 0, replaced: [] });
    expect(await alice.inv.shopping.list()).toMatchObject([{ beadId: bead.id, quantity: 2, unit: "g", packs: 1 }]);
    expect(await bob.inv.shopping.list()).toEqual([]);
  });
});

describe("shopping.addShortfalls: re-adding", () => {
  it("adds to the open quantity and makes the latest design the source", async () => {
    const { bead } = await makeBead(alice, { code: "TR-02", bpg: 100, item: { quantity: 1, packageSize: 10 } });
    const first = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "First cuff");
    const second = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [400], "Second cuff");

    await alice.inv.shopping.addShortfalls(first.id); // needs 2.5 g, 1 g in stock: short 1.5 g
    await alice.inv.shopping.addShortfalls(second.id); // needs 4 g: short 3 g

    const rows = await alice.inv.shopping.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ quantity: 4.5, sourceDesign: { id: second.id, name: "Second cuff" } });
  });

  it("reaches the same total when the same design is added twice", async () => {
    const { bead } = await makeBead(alice, { code: "TR-03", bpg: 100, item: { quantity: 1, packageSize: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    await alice.inv.shopping.addShortfalls(d.id);
    await alice.inv.shopping.addShortfalls(d.id);

    expect((await alice.inv.shopping.list()).map((r) => r.quantity)).toEqual([3]);
  });

  it("keeps the sum exact when amounts have decimals", async () => {
    const { bead } = await makeBead(alice, { code: "TR-04", bpg: 100, item: { quantity: 0 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [10]); // 0.1 g, three times: 0.1 + 0.1 + 0.1

    for (let i = 0; i < 3; i++) await alice.inv.shopping.addShortfalls(d.id);

    expect((await alice.inv.shopping.list())[0].quantity).toBe(0.3);
  });

  it("opens a bought row again, as there is more to buy", async () => {
    const { bead } = await makeBead(alice, { code: "TR-05", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.shopping.addShortfalls(d.id);
    const [row] = await alice.inv.shopping.list();
    await alice.inv.shopping.setBought(row.id, true);

    await alice.inv.shopping.addShortfalls(d.id);

    expect((await alice.inv.shopping.list())[0]).toMatchObject({ quantity: 3, bought: false });
  });

  it("replaces the amount when the row's unit differs from the new Shortfall's", async () => {
    // First short in grams (a gram item), then the item becomes a pieces item: 250 beads, 100 in stock.
    const { bead, itemId } = await makeBead(alice, { code: "TR-06", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.shopping.addShortfalls(d.id);
    await alice.inv.items.update(itemId!, { unit: "pcs", quantity: 100 });

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect((await alice.inv.shopping.list())[0]).toMatchObject({ quantity: 150, unit: "pcs" });
    // What the list lost is reported: the old amount and unit, and what replaced it.
    expect(result.replaced).toEqual([
      { beadId: bead.id, label: "Bead TR-06", code: "TR-06", was: { quantity: 1.5, unit: "g" }, now: { quantity: 150, unit: "pcs" } },
    ]);
  });

  it("reports nothing replaced when a bead is new on the list or its unit is the same (near miss)", async () => {
    const { bead } = await makeBead(alice, { code: "TR-06b", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    expect((await alice.inv.shopping.addShortfalls(d.id)).replaced).toEqual([]);
    expect((await alice.inv.shopping.addShortfalls(d.id)).replaced).toEqual([]);
  });

  it("adds both amounts when two requests race for the same bead", async () => {
    const { bead } = await makeBead(alice, { code: "TR-07", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    await Promise.all([alice.inv.shopping.addShortfalls(d.id), alice.inv.shopping.addShortfalls(d.id)]);

    expect((await alice.inv.shopping.list()).map((r) => r.quantity)).toEqual([3]);
  });
});

describe("shopping.addShortfalls: the cap on a row", () => {
  it("stops at the most a row may ask for, and the row can still be changed", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]); // short 1.5 g
    await alice.inv.shopping.addShortfalls(d.id);
    const [row] = await alice.inv.shopping.list();
    await alice.inv.shopping.update(row.id, { quantity: MAX_SHOPPING_QUANTITY - 1 });

    await alice.inv.shopping.addShortfalls(d.id); // 999 999 + 1.5 is past the cap

    expect((await alice.inv.shopping.list()).map((r) => r.quantity)).toEqual([MAX_SHOPPING_QUANTITY]);
    expect((await alice.inv.shopping.update(row.id, { quantity: 2 })).quantity).toBe(2);
  });

  it("near miss: an amount that lands exactly on the cap is kept as it is", async () => {
    const { bead } = await makeBead(alice, { code: "TR-09", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]); // short 1.5 g
    await alice.inv.shopping.addShortfalls(d.id);
    const [row] = await alice.inv.shopping.list();
    await alice.inv.shopping.update(row.id, { quantity: MAX_SHOPPING_QUANTITY - 1.5 });

    await alice.inv.shopping.addShortfalls(d.id);

    expect((await alice.inv.shopping.list()).map((r) => r.quantity)).toEqual([MAX_SHOPPING_QUANTITY]);
  });
});

describe("shopping.addShortfalls: what is not added", () => {
  it("returns a custom colour as not added, and adds only the catalog bead", async () => {
    const { bead } = await makeBead(alice, { code: "TR-10", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [250, 100],
    );

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.notAdded).toEqual([{ label: "Red", code: null, reason: "custom" }]);
    expect(result.added.map((a) => a.beadId)).toEqual([bead.id]);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("returns a gram bead with no beads per gram and no item as not added, with the reason", async () => {
    const { bead } = await makeBead(alice, { code: "TR-11", bpg: null, sizeLabel: "4 mm" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.added).toEqual([]);
    expect(result.notAdded).toEqual([{ label: "Bead TR-11", code: "TR-11", reason: "no_beads_per_gram" }]);
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("lists a pieces bead with no beads per gram, as it is counted in pieces", async () => {
    const { bead } = await makeBead(alice, { code: "TR-12", bpg: null, sizeLabel: "4 mm", unit: "pcs" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.added).toMatchObject([{ beadId: bead.id, quantity: 100, unit: "pcs" }]);
  });

  it("adds nothing for a colour the stock covers, and a colour 0.1 g short is added", async () => {
    const covered = await makeBead(alice, { code: "TR-13", bpg: 100, item: { quantity: 2.5 } });
    const short = await makeBead(alice, { code: "TR-14", bpg: 100, item: { quantity: 2.4 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: covered.bead.id },
        { kind: "bead", beadId: short.bead.id },
      ],
      [250, 250],
    );

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.enough).toBe(1);
    expect(result.added).toMatchObject([{ beadId: short.bead.id, quantity: 0.1 }]);
  });

  it("adds a bead whose item is archived, the item's stock not counting", async () => {
    const { bead } = await makeBead(alice, { code: "TR-15", bpg: 100, item: { quantity: 1, archived: true } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    const result = await alice.inv.shopping.addShortfalls(d.id);

    expect(result.added).toMatchObject([{ quantity: 1.5, unit: "g" }]);
  });

  it("adds a full palette, past one insert's share of D1's 100 bound parameters", async () => {
    const beads = [];
    for (let i = 0; i < 23; i++) beads.push((await makeBead(alice, { code: `FULL-${i}`, bpg: 100, item: { quantity: 0 } })).bead);
    const d = await makeDesign(
      alice,
      beads.map((b) => ({ kind: "bead" as const, beadId: b.id })),
      beads.map(() => 20),
    );

    const result = await alice.inv.shopping.addShortfalls(d.id);
    await alice.inv.shopping.addShortfalls(d.id); // every row hits the conflict path as well

    expect(result.added).toHaveLength(23);
    const rows = await alice.inv.shopping.list();
    expect(rows).toHaveLength(23);
    expect(rows.every((r) => r.quantity === 0.4)).toBe(true);
  });

  it("adds a design with no beads as nothing", async () => {
    const d = await makeDesign(alice, [], []);
    expect(await alice.inv.shopping.addShortfalls(d.id)).toEqual({ added: [], notAdded: [], enough: 0, replaced: [] });
  });
});

/** One bead on Alice's list, short 1.5 g (250 beads at 100 per gram, 1 g in stock). */
async function listedBead(code = "TR-20", user: U = alice) {
  const { bead } = await makeBead(user, { code, bpg: 100, item: { quantity: 1, packageSize: 10 } });
  const design = await makeDesign(user, [{ kind: "bead", beadId: bead.id }], [250]);
  await user.inv.shopping.addShortfalls(design.id);
  const row = (await user.inv.shopping.list()).find((r) => r.beadId === bead.id)!;
  return { bead, design, row };
}

describe("shopping: another user's data", () => {
  it("shows a second user nothing, and adds nothing to their list for a design that is not theirs", async () => {
    const { design } = await listedBead();

    expect(await bob.inv.shopping.list()).toEqual([]);
    await expect(bob.inv.shopping.addShortfalls(design.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await bob.inv.shopping.list()).toEqual([]);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("refuses a second user's update, tick and remove as not found, and leaves the row as it was", async () => {
    const { row } = await listedBead();

    await expect(bob.inv.shopping.update(row.id, { quantity: 99 })).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.inv.shopping.setBought(row.id, true)).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.inv.shopping.remove(row.id)).rejects.toMatchObject({ code: "not_found" });

    expect(await alice.inv.shopping.list()).toMatchObject([{ id: row.id, quantity: 1.5, bought: false }]);
  });

  it("keeps each user's row for the same brand and code apart", async () => {
    await listedBead("TR-21", alice);
    await listedBead("TR-21", bob);

    await alice.inv.shopping.update((await alice.inv.shopping.list())[0].id, { quantity: 7 });

    expect((await bob.inv.shopping.list()).map((r) => r.quantity)).toEqual([1.5]);
  });
});

describe("shopping.update", () => {
  it("changes the quantity and keeps the unit and the tick", async () => {
    const { row } = await listedBead();
    await alice.inv.shopping.setBought(row.id, true);

    const state = await alice.inv.shopping.update(row.id, { quantity: 4 });

    expect(state).toEqual({ id: row.id, quantity: 4, unit: "g", bought: true });
  });

  it("stores at most 3 decimals", async () => {
    const { row } = await listedBead();
    expect((await alice.inv.shopping.update(row.id, { quantity: 1.23456 })).quantity).toBe(1.235);
  });

  it("refuses 0, a negative, a huge or a non-number quantity, and a fraction of a piece", async () => {
    const { row } = await listedBead();
    for (const quantity of [0, -1, 0.0004, 1_000_001, Number.NaN, "3"]) {
      await expect(alice.inv.shopping.update(row.id, { quantity } as never), String(quantity)).rejects.toMatchObject({
        code: "invalid",
        field: "quantity",
      });
    }
    // Near misses: the smallest amount and the largest amount are accepted.
    expect((await alice.inv.shopping.update(row.id, { quantity: 0.001 })).quantity).toBe(0.001);
    expect((await alice.inv.shopping.update(row.id, { quantity: 1_000_000 })).quantity).toBe(1_000_000);

    const { bead } = await makeBead(alice, { code: "TR-22", bpg: null, sizeLabel: "4 mm", unit: "pcs" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);
    await alice.inv.shopping.addShortfalls(d.id);
    const pieces = (await alice.inv.shopping.list()).find((r) => r.beadId === bead.id)!;
    await expect(alice.inv.shopping.update(pieces.id, { quantity: 2.5 })).rejects.toMatchObject({ code: "invalid", field: "quantity" });
    expect((await alice.inv.shopping.update(pieces.id, { quantity: 3 })).quantity).toBe(3);
  });

  it("does not let input change the bead, the unit or the owner", async () => {
    const { row } = await listedBead();
    const other = await makeBead(alice, { code: "TR-23", bpg: 100 });

    await alice.inv.shopping.update(row.id, { quantity: 2, beadId: other.bead.id, unit: "pcs", userId: bob.id } as never);

    expect(await alice.inv.shopping.list()).toMatchObject([{ id: row.id, beadId: row.beadId, unit: "g", quantity: 2 }]);
    expect(await bob.inv.shopping.list()).toEqual([]);
  });

  it("refuses an id that does not exist", async () => {
    await expect(alice.inv.shopping.update("nope", { quantity: 1 })).rejects.toBeInstanceOf(InventoryError);
  });
});

describe("shopping.setBought and remove", () => {
  it("ticks a row bought and takes the tick off again", async () => {
    const { row } = await listedBead();

    expect((await alice.inv.shopping.setBought(row.id, true)).bought).toBe(true);
    expect((await alice.inv.shopping.list())[0].bought).toBe(true);
    expect((await alice.inv.shopping.setBought(row.id, false)).bought).toBe(false);
    expect((await alice.inv.shopping.list())[0].bought).toBe(false);
  });

  it("lists open rows before bought ones, each by name", async () => {
    const a = await listedBead("TR-30");
    await listedBead("TR-31");
    await listedBead("TR-32");
    await alice.inv.shopping.setBought(a.row.id, true);

    const names = (await alice.inv.shopping.list()).map((r) => r.code);

    expect(names).toEqual(["TR-31", "TR-32", "TR-30"]);
  });

  it("removes a row, and a new Shortfall starts the row again", async () => {
    const { row, design } = await listedBead();

    await alice.inv.shopping.remove(row.id);
    expect(await alice.inv.shopping.list()).toEqual([]);
    await expect(alice.inv.shopping.remove(row.id)).rejects.toMatchObject({ code: "not_found" });

    await alice.inv.shopping.addShortfalls(design.id);
    expect((await alice.inv.shopping.list())[0].quantity).toBe(1.5);
  });
});

describe("shopping.list", () => {
  it("shows packs as a hint from the item's package size, else the bead's", async () => {
    const withItem = await listedBead("TR-40"); // item packs of 10 g, short 1.5 g: 1 pack
    const { bead } = await makeBead(alice, { code: "TR-41", bpg: 100, packageSize: 0.5 });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]); // no item: short 2.5 g, packs of 0.5 g
    await alice.inv.shopping.addShortfalls(d.id);

    const rows = await alice.inv.shopping.list();

    expect(rows.find((r) => r.id === withItem.row.id)?.packs).toBe(1);
    expect(rows.find((r) => r.beadId === bead.id)).toMatchObject({ quantity: 2.5, packs: 5 });
  });

  it("has no packs without a package size", async () => {
    const { bead } = await makeBead(alice, { code: "TR-42", bpg: 100 });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.shopping.addShortfalls(d.id);

    expect((await alice.inv.shopping.list())[0].packs).toBeNull();
  });

  it("keeps the row when its design is deleted, with no source design", async () => {
    const { design } = await listedBead();

    await alice.inv.designs.remove(design.id);

    expect(await alice.inv.shopping.list()).toMatchObject([{ quantity: 1.5, sourceDesign: null }]);
  });

  it("drops the row with its bead", async () => {
    const { bead, design } = await listedBead();
    await alice.inv.designs.remove(design.id);

    await alice.inv.beads.remove(bead.id);

    expect(await alice.inv.shopping.list()).toEqual([]);
  });
});
