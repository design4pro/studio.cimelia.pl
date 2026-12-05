import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { itemInputSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { seedDefaultCategories } from "~/server/inventory/categories";

const db = createDb(env.DB);

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return inventory(db, id);
}

describe("inventory service", () => {
  let alice: Awaited<ReturnType<typeof makeUser>>;
  let bob: Awaited<ReturnType<typeof makeUser>>;

  beforeEach(async () => {
    alice = await makeUser(`alice-${crypto.randomUUID()}`);
    bob = await makeUser(`bob-${crypto.randomUUID()}`);
  });

  const cobalt = () =>
    itemInputSchema.parse({
      name: "Toho Round 8/0 Transparent Cobalt",
      brand: "TOHO",
      manufacturerCode: "TR-08-8",
      sizeLabel: "8/0",
      colorFamily: "blue",
      finish: "transparent",
      unit: "g",
      packageSize: "10",
      quantity: "10",
      minQuantity: "5",
    });

  it("creates an item with an initial purchase movement", async () => {
    const item = await alice.items.create(cobalt());
    expect(item.quantity).toBe(10);
    const moves = await alice.items.movements(item.id);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ delta: 10, quantityAfter: 10, reason: "purchase" });
  });

  it("rejects duplicates by brand + code", async () => {
    await alice.items.create(cobalt());
    await expect(alice.items.create(cobalt())).rejects.toBeInstanceOf(InventoryError);
    // Another user may own the same product.
    await expect(bob.items.create(cobalt())).resolves.toBeTruthy();
  });

  it("adjusts stock and records history", async () => {
    const item = await alice.items.create(cobalt());
    const used = await alice.items.adjustStock(item.id, { delta: -6.5, reason: "used", note: "bracelet" });
    expect(used.item.quantity).toBe(3.5);
    await expect(alice.items.adjustStock(item.id, { delta: -4, reason: "used" })).rejects.toMatchObject({
      code: "insufficient_stock",
    });
    const moves = await alice.items.movements(item.id);
    expect(moves.map((m) => m.quantityAfter).sort()).toEqual([10, 3.5].sort());
  });

  it("finds low stock and searches", async () => {
    const item = await alice.items.create(cobalt());
    expect((await alice.items.search({ lowStock: true, limit: 50, offset: 0 })).total).toBe(0);
    await alice.items.adjustStock(item.id, { delta: -5, reason: "used" });
    expect((await alice.items.search({ lowStock: true, limit: 50, offset: 0 })).total).toBe(1);
    expect((await alice.items.search({ q: "cobalt", limit: 50, offset: 0 })).total).toBe(1);
    expect((await alice.items.search({ q: "100%_", limit: 50, offset: 0 })).total).toBe(0);
    const summary = await alice.items.summary();
    expect(summary).toMatchObject({ items: 1, lowStock: 1 });
  });

  it("isolates users", async () => {
    const item = await alice.items.create(cobalt());
    expect(await bob.items.get(item.id)).toBeNull();
    expect((await bob.items.search({ limit: 50, offset: 0 })).total).toBe(0);
    await expect(bob.items.adjustStock(item.id, { delta: 1, reason: "purchase" })).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(bob.items.update(item.id, { name: "hacked" })).rejects.toMatchObject({ code: "not_found" });
    const aliceCategory = await alice.categories.create({ name: "Beads" });
    await expect(bob.items.create({ ...cobalt(), categoryId: aliceCategory.id })).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("seeds localized categories and filters by parent category", async () => {
    const id = `carol-${crypto.randomUUID()}`;
    const carol = await makeUser(id);
    await seedDefaultCategories(db, id, "pl");
    const cats = await carol.categories.list();
    const parent = cats.find((c) => c.name === "Koraliki")!;
    const round = cats.find((c) => c.name === "Toho Round" && c.parentId === parent.id)!;
    expect(round).toBeTruthy();
    await carol.items.create({ ...cobalt(), categoryId: round.id });
    expect((await carol.items.search({ categoryId: parent.id, limit: 50, offset: 0 })).total).toBe(1);
  });

  it("counts active items per category and location, scoped to the user", async () => {
    const category = await alice.categories.create({ name: "Counted" });
    const location = await alice.locations.create({ name: "Drawer" });
    const empty = await alice.categories.create({ name: "Empty" });
    const filed = (code: string) => ({ ...cobalt(), manufacturerCode: code, categoryId: category.id, locationId: location.id });
    await alice.items.create(filed("C-1"));
    await alice.items.create(filed("C-2"));
    const archived = await alice.items.create(filed("C-3"));
    await alice.items.setArchived(archived.id, true);

    // Bob files an item under a category and a location of his own; ids differ, so nothing leaks into Alice's counts.
    const bobCategory = await bob.categories.create({ name: "Counted" });
    const bobLocation = await bob.locations.create({ name: "Drawer" });
    await bob.items.create({ ...cobalt(), categoryId: bobCategory.id, locationId: bobLocation.id });

    const categories = await alice.categories.list();
    expect(categories.find((c) => c.id === category.id)?.itemCount).toBe(2);
    expect(categories.find((c) => c.id === empty.id)?.itemCount).toBe(0);
    const locations = await alice.locations.list();
    expect(locations.find((l) => l.id === location.id)?.itemCount).toBe(2);
    expect((await bob.categories.list())[0].itemCount).toBe(1);
    expect((await bob.locations.list())[0].itemCount).toBe(1);
  });
});
