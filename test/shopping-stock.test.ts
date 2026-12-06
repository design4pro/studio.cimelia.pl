/**
 * Phase 4 spec #26, ticket #37, seam A: `shopping.addBoughtToStock` through `inventory(db, userId)` on D1 (ADR 0002).
 * One D1 batch: the item write and a `purchase` movement, both guarded by the list row, then the row delete.
 * Every test that touches user data has a second user who must not see or change the first user's rows.
 */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { bead as beadTable, shoppingItem } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { images, storeImage } from "~/server/images";
import { db, makeBead, makeUser, type U } from "./design-materials-fixtures";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

/** Stores a photo for the user and sets it on the bead (set directly, as test/beads.test.ts does). */
async function giveBeadAPhoto(u: U, beadId: string) {
  const key = await storeImage(u.id, PNG.slice());
  await db.update(beadTable).set({ imageKey: key }).where(eq(beadTable.id, beadId));
  return key;
}

/** Puts `quantity` of a catalog bead on the list directly, like #36 did: a row to buy, ticked bought. */
async function listRow(u: U, beadId: string, quantity: number, unit: "g" | "pcs" = "g") {
  const [row] = await db.insert(shoppingItem).values({ userId: u.id, beadId, quantity, unit, boughtAt: new Date() }).returning();
  return row;
}

describe("shopping.addBoughtToStock: a linked item", () => {
  it("adds the list quantity to the item, writes a purchase movement and takes the row off the list", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TS-01", item: { quantity: 1.5 } });
    const row = await listRow(alice, bead.id, 2.5);

    const result = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(result.created).toBe(false);
    expect(result.item).toMatchObject({ id: itemId, quantity: 4, unit: "g" });
    const [latest] = await alice.inv.items.movements(itemId!);
    expect(latest).toMatchObject({ delta: 2.5, quantityAfter: 4, reason: "purchase" });
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("unarchives an archived item in the same step", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TS-02", item: { quantity: 0, archived: true } });
    const row = await listRow(alice, bead.id, 3);

    const { item } = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(item).toMatchObject({ id: itemId, quantity: 3, archivedAt: null });
    expect((await alice.inv.items.get(itemId!))?.archivedAt).toBeNull();
  });

  it("keeps the sum exact when amounts have decimals", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TS-03", item: { quantity: 0.1 } });
    const row = await listRow(alice, bead.id, 0.2);

    await alice.inv.shopping.addBoughtToStock(row.id);

    expect((await alice.inv.items.get(itemId!))?.quantity).toBe(0.3);
  });

  it("adds once when the button is tapped twice: the second call is not_found", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TS-04", item: { quantity: 1 } });
    const row = await listRow(alice, bead.id, 2);

    const results = await Promise.allSettled([alice.inv.shopping.addBoughtToStock(row.id), alice.inv.shopping.addBoughtToStock(row.id)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected");
    expect(lost).toMatchObject({ reason: expect.objectContaining({ code: "not_found" }) });
    expect((await alice.inv.items.get(itemId!))?.quantity).toBe(3);
    const purchases = (await alice.inv.items.movements(itemId!)).filter((m) => m.delta === 2);
    expect(purchases).toHaveLength(1);
  });

  it("refuses an unknown row with not_found", async () => {
    await expect(alice.inv.shopping.addBoughtToStock("nope")).rejects.toMatchObject({ code: "not_found" });
  });
});

/** A catalog bead (TOHO, `code`) and an unlinked stock item with the given brand and code, the shape of a bead bought before. */
async function unlinkedItemFor(u: U, code: string, itemCode: string, itemBrand = "TOHO", quantity = 2) {
  const { bead } = await makeBead(u, { code });
  const stock = await u.inv.items.create({ name: `Stock ${itemCode}`, brand: itemBrand, manufacturerCode: itemCode, unit: "g", quantity });
  // Creating either side links the pair when brand + code agree: unlink to start from "bought but never linked".
  await u.inv.beads.linkItem(bead.id, null);
  expect((await u.inv.items.get(stock.id))?.beadId).toBeNull();
  return { bead, stock };
}

describe("shopping.addBoughtToStock: an unlinked item with the same brand and code", () => {
  it("adds to that item and links it to the bead", async () => {
    const { bead, stock } = await unlinkedItemFor(alice, "TM-01", "TM-01");
    const row = await listRow(alice, bead.id, 3);

    const result = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(result.created).toBe(false);
    expect(result.item).toMatchObject({ id: stock.id, quantity: 5, beadId: bead.id });
    expect((await alice.inv.items.movements(stock.id))[0]).toMatchObject({ delta: 3, quantityAfter: 5, reason: "purchase" });
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("matches the code in any letter case, like the rest of the stock code", async () => {
    const { bead, stock } = await unlinkedItemFor(alice, "TM-02", "tm-02");
    const row = await listRow(alice, bead.id, 1);

    const result = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(result.item.id).toBe(stock.id);
  });

  it("is not another user's item with the same brand and code", async () => {
    const { bead } = await makeBead(alice, { code: "TM-03" });
    const theirs = await bob.inv.items.create({ name: "Bob's", brand: "TOHO", manufacturerCode: "TM-03", unit: "g", quantity: 9 });
    const row = await listRow(alice, bead.id, 1);

    const result = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(result.item.id).not.toBe(theirs.id);
    expect((await bob.inv.items.get(theirs.id))?.quantity).toBe(9);
    expect((await bob.inv.items.get(theirs.id))?.beadId).toBeNull();
  });
});

describe("shopping.addBoughtToStock: a bead with no stock item", () => {
  it("creates the item from the bead with the list quantity and a purchase movement", async () => {
    const { bead } = await makeBead(alice, { code: "TN-01", packageSize: 10 });
    const row = await listRow(alice, bead.id, 2.5);

    const result = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(result.created).toBe(true);
    expect(result.item).toMatchObject({
      userId: alice.id,
      beadId: bead.id,
      name: "Bead TN-01",
      brand: "TOHO",
      manufacturerCode: "TN-01",
      sizeLabel: "11/0",
      unit: "g",
      packageSize: 10,
      quantity: 2.5,
      archivedAt: null,
    });
    expect(await alice.inv.items.movements(result.item.id)).toMatchObject([{ delta: 2.5, quantityAfter: 2.5, reason: "purchase" }]);
    expect(await alice.inv.shopping.list()).toEqual([]);
    expect((await alice.inv.beads.get(bead.id))?.stock).toMatchObject({ itemId: result.item.id, quantity: 2.5 });
  });

  it("counts a pieces bead in pieces", async () => {
    const { bead } = await makeBead(alice, { code: "TN-02", unit: "pcs", bpg: null, sizeLabel: "4 mm" });
    const row = await listRow(alice, bead.id, 120, "pcs");

    const { item } = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(item).toMatchObject({ unit: "pcs", quantity: 120 });
  });

  it("does not take an item with the same code and another brand (a near miss), and leaves it alone", async () => {
    const { bead, stock } = await unlinkedItemFor(alice, "TN-03", "TN-03", "Miyuki", 4);
    const row = await listRow(alice, bead.id, 1);

    const { item, created } = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(created).toBe(true);
    expect(item.id).not.toBe(stock.id);
    expect(await alice.inv.items.get(stock.id)).toMatchObject({ quantity: 4, beadId: null });
  });

  it("does not take an item whose code only starts like the bead's (a near miss)", async () => {
    const { bead, stock } = await unlinkedItemFor(alice, "TN-04", "TN-044", "TOHO", 4);
    const row = await listRow(alice, bead.id, 1);

    const { item } = await alice.inv.shopping.addBoughtToStock(row.id);

    expect(item.id).not.toBe(stock.id);
    expect(await alice.inv.items.get(stock.id)).toMatchObject({ quantity: 4, beadId: null });
  });

  it("refuses with duplicate when an item with the bead's brand and code is linked to another bead", async () => {
    const other = await makeBead(alice, { code: "TN-05", item: { quantity: 1 } });
    const { bead } = await makeBead(alice, { code: "TN-06" });
    await alice.inv.items.update(other.itemId!, { manufacturerCode: "TN-06", brand: "TOHO" });
    const row = await listRow(alice, bead.id, 1);

    await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject({ code: "duplicate" });

    expect(await alice.inv.shopping.list()).toHaveLength(1);
    expect((await alice.inv.items.get(other.itemId!))?.quantity).toBe(1);
  });
});

describe("shopping.addBoughtToStock: a unit mismatch", () => {
  /** Refused as invalid on `unit`, with the row, the stock and the movements as they were. */
  async function expectRefused(u: U, rowId: string, itemId: string | null, quantity: number | null) {
    await expect(u.inv.shopping.addBoughtToStock(rowId)).rejects.toMatchObject({ code: "invalid", field: "unit" });
    expect(await u.inv.shopping.list()).toHaveLength(1);
    if (itemId) {
      expect((await u.inv.items.get(itemId))?.quantity).toBe(quantity);
      expect(await u.inv.items.movements(itemId)).toHaveLength(1); // the item's starting purchase
    }
  }

  it("refuses grams on a pieces item", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TU-01", item: { unit: "pcs", quantity: 50 } });
    await expectRefused(alice, (await listRow(alice, bead.id, 2, "g")).id, itemId, 50);
  });

  it("refuses pieces on a gram item", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TU-02", item: { unit: "g", quantity: 5 } });
    await expectRefused(alice, (await listRow(alice, bead.id, 20, "pcs")).id, itemId, 5);
  });

  it("refuses an item counted in neither (a spool)", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TU-03", item: { unit: "spool", quantity: 2 } });
    await expectRefused(alice, (await listRow(alice, bead.id, 2, "g")).id, itemId, 2);
  });

  it("refuses an unlinked item of the same brand and code in the other unit, and does not link it", async () => {
    const { bead, stock } = await unlinkedItemFor(alice, "TU-04", "TU-04");
    await alice.inv.items.update(stock.id, { unit: "pcs" });
    const row = await listRow(alice, bead.id, 2, "g");

    await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject({ code: "invalid", field: "unit" });

    expect(await alice.inv.items.get(stock.id)).toMatchObject({ beadId: null, quantity: 2 });
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("refuses a new item when the bead's unit is no longer the row's", async () => {
    const { bead } = await makeBead(alice, { code: "TU-05" });
    const row = await listRow(alice, bead.id, 2, "pcs");

    await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject({ code: "invalid", field: "unit" });

    expect(await alice.inv.shopping.list()).toHaveLength(1);
    expect((await alice.inv.beads.get(bead.id))?.stock).toBeNull();
  });
});

describe("shopping.addBoughtToStock: one batch", () => {
  /** A trigger that aborts the row delete, the last statement of the batch: everything before it must roll back. */
  async function withFailingDelete<T>(u: U, fn: () => Promise<T>) {
    expect(u.id).toMatch(/^[A-Za-z0-9_-]+$/); // pasted into the trigger below
    const trigger = `ts_${crypto.randomUUID().replace(/-/g, "")}`;
    await env.DB.prepare(
      `CREATE TRIGGER ${trigger} BEFORE DELETE ON shopping_item WHEN OLD.user_id = '${u.id}' BEGIN SELECT RAISE(ABORT, 'ts forced failure'); END`,
    ).run();
    try {
      return await fn();
    } finally {
      await env.DB.prepare(`DROP TRIGGER ${trigger}`).run();
    }
  }

  it("leaves no partial add on a linked item when the row delete fails", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TB-01", item: { quantity: 1, archived: true } });
    const row = await listRow(alice, bead.id, 2);

    await withFailingDelete(alice, async () => {
      await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toThrow(/ts forced failure/);
    });

    expect(await alice.inv.items.get(itemId!)).toMatchObject({ quantity: 1 });
    expect((await alice.inv.items.get(itemId!))?.archivedAt).not.toBeNull();
    expect(await alice.inv.items.movements(itemId!)).toHaveLength(1);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("creates no item and links no item when the row delete fails", async () => {
    const { bead } = await makeBead(alice, { code: "TB-02" });
    const row = await listRow(alice, bead.id, 2);

    await withFailingDelete(alice, async () => {
      await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toThrow(/ts forced failure/);
    });

    expect((await alice.inv.beads.get(bead.id))?.stock).toBeNull();
    expect((await alice.inv.items.search({ q: "TB-02", limit: 50, offset: 0 } as never)).total).toBe(0);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("leaves an unlinked match unlinked and unchanged when the row delete fails", async () => {
    const { bead, stock } = await unlinkedItemFor(alice, "TB-05", "TB-05");
    const row = await listRow(alice, bead.id, 3);

    await withFailingDelete(alice, async () => {
      await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toThrow(/ts forced failure/);
    });

    expect(await alice.inv.items.get(stock.id)).toMatchObject({ beadId: null, quantity: 2 });
    expect(await alice.inv.items.movements(stock.id)).toHaveLength(1);
  });
});

describe("shopping.addBoughtToStock: races", () => {
  it("creates one item and adds once when a new item's button is tapped twice", async () => {
    const { bead } = await makeBead(alice, { code: "TR-01" });
    const row = await listRow(alice, bead.id, 4);

    const results = await Promise.allSettled([alice.inv.shopping.addBoughtToStock(row.id), alice.inv.shopping.addBoughtToStock(row.id)]);

    const won = results.filter((r) => r.status === "fulfilled");
    expect(won).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: expect.objectContaining({ code: "not_found" }) });
    const stock = (await alice.inv.beads.get(bead.id))?.stock;
    expect(stock?.quantity).toBe(4);
    expect(await alice.inv.items.movements(stock!.itemId)).toHaveLength(1);
  });

  it("falls back to the item that appeared after the read, adds to it once and drops its own photo copy", async () => {
    const { bead } = await makeBead(alice, { code: "TR-02" });
    await giveBeadAPhoto(alice, bead.id);
    const row = await listRow(alice, bead.id, 4);
    // The photo copy sits between the read and the batch: the other add lands exactly there.
    const copies: string[] = [];
    const racing = inventory(db, alice.id, {
      images: {
        ...images(alice.id),
        copy: async (key) => {
          if (copies.length === 0) await alice.inv.beads.addToStock(bead.id, { quantity: 10 });
          const copy = await images(alice.id).copy(key);
          copies.push(copy);
          return copy;
        },
      },
    });

    const result = await racing.shopping.addBoughtToStock(row.id);

    expect(result).toMatchObject({ created: false, item: { quantity: 14 } });
    const movements = await alice.inv.items.movements(result.item.id);
    expect(movements.filter((m) => m.delta === 4)).toHaveLength(1);
    expect(await alice.inv.shopping.list()).toEqual([]);
    expect(copies).toHaveLength(1); // the first try copied; the second found the item and copied nothing
    expect(await env.IMAGES.get(copies[0])).toBeNull();
  });

  it("copies the bead's photo for a new item, and drops the copy of the call that lost", async () => {
    const { bead } = await makeBead(alice, { code: "TR-04" });
    const photo = await giveBeadAPhoto(alice, bead.id);
    const row = await listRow(alice, bead.id, 4);
    const copies: string[] = [];
    const counting = inventory(db, alice.id, {
      images: {
        ...images(alice.id),
        copy: async (key) => {
          const copy = await images(alice.id).copy(key);
          copies.push(copy);
          return copy;
        },
      },
    });

    const results = await Promise.allSettled([counting.shopping.addBoughtToStock(row.id), counting.shopping.addBoughtToStock(row.id)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const winner = (await alice.inv.beads.get(bead.id))!.stock!;
    const kept = (await alice.inv.items.get(winner.itemId))!.imageKey;
    expect(kept).not.toBe(photo);
    expect(copies).toContain(kept);
    expect(await env.IMAGES.get(kept!)).not.toBeNull();
    for (const copy of copies.filter((c) => c !== kept)) expect(await env.IMAGES.get(copy)).toBeNull();
    expect(await env.IMAGES.get(photo)).not.toBeNull(); // the bead keeps its own
  });

  it("adds either the old or the new amount, never a mix, when the amount is edited during the add", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-03", item: { quantity: 1 } });
    const row = await listRow(alice, bead.id, 2);

    const [added] = await Promise.allSettled([
      alice.inv.shopping.addBoughtToStock(row.id),
      alice.inv.shopping.update(row.id, { quantity: 7 }),
    ]);

    const stock = (await alice.inv.items.get(itemId!))!;
    const movements = await alice.inv.items.movements(itemId!);
    if (added.status === "fulfilled") {
      expect([3, 8]).toContain(stock.quantity);
      expect(movements.reduce((sum, m) => sum + m.delta, 0)).toBe(stock.quantity);
      expect(await alice.inv.shopping.list()).toEqual([]);
    } else {
      expect(added.reason).toMatchObject({ code: expect.stringMatching(/^(conflict|not_found)$/) });
      expect(stock.quantity).toBe(1);
      expect(movements).toHaveLength(1);
    }
  });
});

describe("shopping.addBoughtToStock: another user", () => {
  it("never reaches another user's row, and leaves their stock and list as they were", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TS-05", item: { quantity: 1 } });
    const row = await listRow(alice, bead.id, 2);

    await expect(bob.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject({ code: "not_found" });

    expect((await alice.inv.items.get(itemId!))?.quantity).toBe(1);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
    expect(await alice.inv.items.movements(itemId!)).toHaveLength(1); // the item's own starting purchase
  });
});
