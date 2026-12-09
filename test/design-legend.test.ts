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
import { db, type Entry, makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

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

  it("story 30: the Start method is the saved one, else the stitch's default, else none", async () => {
    const red = { kind: "custom", hex: "#c0392b", label: "Red" } as const;
    const loom = await makeDesign(alice, [red], [10]);
    expect((await alice.inv.designs.legend(loom.id)).method).toBeNull(); // loom has no Start method

    const peyote = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Peyote", stitch: "peyote", bead: "round-11", cols: 4, rows: 4 }),
    );
    expect((await alice.inv.designs.legend(peyote.id)).method).toBe("rows-1-2");
    await alice.inv.designs.saveTracker(peyote.id, { method: "starter-strip" });
    expect((await alice.inv.designs.legend(peyote.id)).method).toBe("starter-strip");

    const brick = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Brick", stitch: "brick", bead: "round-11", cols: 4, rows: 4 }),
    );
    expect((await alice.inv.designs.legend(brick.id)).method).toBe("ladder");
    await alice.inv.designs.saveTracker(brick.id, { method: "two-row" });
    expect((await alice.inv.designs.legend(brick.id)).method).toBe("two-row");
  });

  it("story 30: a stored method the stitch does not have falls back to the default, like a foreign corner", async () => {
    const d = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Peyote", stitch: "peyote", bead: "round-11", cols: 4, rows: 4 }),
    );
    await db
      .update(design)
      .set({ trackerState: { corner: "bottom-left", method: "ladder", line: 0, bead: 0, done: "AA" } })
      .where(eq(design.id, d.id));
    const legend = await alice.inv.designs.legend(d.id);
    expect([legend.corner, legend.method]).toEqual(["bottom-left", "rows-1-2"]);
  });

  it("story 44: reading it writes nothing: no Progress appears, revision and updatedAt stay", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#c0392b", label: "Red" }], [10]);
    const before = await alice.inv.designs.get(d.id);

    await alice.inv.designs.legend(d.id);

    const after = await alice.inv.designs.get(d.id);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
    expect([after?.revision, after?.updatedAt]).toEqual([before?.revision, before?.updatedAt]);
  });

  it("decision D10: a 2-drop peyote reads its corners by the parity of the Stitch groups, not of the columns", async () => {
    const make = (drop: number) =>
      alice.inv.designs.create(
        designCreateSchema.parse({ name: `Peyote ${drop}`, stitch: "peyote", bead: "cyl-11", cols: 6, rows: 4, drop }),
      );
    const one = await make(1); // 6 columns: even, so bottom-left
    const two = await make(2); // 3 groups: odd, so top-left

    const printed = await alice.inv.designs.legend(two.id);
    expect(printed.design.drop).toBe(2);
    expect(printed.corner).toBe("top-left");
    expect((await alice.inv.designs.legend(one.id)).corner).toBe("bottom-left");

    // The tracker checks a corner against the same rules: bottom-left is a 1-drop corner here, not a 2-drop one.
    await alice.inv.designs.saveTracker(two.id, { corner: "top-right" });
    expect((await alice.inv.designs.legend(two.id)).corner).toBe("top-right");
    const refused = (await errorOf(alice.inv.designs.saveTracker(two.id, { corner: "bottom-left" }))) as InventoryError;
    expect([refused.code, refused.field]).toEqual(["invalid", "corner"]);
    await alice.inv.designs.saveTracker(one.id, { corner: "bottom-left" });
  });

  it("decision D10: user B never reads a 2-drop design's legend", async () => {
    const two = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Peyote 2", stitch: "peyote", bead: "cyl-11", cols: 6, rows: 4, drop: 2 }),
    );
    expect(((await errorOf(bob.inv.designs.legend(two.id))) as InventoryError).code).toBe("not_found");
    expect(((await errorOf(bob.inv.designs.saveTracker(two.id, { corner: "top-left" }))) as InventoryError).code).toBe("not_found");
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

/**
 * A saved design with a Current colourway and others over one grid: every Palette lists the entries at the same places,
 * and `counts[i]` cells hold the entry at place i.
 */
async function makeColorways(
  u: U,
  current: { name: string | null; entries: Entry[] },
  others: { name: string | null; entries: Entry[] }[],
  counts: number[],
) {
  const d = await makeDesign(u, current.entries, counts);
  const saved = (await u.inv.designs.get(d.id))!;
  await u.inv.designs.save(d.id, {
    revision: saved.revision,
    cols: saved.cols,
    rows: saved.rows,
    grid: saved.grid,
    mask: null,
    palette: current.entries.map((e, i) => ({ ...e, symbol: SYMBOLS[i] })),
    colorwayName: current.name,
    colorways: others.map((c) => ({ name: c.name, palette: c.entries })),
  } as never);
  return d;
}

const custom = (hex: string, label: string): Entry => ({ kind: "custom", hex, label });

describe("designs.legend: the Colourway asked for (spec #105, ticket #113)", () => {
  it("story 38: a name, trimmed and ignoring case, gives that Colourway's colours and grams", async () => {
    const { bead: blue } = await makeBead(alice, { code: "CW-01", bpg: 100 });
    const { bead: gold } = await makeBead(alice, { code: "CW-02", bpg: 50 });
    await alice.inv.beads.update(gold.id, { colorHex: "#d4af37" });
    const d = await makeColorways(
      alice,
      { name: "Blue", entries: [{ kind: "bead", beadId: blue.id }, custom("#000000", "Black")] },
      [{ name: "Żółta", entries: [{ kind: "bead", beadId: gold.id }, custom("#ffffff", "White")] }],
      [300, 100],
    );

    const printed = await alice.inv.designs.legend(d.id, "  żÓŁTA ");

    expect(printed.rows.map((r) => [r.symbol, r.code, r.label, r.colorHex, r.count])).toEqual([
      [SYMBOLS[0], "CW-02", "Bead CW-02", "#d4af37", 300],
      [SYMBOLS[1], null, "White", "#ffffff", 100],
    ]);
    // 300 beads at 50 per gram; the Current colourway's bead would give 3 g.
    expect(printed.rows[0].grams).toBe(6);
    expect(printed.design.palette.map((p) => [p.symbol, p.hex, p.code, p.beadsPerGram])).toEqual([
      [SYMBOLS[0], "#d4af37", "CW-02", 50],
      [SYMBOLS[1], "#ffffff", null, expect.any(Number)],
    ]);
  });

  /** "Blue" is current; "Żółta" and the unnamed one are not. Each has one colour, labelled so a read says which it got. */
  const three = () =>
    makeColorways(
      alice,
      { name: "Blue", entries: [custom("#0000ff", "in Blue")] },
      [
        { name: "Żółta", entries: [custom("#ffff00", "in Żółta")] },
        { name: null, entries: [custom("#808080", "in the unnamed one")] },
      ],
      [10],
    );
  const printedLabel = async (id: string, name?: string) => (await alice.inv.designs.legend(id, name)).rows[0].label;

  it("story 36: with no name it is the Current colourway", async () => {
    expect(await printedLabel((await three()).id)).toBe("in Blue");
  });

  it("A7: a name that matches no Colourway gives the Current colourway, near misses and the default label included", async () => {
    const d = await three();

    for (const name of ["Zolta", "Żółt", "Żółta 2", "Original", "nothing"]) {
      expect(await printedLabel(d.id, name), name).toBe("in Blue");
    }
  });

  it("ticket #113: an empty name is the unnamed Colourway, which has no other way to be asked for", async () => {
    const d = await three();

    expect(await printedLabel(d.id, "")).toBe("in the unnamed one");
  });

  it("ticket #113: an empty name with no unnamed Colourway among the others gives the Current colourway", async () => {
    const named = await makeColorways(
      alice,
      { name: "Blue", entries: [custom("#0000ff", "in Blue")] },
      [{ name: "Gold", entries: [custom("#d4af37", "in Gold")] }],
      [10],
    );
    const single = await makeDesign(alice, [custom("#c0392b", "Red")], [10]);

    expect(await printedLabel(named.id, "")).toBe("in Blue");
    expect(await printedLabel(single.id, "")).toBe("Red");
  });

  it("story 37: lists every Colourway with its swatches, and says which one it prints", async () => {
    const d = await three();

    const printed = await alice.inv.designs.legend(d.id, "żółta");

    expect(printed.colorwayName).toBe("Żółta");
    expect(printed.colorways).toHaveLength(3);
    expect(printed.colorways).toEqual(
      expect.arrayContaining([
        { name: "Blue", swatches: ["#0000ff"] },
        { name: "Żółta", swatches: ["#ffff00"] },
        { name: null, swatches: ["#808080"] },
      ]),
    );
    expect((await alice.inv.designs.legend(d.id)).colorwayName).toBe("Blue");
    expect((await alice.inv.designs.legend(d.id, "")).colorwayName).toBeNull();
  });

  it("story 37: a swatch is the Bead's colour today, in a Colourway that is not printed too", async () => {
    const { bead } = await makeBead(alice, { code: "CW-03" });
    const d = await makeColorways(
      alice,
      { name: "Red", entries: [custom("#c0392b", "Red")] },
      [{ name: "Blue", entries: [{ kind: "bead", beadId: bead.id }] }],
      [10],
    );
    await alice.inv.beads.update(bead.id, { colorHex: "#2980b9" });

    const { colorways } = await alice.inv.designs.legend(d.id);

    expect(colorways).toContainEqual({ name: "Blue", swatches: ["#2980b9"] });
  });

  it("story 38: more Beads with stock across the Colourways than D1 binds in one query still print", async () => {
    // Two Colourways of 52 Beads each, every Bead with a stock item: 104, over D1's 100 bound parameters.
    const beads = await Promise.all(Array.from({ length: 104 }, (_, i) => makeBead(alice, { code: `MANY-${i}`, item: { quantity: 1 } })));
    const entries = beads.map(({ bead }): Entry => ({ kind: "bead", beadId: bead.id }));
    const d = await makeColorways(
      alice,
      { name: "One", entries: entries.slice(0, 52) },
      [{ name: "Two", entries: entries.slice(52) }],
      Array.from({ length: 52 }, () => 1),
    );

    expect((await alice.inv.designs.legend(d.id, "Two")).rows).toHaveLength(52);
  }, 30_000);

  it("story 50: asking another user's design for a Colourway by name is not_found", async () => {
    const d = await three();

    expect(((await errorOf(bob.inv.designs.legend(d.id, "Żółta"))) as InventoryError).code).toBe("not_found");
  });
});
