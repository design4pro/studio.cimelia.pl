/**
 * Phase 4 spec #26, ticket #31, seam A: `designs.materials(id)` through `inventory(db, userId)` on D1.
 * Every test that reads user data has a second user who must not see the first user's rows.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { designDeduction, type DeductionLines } from "~/server/db/schema";
import { InventoryError } from "~/server/inventory";
import { db, loom, makeBead, makeDesign, makeUser, type BeadSpec, type U } from "./design-materials-fixtures";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("designs.materials: a colour with a gram item", () => {
  it("returns the bead, its count, approximate grams, the stock and the exact Shortfall", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-01", bpg: 100, item: { quantity: 1, packageSize: 10, price: 4 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    const { rows, deduction } = await alice.inv.designs.materials(d.id);

    expect(deduction).toBeNull();
    expect(rows).toEqual([
      {
        beadId: bead.id,
        code: "TR-01",
        label: "Bead TR-01",
        count: 250,
        grams: 2.5,
        item: { id: itemId, name: "Stock TR-01", archived: false },
        stock: 1,
        unit: "g",
        shortfall: { amount: 1.5, unit: "g", packs: 1, cost: { amount: 4, currency: "PLN" } },
        skipReason: null,
        need: 2.5,
        colorHex: "#9ca3af",
      },
    ]);
  });
});

describe("designs.materials: need and Shortfall by unit", () => {
  it("compares a pieces item with the count, and still shows approximate grams", async () => {
    const { bead } = await makeBead(alice, { code: "TR-02", bpg: 100, unit: "pcs", item: { unit: "pcs", quantity: 100 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    const [row] = (await alice.inv.designs.materials(d.id)).rows;

    expect(row).toMatchObject({ count: 250, grams: 2.5, stock: 100, unit: "pcs", skipReason: null });
    expect(row.shortfall).toEqual({ amount: 150, unit: "pcs", packs: null, cost: null });
  });

  it("does not need beads per gram for a pieces item", async () => {
    const { bead } = await makeBead(alice, {
      code: "TR-03",
      bpg: null,
      sizeLabel: "4 mm",
      unit: "pcs",
      item: { unit: "pcs", quantity: 100 },
    });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    const [row] = (await alice.inv.designs.materials(d.id)).rows;

    expect(row).toMatchObject({ grams: null, skipReason: null });
    expect(row.shortfall).toMatchObject({ amount: 150, unit: "pcs" });
  });

  it("has a Shortfall of 0 when the stock covers the need, and 0.1 g when it falls just short", async () => {
    const covered = await makeBead(alice, { code: "TR-04", bpg: 100, item: { quantity: 2.5, packageSize: 10, price: 4 } });
    const short = await makeBead(alice, { code: "TR-05", bpg: 100, item: { quantity: 2.4, packageSize: 10, price: 4 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: covered.bead.id },
        { kind: "bead", beadId: short.bead.id },
      ],
      [250, 250],
    );

    const [a, b] = (await alice.inv.designs.materials(d.id)).rows;

    expect(a.shortfall).toEqual({ amount: 0, unit: "g", packs: 0, cost: { amount: 0, currency: "PLN" } });
    expect(b.shortfall?.amount).toBe(0.1);
    expect(b.shortfall?.packs).toBe(1);
  });

  it("lists only colours with at least one bead, in palette order", async () => {
    const one = await makeBead(alice, { code: "TR-06", item: { quantity: 1 } });
    const unused = await makeBead(alice, { code: "TR-07", item: { quantity: 1 } });
    const three = await makeBead(alice, { code: "TR-08", item: { quantity: 1 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: one.bead.id },
        { kind: "bead", beadId: unused.bead.id },
        { kind: "bead", beadId: three.bead.id },
      ],
      [10, 0, 30],
    );

    const { rows } = await alice.inv.designs.materials(d.id);

    expect(rows.map((r) => [r.code, r.count])).toEqual([
      ["TR-06", 10],
      ["TR-08", 30],
    ]);
  });

  it("returns no rows for an empty design", async () => {
    const d = await alice.inv.designs.create(loom());
    expect((await alice.inv.designs.materials(d.id)).rows).toEqual([]);
  });
});

describe("designs.materials: skip reasons", () => {
  const rowOf = async (spec: BeadSpec, count = 250) => {
    const { bead } = await makeBead(alice, spec);
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [count]);
    return (await alice.inv.designs.materials(d.id)).rows[0];
  };

  it("no linked item: skipped, with the whole need as the Shortfall in the bead's unit and packs from the bead", async () => {
    const row = await rowOf({ code: "S-01", bpg: 100, packageSize: 10, price: 4 });
    expect(row).toMatchObject({ skipReason: "no_item", item: null, stock: null, unit: null, grams: 2.5 });
    expect(row.shortfall).toEqual({ amount: 2.5, unit: "g", packs: 1, cost: { amount: 4, currency: "PLN" } });
  });

  it("no linked item and no beads per gram on a gram bead: skipped, and there is no Shortfall to list", async () => {
    const row = await rowOf({ code: "S-02", bpg: null, sizeLabel: "4 mm" });
    expect(row).toMatchObject({ skipReason: "no_item", grams: null, shortfall: null });
  });

  it("a pieces bead with no item has the count as its Shortfall", async () => {
    const row = await rowOf({ code: "S-03", unit: "pcs", bpg: null, sizeLabel: "4 mm" });
    expect(row).toMatchObject({ skipReason: "no_item", shortfall: { amount: 250, unit: "pcs" } });
  });

  it("no beads per gram on a gram item: skipped, no Shortfall", async () => {
    const row = await rowOf({ code: "S-04", bpg: null, sizeLabel: "4 mm", item: { quantity: 10 } });
    expect(row).toMatchObject({ skipReason: "no_beads_per_gram", grams: null, stock: 10, unit: "g", shortfall: null });
  });

  it("a unit other than g or pcs: skipped, the Shortfall is in the bead's unit and the item's stock is not counted", async () => {
    const row = await rowOf({ code: "S-05", bpg: 100, item: { unit: "spool", quantity: 3 } });
    expect(row).toMatchObject({ skipReason: "unsupported_unit", stock: 3, unit: "spool" });
    expect(row.shortfall).toMatchObject({ amount: 2.5, unit: "g" });
  });

  it("an archived item: skipped, the Shortfall still compares with its stock", async () => {
    const row = await rowOf({ code: "S-06", bpg: 100, item: { quantity: 1, archived: true } });
    expect(row).toMatchObject({ skipReason: "archived_item", item: { archived: true } });
    expect(row.shortfall).toMatchObject({ amount: 1.5, unit: "g" });
  });

  it("near misses are not skipped: an active gram item with beads per gram, and a pieces item", async () => {
    expect((await rowOf({ code: "S-07", bpg: 100, item: { quantity: 1 } })).skipReason).toBeNull();
    expect((await rowOf({ code: "S-08", unit: "pcs", item: { unit: "pcs", quantity: 1 } })).skipReason).toBeNull();
  });

  it("a custom colour has no bead: skipped, grams from the design's own bead, no Shortfall", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#ff0000", label: "Red" }], [215]);

    const [row] = (await alice.inv.designs.materials(d.id)).rows;

    expect(row).toEqual({
      beadId: null,
      code: null,
      label: "Red",
      count: 215,
      grams: 2,
      item: null,
      stock: null,
      unit: null,
      shortfall: null,
      skipReason: "no_item",
      need: null,
      colorHex: "#ff0000",
    });
  });
});

describe("designs.materials: the swatch of each row", () => {
  it("gives each row the current hex of its own colour, whatever the empty palette entries between them", async () => {
    const { bead } = await makeBead(alice, { code: "H-01", bpg: 100 });
    await alice.inv.beads.update(bead.id, { colorHex: "#2980b9" });
    const d = await makeDesign(
      alice,
      [
        { kind: "custom", hex: "#00ff00", label: "Unused green" },
        { kind: "bead", beadId: bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [0, 300, 100],
    );

    const { rows } = await alice.inv.designs.materials(d.id);

    expect(rows.map((r) => [r.label, r.colorHex])).toEqual([
      ["Bead H-01", "#2980b9"],
      ["Red", "#c0392b"],
    ]);
  });
});

describe("designs.materials: how many colours a Deduction would subtract", () => {
  it("counts the colours with no skip reason and a need above zero, and not the skipped ones or a need that rounds to 0 g", async () => {
    const ok = await makeBead(alice, { code: "C-01", bpg: 100, item: { quantity: 10 } });
    const pcs = await makeBead(alice, { code: "C-02", unit: "pcs", bpg: null, sizeLabel: "4 mm", item: { unit: "pcs", quantity: 10 } });
    const archived = await makeBead(alice, { code: "C-03", bpg: 100, item: { quantity: 10, archived: true } });
    const bare = await makeBead(alice, { code: "C-04", bpg: 100 });
    const hair = await makeBead(alice, { code: "C-05", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: ok.bead.id },
        { kind: "bead", beadId: pcs.bead.id },
        { kind: "bead", beadId: archived.bead.id },
        { kind: "bead", beadId: bare.bead.id },
        { kind: "bead", beadId: hair.bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [100, 50, 100, 100, 4, 100], // C-05: 4 beads = 0.04 g, which rounds to 0.0 g
    );

    expect((await alice.inv.designs.materials(d.id)).subtractableCount).toBe(2);
  });

  it("is 0 for an empty design", async () => {
    const d = await alice.inv.designs.create(loom());
    expect((await alice.inv.designs.materials(d.id)).subtractableCount).toBe(0);
  });
});

describe("designs.materials: the Deduction", () => {
  /** The row `deductStock` writes (a later ticket), inserted directly: this seam only reads it. */
  async function deduct(u: U, designId: string, lines: DeductionLines, at = new Date("2026-03-04T10:00:00Z")) {
    await db.insert(designDeduction).values({ id: crypto.randomUUID(), userId: u.id, designId, createdAt: at, lines });
  }
  const line = (itemId: string, subtracted: number, short: number) => ({
    itemId,
    beadId: null,
    code: "TR-D",
    label: "Bead",
    unit: "g" as const,
    subtracted,
    short,
  });

  it("returns its date and lines, and says the counts still match", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "D-01", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    const lines = { items: [line(itemId!, 1, 1.5)], skipped: [] };
    await deduct(alice, d.id, lines);

    const { deduction } = await alice.inv.designs.materials(d.id);

    expect(deduction).toEqual({ createdAt: new Date("2026-03-04T10:00:00Z"), lines, differs: false });
  });

  it("says the counts differ when the palette changed after the Deduction", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "D-02", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [350]);
    // The Deduction took 2.5 g (1 subtracted, 1.5 short); the design now needs 3.5 g.
    await deduct(alice, d.id, { items: [line(itemId!, 1, 1.5)], skipped: [] });

    expect((await alice.inv.designs.materials(d.id)).deduction?.differs).toBe(true);
  });

  it("says the counts differ when a colour was added or its item can no longer be subtracted", async () => {
    const a = await makeBead(alice, { code: "D-03", bpg: 100, item: { quantity: 1 } });
    const b = await makeBead(alice, { code: "D-04", bpg: 100, item: { quantity: 1 } });
    const added = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: a.bead.id },
        { kind: "bead", beadId: b.bead.id },
      ],
      [250, 100],
    );
    await deduct(alice, added.id, { items: [line(a.itemId!, 1, 1.5)], skipped: [] });
    expect((await alice.inv.designs.materials(added.id)).deduction?.differs).toBe(true);

    const archived = await makeDesign(alice, [{ kind: "bead", beadId: a.bead.id }], [250], "Archived later");
    await deduct(alice, archived.id, { items: [line(a.itemId!, 1, 1.5)], skipped: [] });
    await alice.inv.items.setArchived(a.itemId!, true);
    expect((await alice.inv.designs.materials(archived.id)).deduction?.differs).toBe(true);
  });

  it("does not say the counts differ because the stock changed since, only the counts count", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "D-05", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await deduct(alice, d.id, { items: [line(itemId!, 1, 1.5)], skipped: [] });
    await alice.inv.items.adjustStock(itemId!, { delta: 20, reason: "purchase" });

    expect((await alice.inv.designs.materials(d.id)).deduction?.differs).toBe(false);
  });

  it("does not return a Deduction row that belongs to another user", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "D-06", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await deduct(bob, d.id, { items: [line(itemId!, 1, 1.5)], skipped: [] });

    expect((await alice.inv.designs.materials(d.id)).deduction).toBeNull();
  });
});

describe("designs.materials: one Bead in several Palette entries (spec #105 story 29)", () => {
  const ref = (beadId: string) => ({ kind: "bead" as const, beadId });

  it("spec #105 story 29: sums the need per Bead before comparing with stock, so one stock never covers two entries", async () => {
    // 3 g covers either entry (2.5 g, 1.5 g) alone, not both together.
    const x = await makeBead(alice, { code: "M-01", bpg: 100, item: { quantity: 3, packageSize: 10, price: 4 } });
    const y = await makeBead(alice, { code: "M-02", bpg: 100, item: { quantity: 3 } });
    const d = await makeDesign(alice, [ref(x.bead.id), ref(y.bead.id), ref(x.bead.id)], [250, 100, 150]);

    const { rows, subtractableCount } = await alice.inv.designs.materials(d.id);

    expect(rows.map((r) => [r.code, r.count])).toEqual([
      ["M-01", 400],
      ["M-02", 100],
    ]);
    expect(rows[0]).toMatchObject({ grams: 4, need: 4, stock: 3 });
    expect(rows[0].shortfall).toEqual({ amount: 1, unit: "g", packs: 1, cost: { amount: 4, currency: "PLN" } });
    expect(subtractableCount).toBe(2);
  });

  it("spec #105 story 29: grams come from the summed count, not from two rounded halves", async () => {
    const x = await makeBead(alice, { code: "M-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [ref(x.bead.id), ref(x.bead.id)], [14, 14]);

    // 28 beads are 0.3 g; 14 and 14 rounded apart would give 0.2 g.
    expect((await alice.inv.designs.materials(d.id)).rows).toMatchObject([{ count: 28, grams: 0.3, need: 0.3 }]);
  });

  it("spec #105 story 29: sums pieces too, and a Bead with no item has the whole summed need as its Shortfall", async () => {
    const pcs = await makeBead(alice, { code: "M-04", unit: "pcs", item: { unit: "pcs", quantity: 150 } });
    const bare = await makeBead(alice, { code: "M-05", bpg: 100 });
    const d = await makeDesign(alice, [ref(pcs.bead.id), ref(bare.bead.id), ref(pcs.bead.id), ref(bare.bead.id)], [100, 100, 100, 100]);

    const { rows } = await alice.inv.designs.materials(d.id);

    expect(rows).toHaveLength(2);
    expect(rows).toMatchObject([
      { code: "M-04", count: 200, shortfall: { amount: 50, unit: "pcs" } },
      { code: "M-05", count: 200, skipReason: "no_item", shortfall: { amount: 2, unit: "g" } },
    ]);
  });

  it("near miss: two Beads with the same code of other brands, and two custom colours that look alike, are not summed", async () => {
    const toho = await makeBead(alice, { code: "M-06" });
    const miyuki = await makeBead(alice, { code: "M-06", brand: "Miyuki" });
    const red = { kind: "custom" as const, hex: "#ff0000", label: "red" };
    const d = await makeDesign(alice, [ref(toho.bead.id), ref(miyuki.bead.id), red, red], [10, 20, 30, 40]);

    expect((await alice.inv.designs.materials(d.id)).rows.map((r) => [r.beadId, r.count])).toEqual([
      [toho.bead.id, 10],
      [miyuki.bead.id, 20],
      [null, 30],
      [null, 40],
    ]);
  });

  it("spec #105 story 31: a Deduction takes the summed need once, then does not differ", async () => {
    const x = await makeBead(alice, { code: "M-07", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [ref(x.bead.id), ref(x.bead.id)], [14, 14]);

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(lines.items).toHaveLength(1);
    expect(lines.items).toMatchObject([{ itemId: x.itemId, subtracted: 0.3, short: 0 }]);
    expect((await alice.inv.items.get(x.itemId!))?.quantity).toBe(9.7);
    expect((await alice.inv.designs.materials(d.id)).deduction?.differs).toBe(false);
  });
});

describe("designs.materials: scoped by userId", () => {
  it("another user's design id is not_found, and so is an unknown id", async () => {
    const { bead } = await makeBead(alice, { code: "U-01", item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [10]);

    const err = await bob.inv.designs.materials(d.id).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("not_found");
    const unknown = await alice.inv.designs.materials("nope").catch((e: unknown) => e);
    expect((unknown as InventoryError).code).toBe("not_found");
  });

  it("each user's rows use that user's own stock, even for the same brand and code", async () => {
    const mine = await makeBead(alice, { code: "U-02", item: { quantity: 1 } });
    const theirs = await makeBead(bob, { code: "U-02", item: { quantity: 500 } });
    const dAlice = await makeDesign(alice, [{ kind: "bead", beadId: mine.bead.id }], [250]);
    const dBob = await makeDesign(bob, [{ kind: "bead", beadId: theirs.bead.id }], [250]);

    const a = (await alice.inv.designs.materials(dAlice.id)).rows[0];
    const b = (await bob.inv.designs.materials(dBob.id)).rows[0];

    expect([a.stock, a.shortfall?.amount]).toEqual([1, 1.5]);
    expect([b.stock, b.shortfall?.amount]).toEqual([500, 0]);
  });
});
