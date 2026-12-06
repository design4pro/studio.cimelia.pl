import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { action as itemAction } from "~/routes/item";
import { action as newItemAction } from "~/routes/item-new";
import { createDb } from "~/server/db/client";
import { bead, user } from "~/server/db/schema";
import type { ImportedProduct } from "~/server/import";
import { storeImage } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { saveImported } from "~/server/inventory/import-item";
import { sessionContext } from "~/server/session";

// Verifier gaps: input is validated BEFORE any photo is fetched or stored, and the routes report
// every failing field.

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
function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}
/** A fetch that would succeed with a PNG, so a call is visible as a call, not as an error. */
function serve() {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((async () => new Response(PNG, { status: 200, headers: { "content-type": "image/png" } })) as typeof fetch);
}
const objectsUnder = async (userId: string) => (await env.IMAGES.list({ prefix: `users/${userId}/` })).objects;

type ActionOut = { data: { errors?: Record<string, unknown> }; init: { status?: number } | null };
async function runAction(fn: () => Promise<unknown>): Promise<ActionOut> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    if (e instanceof Response) return { data: {}, init: { status: e.status } };
    throw e;
  }
  if (out && typeof out === "object" && "data" in out && "init" in out) return out as ActionOut;
  return { data: out as ActionOut["data"], init: null };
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

afterEach(() => vi.restoreAllMocks());

describe("/items/new validates before it touches the photo", () => {
  async function submit(userId: string, fields: Record<string, string>) {
    const body = new FormData();
    for (const [k, v] of Object.entries({ intent: "create", unit: "g", ...fields })) body.set(k, v);
    return runAction(() =>
      newItemAction({
        request: new Request("http://localhost/items/new", { method: "POST", body }),
        params: {},
        context: sessionFor(userId),
      } as never),
    );
  }

  it("a blank name with importImageUrl: 400, errors.name, no fetch, nothing in R2", async () => {
    const { id } = await makeUser("order");
    const fetchSpy = serve();
    const res = await submit(id, { name: "", importImageUrl: IMAGE_URL });
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {})).toContain("name");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("two bad fields with importImageUrl: both reported, still no fetch", async () => {
    const { id } = await makeUser("order");
    const fetchSpy = serve();
    const res = await submit(id, { name: "", sourceUrl: "javascript:x", importImageUrl: IMAGE_URL });
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {}).sort()).toEqual(["name", "sourceUrl"]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("a blank name and a javascript: sourceUrl report both keys (no photo)", async () => {
    const { id } = await makeUser("two");
    const res = await submit(id, { name: "", sourceUrl: "javascript:x" });
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {}).sort()).toEqual(["name", "sourceUrl"]);
  });

  it("three bad fields report all three", async () => {
    const { id } = await makeUser("three");
    const res = await submit(id, { name: " ", sourceUrl: "javascript:x", sizeMm: "-1" });
    expect(Object.keys(res.data.errors ?? {}).sort()).toEqual(["name", "sizeMm", "sourceUrl"]);
  });
});

describe("item.tsx update reports every failing field", () => {
  it("a blank name and a javascript: sourceUrl: 400 with both keys, item unchanged", async () => {
    const { id, inv } = await makeUser("upd");
    const row = await inv.items.create({ name: "Charms", unit: "pcs" } as never);
    const body = new FormData();
    for (const [k, v] of Object.entries({ intent: "update", name: "", unit: "pcs", sourceUrl: "javascript:x" })) body.set(k, v);
    const res = await runAction(() =>
      itemAction({
        request: new Request(`http://localhost/items/${row.id}`, { method: "POST", body }),
        params: { id: row.id },
        context: sessionFor(id),
      } as never),
    );
    expect(res.init?.status).toBe(400);
    expect(Object.keys(res.data.errors ?? {}).sort()).toEqual(["name", "sourceUrl"]);
    expect(await inv.items.get(row.id)).toMatchObject({ name: "Charms", unit: "pcs", sourceUrl: null });
  });
});

describe("services validate before they fetch or store a photo", () => {
  it("saveImported with a nameless product: refused, no fetch, nothing in R2", async () => {
    const { id, inv } = await makeUser("imp");
    const fetchSpy = serve();
    const err = await saveImported(inv, id, product({ name: null })).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("invalid");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await objectsUnder(id)).toHaveLength(0);
  });

  it("beads.addToStock with an item that fails the parse: refused, no photo copied", async () => {
    const { id, inv } = await makeUser("add");
    const imageKey = await storeImage(id, PNG.slice());
    const beadId = crypto.randomUUID();
    // A row a validated create could not have written: a name over the 200-character limit, with a photo.
    await db.insert(bead).values({ id: beadId, userId: id, name: "n".repeat(250), unit: "g", imageKey });
    const before = (await objectsUnder(id)).map((o) => o.key).sort();
    const fetchSpy = serve();
    const err = await inv.beads.addToStock(beadId, { quantity: 1 }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(InventoryError);
    expect((err as InventoryError).code).toBe("invalid");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await objectsUnder(id)).map((o) => o.key).sort()).toEqual(before);
    expect((await inv.items.search({ limit: 10, offset: 0 } as never)).total).toBe(0);
  });
});
