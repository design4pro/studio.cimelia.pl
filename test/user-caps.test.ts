/**
 * Per-user count caps on Items, Beads, Stock movements and images (issue #229, parent #130). D1 and R2 integration in
 * workerd through `inventory(db, userId)`, with a small cap injected, as `maxDesignBytes` is for Designs.
 */
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserCap } from "~/lib/user-caps";
import { createDb } from "~/server/db/client";
import { shoppingItem, user } from "~/server/db/schema";
import type { ImportedProduct } from "~/server/import";
import { inventory } from "~/server/inventory";
import { saveImported } from "~/server/inventory/import-item";
import { loom, makeBead, makeDesign } from "./design-materials-fixtures";

const db = createDb(env.DB);

/** 1x1 transparent PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

/** What `importFromUrl` gives for a shop page, without the network. */
const product = (over: Partial<ImportedProduct> = {}): ImportedProduct => ({
  sourceUrl: "https://shop.example/cobalt",
  supplier: "shop.example",
  name: "Toho Round 8/0 Cobalt",
  sku: null,
  brand: "TOHO",
  series: null,
  manufacturerCode: "TR-08-8",
  sizeLabel: "8/0",
  sizeMm: null,
  holeMm: null,
  shape: null,
  material: null,
  colorName: null,
  colorFamily: null,
  finish: null,
  packageSize: 10,
  unit: "g",
  price: null,
  currency: "PLN",
  imageUrl: null,
  categoryPath: [],
  ...over,
});

async function makeUser(caps: Partial<Record<UserCap, number>> = {}) {
  const id = `caps-${crypto.randomUUID()}`;
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return { id, inv: inventory(db, id, { caps }), uncapped: inventory(db, id) };
}

const itemCount = async (u: Awaited<ReturnType<typeof makeUser>>) =>
  (await u.inv.items.search({ showArchived: true, limit: 1, offset: 0 })).total;

describe("Item cap", () => {
  it("takes the Item that reaches the cap and refuses the next one with `limit`", async () => {
    const alice = await makeUser({ items: 2 });
    await alice.inv.items.create({ name: "One" });
    await alice.inv.items.create({ name: "Two" });

    await expect(alice.inv.items.create({ name: "Three" })).rejects.toMatchObject({
      code: "limit",
      field: "items",
      message: "You can have at most 2 items, archived ones included.",
    });
    expect(await itemCount(alice)).toBe(2);
  });

  it("counts archived Items and only the caller's own", async () => {
    const alice = await makeUser({ items: 1 });
    const bob = await makeUser({ items: 1 });
    const one = await alice.inv.items.create({ name: "One" });
    await alice.inv.items.setArchived(one.id, true);

    await expect(alice.inv.items.create({ name: "Two" })).rejects.toMatchObject({ code: "limit" });
    // Alice's full inventory takes nothing from Bob's room.
    await expect(bob.inv.items.create({ name: "One" })).resolves.toBeTruthy();
  });

  it("lets a user already over the cap read, edit and archive what they have", async () => {
    const alice = await makeUser({ items: 1 });
    const one = await alice.uncapped.items.create({ name: "One" });
    await alice.uncapped.items.create({ name: "Two" });

    await expect(alice.inv.items.create({ name: "Three" })).rejects.toMatchObject({ code: "limit" });
    expect(await itemCount(alice)).toBe(2);
    await expect(alice.inv.items.update(one.id, { name: "Renamed" })).resolves.toMatchObject({ name: "Renamed" });
    await expect(alice.inv.items.setArchived(one.id, true)).resolves.toBeTruthy();
  });

  it("refuses a shop import that needs a new Item", async () => {
    const alice = await makeUser({ items: 1 });
    await alice.inv.items.create({ name: "One" });

    await expect(saveImported(alice.inv, alice.id, product({ imageUrl: null }))).rejects.toMatchObject({
      code: "limit",
      field: "items",
    });
    expect(await itemCount(alice)).toBe(1);
  });

  it("refuses Add to stock of a Bead with no Item", async () => {
    const alice = await makeUser({ items: 1 });
    await alice.inv.items.create({ name: "One" });
    const bead = await alice.inv.beads.create({ name: "Cobalt" });

    await expect(alice.inv.beads.addToStock(bead.id)).rejects.toMatchObject({ code: "limit", field: "items" });
    expect(await itemCount(alice)).toBe(1);
  });

  it("refuses a bought Shopping list row that needs a new Item, and keeps the row", async () => {
    const alice = await makeUser({ items: 1 });
    await alice.inv.items.create({ name: "One" });
    const bead = await alice.inv.beads.create({ name: "Cobalt" });
    await db.insert(shoppingItem).values({ userId: alice.id, beadId: bead.id, quantity: 5, unit: "g" });
    const [row] = await alice.inv.shopping.list();

    await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject({ code: "limit", field: "items" });
    expect(await itemCount(alice)).toBe(1);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("refuses a Stock import whose new Items would pass the cap, and writes none of its rows", async () => {
    const alice = await makeUser({ items: 2 });
    const one = await alice.inv.items.create({ name: "One", brand: "TOHO", manufacturerCode: "A1", quantity: 1 });
    await alice.inv.beads.create({ name: "Bead B2", brand: "TOHO", manufacturerCode: "B2" });
    await alice.inv.beads.create({ name: "Bead C3", brand: "TOHO", manufacturerCode: "C3" });

    const rows: [string, number][] = [
      ["A1", 5],
      ["B2", 5],
      ["C3", 5],
    ];
    await expect(alice.inv.stockImport.apply({ mode: "add", rows })).rejects.toMatchObject({ code: "limit", field: "items" });
    expect(await itemCount(alice)).toBe(1);
    expect((await alice.inv.items.get(one.id))?.quantity).toBe(1);

    // The one new Item that reaches the cap is taken.
    await expect(alice.inv.stockImport.apply({ mode: "add", rows: rows.slice(0, 2) })).resolves.toMatchObject({ created: 1 });
    // And an import that makes no Item is taken at the cap.
    await expect(alice.inv.stockImport.apply({ mode: "add", rows: [["A1", 1]] })).resolves.toMatchObject({ changed: 1 });
  });
});

describe("Bead cap", () => {
  const beadCount = async (u: Awaited<ReturnType<typeof makeUser>>) =>
    (await u.inv.beads.search({ showArchived: true, limit: 1, offset: 0 })).total;

  it("takes the Bead that reaches the cap and refuses the next one with `limit`", async () => {
    const alice = await makeUser({ beads: 2 });
    const bob = await makeUser({ beads: 2 });
    await alice.inv.beads.create({ name: "One" });
    await alice.inv.beads.create({ name: "Two" });

    await expect(alice.inv.beads.create({ name: "Three" })).rejects.toMatchObject({
      code: "limit",
      field: "beads",
      message: "Your catalog can hold at most 2 beads. Delete one to add another.",
    });
    expect(await beadCount(alice)).toBe(2);
    await expect(bob.inv.beads.create({ name: "One" })).resolves.toBeTruthy();
  });

  it("refuses a shop import of a new Bead, and still answers with a Bead that is there", async () => {
    const alice = await makeUser({ beads: 1 });
    await alice.inv.beads.saveImported(product());

    await expect(alice.inv.beads.saveImported(product({ manufacturerCode: "TR-08-9" }))).rejects.toMatchObject({
      code: "limit",
      field: "beads",
    });
    await expect(alice.inv.beads.saveImported(product())).resolves.toMatchObject({ created: false });
    expect(await beadCount(alice)).toBe(1);
  });

  it("lets a user already over the cap edit and delete, and create again once under it", async () => {
    const alice = await makeUser({ beads: 1 });
    const one = await alice.uncapped.beads.create({ name: "One" });
    const two = await alice.uncapped.beads.create({ name: "Two" });

    await expect(alice.inv.beads.update(one.id, { name: "Renamed" })).resolves.toMatchObject({ name: "Renamed" });
    await alice.inv.beads.remove(one.id);
    await expect(alice.inv.beads.create({ name: "Three" })).rejects.toMatchObject({ code: "limit" });
    await alice.inv.beads.remove(two.id);
    await expect(alice.inv.beads.create({ name: "Three" })).resolves.toBeTruthy();
  });
});

describe("Stock movement cap", () => {
  const refused = { code: "limit", field: "stockMovements" };
  const movementsOf = async (u: Awaited<ReturnType<typeof makeUser>>, id: string) => (await u.inv.items.movements(id)).length;

  /** A user with `cap` room and one Item whose starting stock is their one movement. */
  async function withOneMovement(cap = 1) {
    const alice = await makeUser({ stockMovements: cap });
    const item = await alice.inv.items.create({ name: "One", quantity: 10, packageSize: 5 });
    return { alice, item };
  }

  it("takes the movement that reaches the cap and refuses the next adjustment with `limit`", async () => {
    const { alice, item } = await withOneMovement(2);
    await alice.inv.items.adjustStock(item.id, { delta: 1, reason: "purchase" });

    await expect(alice.inv.items.adjustStock(item.id, { delta: -1, reason: "used" })).rejects.toMatchObject({
      ...refused,
      message: "Your stock history can hold at most 2 changes across all items, so this change can't be saved.",
    });
    expect((await alice.inv.items.get(item.id))?.quantity).toBe(11);
    expect(await movementsOf(alice, item.id)).toBe(2);
  });

  it("counts only the caller's own movements", async () => {
    const { alice } = await withOneMovement();
    const bob = await makeUser({ stockMovements: 1 });

    await expect(bob.inv.items.create({ name: "Bob's", quantity: 1 })).resolves.toBeTruthy();
    await expect(alice.inv.items.create({ name: "Two", quantity: 1 })).rejects.toMatchObject(refused);
  });

  it("refuses a new Item with starting stock, and takes one with none", async () => {
    const { alice } = await withOneMovement();

    await expect(alice.inv.items.create({ name: "Two", quantity: 1 })).rejects.toMatchObject(refused);
    expect(await itemCount(alice)).toBe(1);
    await expect(alice.inv.items.create({ name: "Two" })).resolves.toBeTruthy();
  });

  it("refuses a new quantity from an edit and writes none of the edit; the other fields stay editable", async () => {
    const { alice, item } = await withOneMovement();

    await expect(alice.inv.items.update(item.id, { name: "Renamed", quantity: 3 })).rejects.toMatchObject(refused);
    expect(await alice.inv.items.get(item.id)).toMatchObject({ name: "One", quantity: 10 });
    // The same quantity records nothing.
    await expect(alice.inv.items.update(item.id, { name: "Renamed", quantity: 10 })).resolves.toMatchObject({ name: "Renamed" });
    await expect(alice.inv.items.setArchived(item.id, true)).resolves.toBeTruthy();
  });

  it("refuses a Bulk top-up that would pass the cap, for every selected Item", async () => {
    const { alice, item } = await withOneMovement(2);
    const other = await alice.inv.items.create({ name: "Two", packageSize: 5 });

    await expect(alice.inv.bulk([item.id, other.id], { type: "topUpOnePackage" })).rejects.toMatchObject(refused);
    expect((await alice.inv.items.get(item.id))?.quantity).toBe(10);
    await expect(alice.inv.bulk([item.id], { type: "topUpOnePackage" })).resolves.toMatchObject({ changed: 1 });
    // A Bulk action that records no movement still runs at the cap.
    await expect(alice.inv.bulk([item.id, other.id], { type: "archive" })).resolves.toMatchObject({ changed: 2 });
  });

  it("refuses a Stock import that would pass the cap, and takes one that changes nothing", async () => {
    const alice = await makeUser({ stockMovements: 1 });
    const item = await alice.inv.items.create({ name: "One", brand: "TOHO", manufacturerCode: "A1", quantity: 10 });
    await alice.inv.beads.create({ name: "Bead B2", brand: "TOHO", manufacturerCode: "B2" });

    await expect(alice.inv.stockImport.apply({ mode: "add", rows: [["A1", 1]] })).rejects.toMatchObject(refused);
    // A new Item's first stock is a movement too.
    await expect(alice.inv.stockImport.apply({ mode: "add", rows: [["B2", 1]] })).rejects.toMatchObject(refused);
    expect(await itemCount(alice)).toBe(1);
    expect((await alice.inv.items.get(item.id))?.quantity).toBe(10);
    // "Set" to what is there, and a new Item at zero, record nothing.
    await expect(
      alice.inv.stockImport.apply({
        mode: "set",
        rows: [
          ["A1", 10],
          ["B2", 0],
        ],
      }),
    ).resolves.toMatchObject({ changed: 0, created: 1 });
  });

  it("refuses a bought Shopping list row, for an Item that is there and for a new one", async () => {
    const { alice, item } = await withOneMovement();
    const linked = await alice.inv.beads.create({ name: "Linked" });
    await alice.inv.beads.linkItem(linked.id, item.id);
    const unstocked = await alice.inv.beads.create({ name: "Unstocked" });
    await db.insert(shoppingItem).values([
      { userId: alice.id, beadId: linked.id, quantity: 5, unit: "g" },
      { userId: alice.id, beadId: unstocked.id, quantity: 5, unit: "g" },
    ]);

    for (const row of await alice.inv.shopping.list()) {
      await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject(refused);
    }
    expect(await alice.inv.shopping.list()).toHaveLength(2);
    expect(await itemCount(alice)).toBe(1);
    expect((await alice.inv.items.get(item.id))?.quantity).toBe(10);
  });

  /** A saved Design that needs one gram of a Bead whose Item holds 10 g (that starting stock is the one movement). */
  async function withDesign() {
    const alice = await makeUser();
    const { bead, itemId } = await makeBead(alice, { code: "D1", item: { quantity: 10 } });
    const design = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);
    return { alice, design, itemId: itemId!, capped: (max: number) => inventory(db, alice.id, { caps: { stockMovements: max } }) };
  }

  it("refuses a Deduction, and takes nothing from stock", async () => {
    const { alice, design, itemId, capped } = await withDesign();

    await expect(capped(1).designs.deductStock(design.id)).rejects.toMatchObject(refused);
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(10);
    await expect(capped(2).designs.deductStock(design.id)).resolves.toBeTruthy();
  });

  it("refuses the Undo of a Deduction, and keeps the Deduction", async () => {
    const { alice, design, itemId, capped } = await withDesign();
    await alice.inv.designs.deductStock(design.id);

    await expect(capped(2).designs.undoDeduction(design.id)).rejects.toMatchObject(refused);
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(9);
    await expect(capped(3).designs.undoDeduction(design.id)).resolves.toBeUndefined();
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(10);
  });
});

describe("Image cap", () => {
  const refused = { code: "limit", field: "images" };
  const placement = { x: 0, y: 0, scale: 1 };
  const objectsOf = async (userId: string) => (await env.IMAGES.list({ prefix: `users/${userId}/` })).objects.length;
  type Inv = Awaited<ReturnType<typeof makeUser>>["inv"];

  afterEach(() => vi.restoreAllMocks());

  /** The shop's photo server, faked: nothing here touches the network. */
  const servePhoto = () => vi.spyOn(globalThis, "fetch").mockImplementation((async () => new Response(PNG)) as typeof fetch);

  /** The three records that hold a photo; each call makes one and returns its upload. */
  const holders: [string, (inv: Inv) => Promise<() => Promise<unknown>>][] = [
    [
      "Item",
      async (inv) => {
        const { id } = await inv.items.create({ name: `Item ${crypto.randomUUID()}` });
        return () => inv.items.replaceImage(id, PNG);
      },
    ],
    [
      "Bead",
      async (inv) => {
        const { id } = await inv.beads.create({ name: `Bead ${crypto.randomUUID()}` });
        return () => inv.beads.replaceImage(id, PNG);
      },
    ],
    [
      "Design's Reference image",
      async (inv) => {
        const { id } = await inv.designs.create(loom());
        return () => inv.designs.setReferenceImage(id, PNG, placement);
      },
    ],
  ];

  it.each(holders)("refuses an upload past the cap: %s", async (_, holder) => {
    const alice = await makeUser({ images: 1 });
    await (await holder(alice.inv))();
    const second = await holder(alice.inv);

    await expect(second()).rejects.toMatchObject({ ...refused, message: "You can have at most 1 photos. Remove one to add another." });
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it.each(holders)("does not count a replacement twice: %s", async (_, holder) => {
    const alice = await makeUser({ images: 1 });
    const upload = await holder(alice.inv);
    await upload();

    await expect(upload()).resolves.not.toThrow();
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it.each(holders)("leaves one image after two replacements at once: %s", async (_, holder) => {
    const alice = await makeUser({ images: 1 });
    const upload = await holder(alice.inv);
    await upload();

    await Promise.all([upload(), upload()]);
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it("does not take an upload over a photo that is gone from storage as a replacement", async () => {
    const alice = await makeUser({ images: 1 });
    const one = await alice.inv.items.create({ name: "One" });
    const { imageKey } = await alice.inv.items.replaceImage(one.id, PNG);
    // A second Item naming the same photo, which the replacement of the first then deletes.
    const two = await alice.inv.items.create({ name: "Two", imageKey });
    await alice.inv.items.replaceImage(one.id, PNG);

    await expect(alice.inv.items.replaceImage(two.id, PNG)).rejects.toMatchObject(refused);
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it("counts every page of a listing that R2 cuts short", async () => {
    const alice = await makeUser({ images: 3 });
    for (const name of ["a", "b"]) await env.IMAGES.put(`users/${alice.id}/${name}.png`, PNG);
    // The real bucket, one object a page: R2 then answers `truncated` with a cursor, as it does past 1,000 objects.
    const list = env.IMAGES.list.bind(env.IMAGES);
    const paged = vi.spyOn(env.IMAGES, "list").mockImplementation((options) => list({ ...options, limit: 1 }));
    const upload = async () => {
      const { id } = await alice.inv.items.create({ name: `Item ${crypto.randomUUID()}` });
      return alice.inv.items.replaceImage(id, PNG);
    };

    await expect(upload()).resolves.toBeTruthy();
    expect(paged).toHaveBeenCalledTimes(2);
    await expect(upload()).rejects.toMatchObject(refused);
    expect(paged).toHaveBeenCalledTimes(5);
  });

  it("counts only the caller's own images, not those under an id that starts the same", async () => {
    const alice = await makeUser({ images: 1 });
    await env.IMAGES.put(`users/${alice.id}-2/other.png`, PNG);
    const { id } = await alice.inv.items.create({ name: "One" });

    await expect(alice.inv.items.replaceImage(id, PNG)).resolves.toBeTruthy();
  });

  it("lets a user already over the cap replace and remove, and upload again once under it", async () => {
    const alice = await makeUser({ images: 1 });
    const one = await alice.inv.items.create({ name: "One" });
    const two = await alice.inv.items.create({ name: "Two" });
    const three = await alice.inv.items.create({ name: "Three" });
    await alice.uncapped.items.replaceImage(one.id, PNG);
    await alice.uncapped.items.replaceImage(two.id, PNG);

    await expect(alice.inv.items.replaceImage(one.id, PNG)).resolves.toBeTruthy();
    await alice.inv.items.removeImage(one.id);
    await expect(alice.inv.items.replaceImage(three.id, PNG)).rejects.toMatchObject(refused);
    await alice.inv.items.removeImage(two.id);
    await expect(alice.inv.items.replaceImage(three.id, PNG)).resolves.toBeTruthy();
  });

  /** A user at their cap of one image: the photo of the returned Bead. */
  async function withBeadPhoto() {
    const alice = await makeUser({ images: 1 });
    const bead = await alice.inv.beads.create({ name: "Cobalt" });
    await alice.inv.beads.replaceImage(bead.id, PNG);
    return { alice, bead };
  }

  it("refuses a new Item whose shop photo would be fetched", async () => {
    const { alice } = await withBeadPhoto();
    servePhoto();

    await expect(alice.inv.items.create({ name: "One" }, { remoteImageUrl: "https://shop.example/a.png" })).rejects.toMatchObject(refused);
    await expect(saveImported(alice.inv, alice.id, product({ imageUrl: "https://shop.example/a.png" }))).rejects.toMatchObject(refused);
    expect(await itemCount(alice)).toBe(0);
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it("refuses a shop import of a Bead whose photo would be fetched", async () => {
    const { alice } = await withBeadPhoto();
    servePhoto();

    await expect(alice.inv.beads.saveImported(product({ imageUrl: "https://shop.example/a.png" }))).rejects.toMatchObject(refused);
    expect((await alice.inv.beads.search({ limit: 5, offset: 0 })).total).toBe(1);
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it("refuses Add to stock of a Bead whose photo would be copied", async () => {
    const { alice, bead } = await withBeadPhoto();

    await expect(alice.inv.beads.addToStock(bead.id)).rejects.toMatchObject(refused);
    expect(await itemCount(alice)).toBe(0);
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it("refuses a bought Shopping list row whose Bead photo would be copied", async () => {
    const { alice, bead } = await withBeadPhoto();
    await db.insert(shoppingItem).values({ userId: alice.id, beadId: bead.id, quantity: 5, unit: "g" });
    const [row] = await alice.inv.shopping.list();

    await expect(alice.inv.shopping.addBoughtToStock(row.id)).rejects.toMatchObject(refused);
    expect(await itemCount(alice)).toBe(0);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("refuses a copy of a Design whose Reference image would be copied", async () => {
    const alice = await makeUser({ images: 1 });
    const { id } = await alice.inv.designs.create(loom());
    await alice.inv.designs.setReferenceImage(id, PNG, placement);

    await expect(alice.inv.designs.duplicate(id, "Copy")).rejects.toMatchObject(refused);
    expect((await alice.inv.designs.list({ limit: 5, offset: 0 })).total).toBe(1);
    expect(await objectsOf(alice.id)).toBe(1);
  });

  it("is 1000 images", async () => {
    const alice = await makeUser();
    for (let i = 0; i < 999; i += 100) {
      await Promise.all(Array.from({ length: Math.min(100, 999 - i) }, (_, j) => env.IMAGES.put(`users/${alice.id}/${i + j}.png`, PNG)));
    }
    const one = await alice.inv.items.create({ name: "One" });
    const two = await alice.inv.items.create({ name: "Two" });

    await expect(alice.inv.items.replaceImage(one.id, PNG)).resolves.toBeTruthy();
    await expect(alice.inv.items.replaceImage(two.id, PNG)).rejects.toMatchObject(refused);
  });
});
