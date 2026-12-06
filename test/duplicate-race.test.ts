import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { action as newItemAction } from "~/routes/item-new";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import type { ImportedProduct } from "~/server/import";
import { inventory, InventoryError } from "~/server/inventory";
import { saveImported } from "~/server/inventory/import-item";
import { sessionContext } from "~/server/session";

// A brand + code conflict that appears AFTER the duplicate check, while the shop photo downloads, is
// caught only by the unique index. It must surface as InventoryError("duplicate"), not a raw D1 error.

const db = createDb(env.DB);
const IMAGE_URL = "https://shop.example/img/bead.png";
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}
const objectsUnder = async (userId: string) => (await env.IMAGES.list({ prefix: `users/${userId}/` })).objects;

/** The photo download writes a conflicting item first; returns the conflicting item's id once it ran. */
function raceDuringDownload(u: U, brand: string, code: string) {
  const raced: { id?: string } = {};
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation((async () => {
    raced.id = (await u.inv.items.create({ name: "Raced", brand, manufacturerCode: code, unit: "g" } as never)).id;
    return new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });
  }) as typeof fetch);
  return { raced, spy };
}

function product(overrides: Partial<ImportedProduct> = {}): ImportedProduct {
  return {
    name: "Toho Round 8/0",
    brand: "TOHO",
    series: "Round",
    manufacturerCode: `TR-08-${crypto.randomUUID().slice(0, 8)}`,
    sku: null,
    sizeLabel: "8/0",
    sizeMm: 3,
    holeMm: null,
    shape: null,
    material: null,
    colorName: null,
    colorFamily: null,
    finish: null,
    unit: "g",
    packageSize: 10,
    price: null,
    currency: null,
    supplier: null,
    sourceUrl: "https://shop.example/product.html",
    imageUrl: IMAGE_URL,
    categoryPath: [],
    ...overrides,
  };
}
const errorOf = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );

afterEach(() => vi.restoreAllMocks());

describe("duplicate brand + code that appears during the photo download", () => {
  it("/items/new answers 409 with duplicateId of the conflicting item, and R2 is empty", async () => {
    const u = await makeUser("race-route");
    const { raced, spy } = raceDuringDownload(u, "Miyuki", "DB-0010");
    const body = new FormData();
    for (const [k, v] of Object.entries({
      intent: "create",
      name: "Miyuki Delica DB-0010",
      brand: "Miyuki",
      manufacturerCode: "DB-0010",
      unit: "g",
      importImageUrl: IMAGE_URL,
    })) {
      body.set(k, v);
    }
    const out = (await newItemAction({
      request: new Request("http://localhost/items/new", { method: "POST", body }),
      params: {},
      context: sessionFor(u.id),
    } as never)) as { data: { duplicateId?: string }; init: { status?: number } | null };
    expect(spy).toHaveBeenCalled();
    expect(out.init?.status).toBe(409);
    expect(out.data.duplicateId).toBe(raced.id);
    expect(await objectsUnder(u.id)).toHaveLength(0);
  });

  it("items.create rejects with InventoryError duplicate and removes the photo", async () => {
    const u = await makeUser("race-create");
    const { spy } = raceDuringDownload(u, "Miyuki", "DB-0011");
    const err = await errorOf(
      u.inv.items.create(
        { name: "Miyuki Delica", brand: "Miyuki", manufacturerCode: "DB-0011", unit: "g" } as never,
        {
          remoteImageUrl: IMAGE_URL,
        } as never,
      ),
    );
    expect(spy).toHaveBeenCalled();
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("duplicate");
    expect(await objectsUnder(u.id)).toHaveLength(0);
  });

  it("saveImported rejects with InventoryError duplicate and removes the photo", async () => {
    // Asserts "duplicate". Alternative the owner may prefer: treat the raced item as the existing one and add stock.
    const u = await makeUser("race-import");
    const p = product();
    const { spy } = raceDuringDownload(u, p.brand!, p.manufacturerCode!);
    const err = await errorOf(saveImported(u.inv, u.id, p));
    expect(spy).toHaveBeenCalled();
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("duplicate");
    expect(await objectsUnder(u.id)).toHaveLength(0);
  });

  it("another user's item with the same brand + code is no conflict", async () => {
    const alice = await makeUser("race-a");
    const bob = await makeUser("race-b");
    await bob.inv.items.create({ name: "Bob's", brand: "Miyuki", manufacturerCode: "DB-0012", unit: "g" } as never);
    await expect(
      alice.inv.items.create({ name: "Alice's", brand: "Miyuki", manufacturerCode: "DB-0012", unit: "g" } as never),
    ).resolves.toMatchObject({ userId: alice.id });
  });
});

describe("items.update into an existing brand + code", () => {
  // The service checks findByCode before the UPDATE (case-insensitive, and brand-less matches any brand),
  // which is stricter than the unique index, so a sequential update never reaches a raw D1 error.
  it("changing the code to another item's code rejects with duplicate", async () => {
    const u = await makeUser("upd");
    await u.inv.items.create({ name: "A", brand: "Miyuki", manufacturerCode: "DB-1", unit: "g" } as never);
    const b = await u.inv.items.create({ name: "B", brand: "Miyuki", manufacturerCode: "DB-2", unit: "g" } as never);
    const err = await errorOf(u.inv.items.update(b.id, { manufacturerCode: "db-1" } as never));
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("duplicate");
    expect((await u.inv.items.get(b.id))?.manufacturerCode).toBe("DB-2");
  });

  it("changing the brand into an existing pair rejects with duplicate", async () => {
    const u = await makeUser("upd");
    await u.inv.items.create({ name: "A", brand: "Miyuki", manufacturerCode: "DB-1", unit: "g" } as never);
    const b = await u.inv.items.create({ name: "B", brand: "Toho", manufacturerCode: "DB-1", unit: "g" } as never);
    const err = await errorOf(u.inv.items.update(b.id, { brand: "Miyuki" } as never));
    expect((err as InventoryError).code).toBe("duplicate");
    expect((await u.inv.items.get(b.id))?.brand).toBe("Toho");
  });
});
