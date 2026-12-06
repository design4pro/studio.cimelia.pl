/**
 * Photo handling of the inventory modules (items and beads), tested through `inventory(db, userId, { images })`
 * with an in-memory ImageStore: no R2, no network. The store records the keys it holds, so an orphaned
 * photo shows up as an extra key.
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "~/server/db/client";
import { bead as beadTable, item as itemTable, user } from "~/server/db/schema";
import { ImageError, type ImageStore } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";

const db = createDb(env.DB);
const BYTES = new Uint8Array([1, 2, 3]);

/** A store that keeps keys in a Set. `hooks` lets a test run code at the moment a photo is stored or downloaded. */
function memoryStore(userId: string, hooks: { onStore?: () => Promise<void>; onRemote?: () => Promise<void>; refuse?: boolean } = {}) {
  const held = new Set<string>();
  let n = 0;
  const calls = { store: 0, storeRemote: 0 };
  const put = () => {
    const key = `users/${userId}/${++n}.png`;
    held.add(key);
    return key;
  };
  const store: ImageStore = {
    async store() {
      calls.store++;
      if (hooks.refuse) throw new ImageError("Image is too large");
      await hooks.onStore?.();
      return put();
    },
    async storeRemote() {
      calls.storeRemote++;
      await hooks.onRemote?.();
      return put();
    },
    async copy() {
      return put();
    },
    async delete(key) {
      if (key) held.delete(key);
    },
  };
  return { store, held, calls };
}

async function makeUser(prefix: string, hooks: Parameters<typeof memoryStore>[1] = {}, database: Db = db) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  const mem = memoryStore(id, hooks);
  return { id, inv: inventory(database, id, { images: mem.store }), ...mem };
}

/** A Db whose `update` throws, to fail the photo write after the photo is stored. */
function dbFailingUpdates(): Db {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === "update") {
        return () => {
          throw new Error("D1 write failed");
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

const newItem = (extra: Record<string, unknown> = {}) => ({ name: "Miyuki Delica DB-0010", unit: "g", ...extra });
const newBead = (extra: Record<string, unknown> = {}) => ({ name: "Miyuki Delica DB-0010", ...extra });

/** Items and beads expose the same photo operations; each case runs against both. */
const kinds = [
  {
    kind: "item",
    create: (u: Awaited<ReturnType<typeof makeUser>>) => u.inv.items.create(newItem()),
    get: (u: Awaited<ReturnType<typeof makeUser>>, id: string) => u.inv.items.get(id),
    replace: (u: Awaited<ReturnType<typeof makeUser>>, id: string) => u.inv.items.replaceImage(id, BYTES),
    remove: (u: Awaited<ReturnType<typeof makeUser>>, id: string) => u.inv.items.removeImage(id),
  },
  {
    kind: "bead",
    create: (u: Awaited<ReturnType<typeof makeUser>>) => u.inv.beads.create(newBead() as never),
    get: (u: Awaited<ReturnType<typeof makeUser>>, id: string) => u.inv.beads.get(id),
    replace: (u: Awaited<ReturnType<typeof makeUser>>, id: string) => u.inv.beads.replaceImage(id, BYTES),
    remove: (u: Awaited<ReturnType<typeof makeUser>>, id: string) => u.inv.beads.removeImage(id),
  },
];

describe.each(kinds)("$kind photo", ({ kind, create, get, replace, remove }) => {
  let alice: Awaited<ReturnType<typeof makeUser>>;
  beforeEach(async () => {
    alice = await makeUser("alice");
  });

  it("replaceImage sets the new key and the store holds only that key", async () => {
    const row = await create(alice);
    const first = await replace(alice, row.id);
    expect(first.imageKey).toBe([...alice.held][0]);
    expect(alice.held.size).toBe(1);
    const second = await replace(alice, row.id);
    expect(second.imageKey).not.toBe(first.imageKey);
    expect([...alice.held]).toEqual([second.imageKey]);
    expect((await get(alice, row.id))?.imageKey).toBe(second.imageKey);
  });

  it("removeImage clears the key and deletes the photo", async () => {
    const row = await create(alice);
    await replace(alice, row.id);
    const cleared = await remove(alice, row.id);
    expect(cleared.imageKey).toBeNull();
    expect((await get(alice, row.id))?.imageKey).toBeNull();
    expect(alice.held.size).toBe(0);
  });

  it("removeImage on a row without a photo succeeds and deletes nothing", async () => {
    const row = await create(alice);
    expect((await remove(alice, row.id)).imageKey).toBeNull();
  });

  it("a missing id is not_found for both operations and nothing is stored", async () => {
    await expect(replace(alice, "no-such-id")).rejects.toMatchObject({ code: "not_found" });
    await expect(remove(alice, "no-such-id")).rejects.toMatchObject({ code: "not_found" });
    expect(alice.calls.store).toBe(0);
    expect(alice.held.size).toBe(0);
  });

  it("another user's id is not_found, nothing is stored, and their photo and row are untouched", async () => {
    const bob = await makeUser("bob");
    const row = await create(bob);
    const bobKey = (await replace(bob, row.id)).imageKey;
    await expect(replace(alice, row.id)).rejects.toBeInstanceOf(InventoryError);
    await expect(replace(alice, row.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(remove(alice, row.id)).rejects.toMatchObject({ code: "not_found" });
    expect(alice.calls.store).toBe(0);
    expect(alice.held.size).toBe(0);
    expect((await get(bob, row.id))?.imageKey).toBe(bobKey);
    expect([...bob.held]).toEqual([bobKey]);
  });

  it("an ImageError from the store propagates and leaves the row and its old photo unchanged", async () => {
    const refusing = await makeUser("refuse", { refuse: true });
    const row = await create(refusing);
    await expect(replace(refusing, row.id)).rejects.toBeInstanceOf(ImageError);
    expect((await get(refusing, row.id))?.imageKey).toBeNull();
    expect(refusing.held.size).toBe(0);

    // With an existing photo: give the row one through a working store, then refuse a replacement.
    const okStore = await makeUser("ok");
    const existing = await create(okStore);
    const oldKey = (await replace(okStore, existing.id)).imageKey;
    const failing = memoryStore(okStore.id, { refuse: true });
    failing.held.add(oldKey!);
    const inv = inventory(db, okStore.id, { images: failing.store });
    const op = kind === "item" ? inv.items.replaceImage(existing.id, BYTES) : inv.beads.replaceImage(existing.id, BYTES);
    await expect(op).rejects.toBeInstanceOf(ImageError);
    expect((await get(okStore, existing.id))?.imageKey).toBe(oldKey);
    expect([...failing.held]).toEqual([oldKey]);
  });

  it("when the row write throws after the photo is stored, the new photo is deleted and the old one kept", async () => {
    const ok = await makeUser("w");
    const row = await create(ok);
    const oldKey = (await replace(ok, row.id)).imageKey;
    const broken = inventory(dbFailingUpdates(), ok.id, { images: ok.store });
    const op = kind === "item" ? broken.items.replaceImage(row.id, BYTES) : broken.beads.replaceImage(row.id, BYTES);
    await expect(op).rejects.toThrow("D1 write failed");
    expect(ok.calls.store).toBe(2); // the failing call did store a photo...
    expect([...ok.held]).toEqual([oldKey]); // ...and removed it again
    expect((await get(ok, row.id))?.imageKey).toBe(oldKey);
  });
});

describe("replaceImage when the row disappears while the photo is stored", () => {
  it("item: the update finds no row, so not_found and the new photo is deleted", async () => {
    let itemId = "";
    const alice = await makeUser("gone", {
      onStore: async () => {
        await db.delete(itemTable).where(eq(itemTable.id, itemId));
      },
    });
    itemId = (await alice.inv.items.create(newItem())).id;
    await expect(alice.inv.items.replaceImage(itemId, BYTES)).rejects.toMatchObject({ code: "not_found" });
    expect(alice.held.size).toBe(0);
  });
});

describe("replaceImage when the bead row disappears while the photo is stored", () => {
  it("bead: the update finds no row, so not_found and the new photo is deleted", async () => {
    let beadId = "";
    const alice = await makeUser("bead-gone", {
      onStore: async () => {
        await db.delete(beadTable).where(eq(beadTable.id, beadId));
      },
    });
    beadId = (await alice.inv.beads.create(newBead() as never)).id;
    await expect(alice.inv.beads.replaceImage(beadId, BYTES)).rejects.toMatchObject({ code: "not_found" });
    expect(alice.held.size).toBe(0);
  });
});

describe.each(["item", "bead"] as const)("%s replaceImage when the write throws and the rollback delete throws too", (kind) => {
  it("rejects with the original write error", async () => {
    const ok = await makeUser("rb");
    const row = kind === "item" ? await ok.inv.items.create(newItem()) : await ok.inv.beads.create(newBead() as never);
    const store: ImageStore = {
      ...ok.store,
      delete: async () => {
        throw new Error("R2 delete failed");
      },
    };
    const broken = inventory(dbFailingUpdates(), ok.id, { images: store });
    const op = kind === "item" ? broken.items.replaceImage(row.id, BYTES) : broken.beads.replaceImage(row.id, BYTES);
    await expect(op).rejects.toThrow("D1 write failed");
  });
});

describe("items.create with a remote image", () => {
  it("stores the shop photo through the injected store and keeps it when the item is created", async () => {
    const alice = await makeUser("remote");
    const created = await alice.inv.items.create(newItem(), { remoteImageUrl: "https://shop.example/a.png" });
    expect(created.imageKey).toBe([...alice.held][0]);
    expect(alice.held.size).toBe(1);
  });

  it("deletes the photo again when the insert is refused after the download (duplicate code raced in)", async () => {
    let inv: ReturnType<typeof inventory> | undefined;
    const alice = await makeUser("race", {
      onRemote: async () => {
        await inv!.items.create(newItem({ brand: "Miyuki", manufacturerCode: "DB-0010", name: "Raced" }));
      },
    });
    inv = alice.inv;
    await expect(
      alice.inv.items.create(newItem({ brand: "Miyuki", manufacturerCode: "DB-0010" }), { remoteImageUrl: "https://shop.example/a.png" }),
    ).rejects.toThrow();
    expect(alice.calls.storeRemote).toBe(1);
    expect(alice.held.size).toBe(0);
  });

  it("downloads nothing when the category is another user's", async () => {
    const alice = await makeUser("cat-a");
    const bob = await makeUser("cat-b");
    const bobCat = await bob.inv.categories.create({ name: "Bob's beads" });
    await expect(
      alice.inv.items.create(newItem({ categoryId: bobCat.id }), { remoteImageUrl: "https://shop.example/a.png" }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(alice.calls.storeRemote).toBe(0);
    expect(alice.held.size).toBe(0);
  });

  it("an ImageError from the download creates the item without a photo", async () => {
    const alice = await makeUser("remote-fail");
    alice.store.storeRemote = async () => {
      throw new ImageError("Image download failed");
    };
    const created = await alice.inv.items.create(newItem(), { remoteImageUrl: "https://shop.example/a.png" });
    expect(created.imageKey).toBeNull();
  });
});
