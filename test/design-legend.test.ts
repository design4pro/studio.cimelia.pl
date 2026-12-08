/**
 * The Legend of the Print page (spec #42, ticket #44, seam A): `designs.legend` through `inventory(db, userId)`, on a
 * real local D1. The rows follow the materials rules, per Palette entry (test/design-materials.test.ts proves the count
 * and grams rules); what this proves is the part the printout adds: palette order, used colours only, the chart symbol, and
 * above all what is NOT there: stock, linked item, Shortfall and need (Q21, story 43). Plus the Start corner the
 * printed word chart is read from (Q9). Every test that reads user data has a second user who must not see it.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { SYMBOLS } from "~/lib/beading/palette";
import { designCreateSchema } from "~/lib/schemas";
import { bead as beadTable, design } from "~/server/db/schema";
import { InventoryError } from "~/server/inventory";
import { db, makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("designs.legend: the rows", () => {
  it("decision 21: lists the colours with at least one bead, in palette order, with symbol, code, name, count and grams", async () => {
    const { bead } = await makeBead(alice, { code: "TR-01", bpg: 100, item: { quantity: 1 } });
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

    const { rows } = await alice.inv.designs.legend(d.id);

    // The unused first colour is left out, and each remaining row keeps the symbol of its own palette entry (1 and 2).
    expect(rows.map((r) => [r.symbol, r.code, r.label, r.colorHex, r.count])).toEqual([
      [SYMBOLS[1], "TR-01", "Bead TR-01", "#2980b9", 300],
      [SYMBOLS[2], null, "Red", "#c0392b", 100],
    ]);
    expect(rows[0].grams).toBe(3);
  });

  it("spec #105: one Bead in two Palette entries keeps two Legend rows, each with its own symbol, count and grams", async () => {
    const { bead } = await makeBead(alice, { code: "TR-09", bpg: 100, item: { quantity: 1 } });
    const ref = { kind: "bead" as const, beadId: bead.id };
    const d = await makeDesign(alice, [ref, ref], [300, 100]);

    const { rows } = await alice.inv.designs.legend(d.id);

    expect(rows.map((r) => [r.symbol, r.code, r.count, r.grams])).toEqual([
      [SYMBOLS[0], "TR-09", 300, 3],
      [SYMBOLS[1], "TR-09", 100, 1],
    ]);
  });

  it("decision 21: grams are the materials rows' grams, so the printout and Bead Mode agree", async () => {
    const { bead } = await makeBead(alice, { code: "TR-02", bpg: 40, item: { quantity: 1 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [80, 50],
    );

    const { rows } = await alice.inv.designs.legend(d.id);
    const { rows: materials } = await alice.inv.designs.materials(d.id);

    expect(rows[0].grams).toBe(2);
    expect(rows.map((r) => r.grams)).toEqual(materials.map((m) => m.grams));
    // A custom colour has no bead: its grams come from the design's own bead size, so they are a number, not a guess of ours.
    expect(rows[1].grams).toBeGreaterThan(0);
  });

  it("decision 21: a design with no beads has no rows", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [0]);
    expect((await alice.inv.designs.legend(d.id)).rows).toEqual([]);
  });

  it("story 43: a row has no stock, item, Shortfall or need field, whatever the bead is linked to", async () => {
    // A bead with a stock item that is short, so every field the materials row would fill is filled.
    const { bead } = await makeBead(alice, {
      code: "TR-03",
      bpg: 100,
      packageSize: 10,
      price: 4,
      item: { quantity: 1, packageSize: 10, price: 4 },
    });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [500]);
    const [material] = (await alice.inv.designs.materials(d.id)).rows;
    expect(material.shortfall).not.toBeNull(); // the arrangement: this colour is short, and the materials row says so

    const result = await alice.inv.designs.legend(d.id);

    expect(Object.keys(result.rows[0]).sort()).toEqual(["code", "colorHex", "count", "grams", "label", "symbol"]);
    // Nothing of the stock item or the Shortfall hides in a nested value either.
    const text = JSON.stringify(result);
    expect(text).not.toContain("Stock TR-03");
    expect(text).not.toMatch(/shortfall|stock|need|skipReason|"item"/i);
  });

  it("decision 21: a Deduction on the design does not show in the rows", async () => {
    const { bead } = await makeBead(alice, { code: "TR-04", bpg: 100, item: { quantity: 5 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);
    const before = await alice.inv.designs.legend(d.id);

    await alice.inv.designs.deductStock(d.id);

    expect(await alice.inv.designs.legend(d.id)).toEqual(before);
  });
});

describe("designs.legend: the design and its print palette (one read)", () => {
  it("decision 1 (review): gives the design cut down to what the page prints, with beads per gram and length per colour", async () => {
    const { bead } = await makeBead(alice, { code: "TR-06", bpg: 100, item: { quantity: 1 } });
    await alice.inv.beads.update(bead.id, { colorHex: "#2980b9" });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [10, 5],
      "Print me",
    );

    const { design: printed } = await alice.inv.designs.legend(d.id);

    expect([printed.id, printed.name, printed.stitch, printed.cols, printed.rows, printed.beadSize, printed.beadShape]).toEqual([
      d.id,
      "Print me",
      "loom",
      10,
      50,
      "11/0",
      "round",
    ]);
    expect(printed.grid).toHaveLength(500);
    // A bead colour: the bead's own beads per gram and length, its code. A custom colour: the design's own bead size, no length, no code.
    expect(printed.palette[0]).toMatchObject({ symbol: SYMBOLS[0], hex: "#2980b9", label: "Bead TR-06", code: "TR-06", beadsPerGram: 100 });
    expect(printed.palette[0].lengthMm).toEqual(expect.any(Number));
    expect(printed.palette[1]).toMatchObject({ symbol: SYMBOLS[1], hex: "#c0392b", label: "Red", code: null, lengthMm: null });
    expect(printed.palette[1].beadsPerGram).toBeGreaterThan(0);
    expect(printed.palette[1].beadsPerGram).not.toBe(100);
  });

  it("decision 1 (review): the page's design holds nothing of stock, a linked item or the bead row", async () => {
    const { bead } = await makeBead(alice, {
      code: "TR-07",
      bpg: 100,
      packageSize: 10,
      price: 4,
      item: { quantity: 1, packageSize: 10, price: 4 },
    });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [500]);

    const text = JSON.stringify((await alice.inv.designs.legend(d.id)).design);

    expect(text).not.toContain(bead.id);
    expect(text).not.toMatch(/shortfall|stock|"need"|"item"|quantity|price/i);
  });

  it("decision 1 (review): a colour whose bead was deleted keeps its stored hex, label and code", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08", bpg: 100 });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [10]);
    await db.delete(beadTable).where(eq(beadTable.id, bead.id));

    const { design: printed, rows } = await alice.inv.designs.legend(d.id);

    expect(printed.palette[0]).toMatchObject({ code: "TR-08", label: "Bead TR-08", lengthMm: null });
    expect(printed.palette[0].beadsPerGram).toBeGreaterThan(0);
    expect(rows).toHaveLength(1);
  });

  it("story 45: user B never reads user A's design through it", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [10]);
    expect(((await errorOf(bob.inv.designs.legend(d.id))) as InventoryError).code).toBe("not_found");
  });
});

describe("designs.legend: the Start corner", () => {
  it("decision 9: with no saved Progress it is the stitch's first Start corner", async () => {
    const loom = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [10]);
    expect((await alice.inv.designs.legend(loom.id)).corner).toBe("top-left");

    // Brick's first corner is not the loom's: the default belongs to the stitch.
    const brick = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Brick", stitch: "brick", bead: "round-11", cols: 4, rows: 4 }),
    );
    expect((await alice.inv.designs.legend(brick.id)).corner).toBe("bottom-left");
  });

  it("decision 9: with saved Progress it is the corner the user started from", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [10]);
    await alice.inv.designs.saveTracker(d.id, { corner: "bottom-right" });

    expect((await alice.inv.designs.legend(d.id)).corner).toBe("bottom-right");
  });

  it("decision 9: a stored corner that is not a Start corner of this stitch falls back to the default", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [10]);
    // Arranged straight in the row: the service refuses to write this, so only old or damaged data can hold it.
    await db
      .update(design)
      .set({ trackerState: { corner: "middle" } })
      .where(eq(design.id, d.id));

    expect((await alice.inv.designs.legend(d.id)).corner).toBe("top-left");
  });

  it("story 44: reading it writes nothing: no Progress appears, revision and updatedAt stay", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [10]);
    const before = await alice.inv.designs.get(d.id);

    await alice.inv.designs.legend(d.id);

    const after = await alice.inv.designs.get(d.id);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
    expect([after?.revision, after?.updatedAt]).toEqual([before?.revision, before?.updatedAt]);
  });
});

describe("designs.legend: whose design", () => {
  it("story 45: another user's design id is not_found, and so is an unknown id", async () => {
    const { bead } = await makeBead(alice, { code: "TR-05", bpg: 100, item: { quantity: 5 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);

    const foreign = await errorOf(bob.inv.designs.legend(d.id));
    expect(foreign).toBeInstanceOf(InventoryError);
    expect((foreign as InventoryError).code).toBe("not_found");
    const unknown = await errorOf(alice.inv.designs.legend(crypto.randomUUID()));
    expect((unknown as InventoryError).code).toBe("not_found");

    // The owner still reads it: the refusal above was about whose it is.
    expect((await alice.inv.designs.legend(d.id)).rows).toHaveLength(1);
  });
});
