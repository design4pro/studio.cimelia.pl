/**
 * An Item's brand and manufacturer code drop control characters and lone surrogates, as a Bead's do (issue #230, the
 * follow-up ADR 0009 names). Seams: the item service on D1 (`inventory(db, userId).items`), the shop import
 * (`saveImported`) and the MCP tools through `buildMcpServer`.
 */
import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { beforeEach, describe, expect, it } from "vitest";
import { itemCreateSchema, itemFilterSchema, itemUpdateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead as beadTable, item as itemTable, user } from "~/server/db/schema";
import type { ImportedProduct } from "~/server/import";
import { inventory } from "~/server/inventory";
import { saveImported } from "~/server/inventory/import-item";
import { buildMcpServer } from "~/server/mcp/server";

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const CONTROLS = "\u0000\u0001\t\n\u001f\u007f\u009f";

describe("an Item's brand and manufacturer code", () => {
  it("#230: create drops control characters and lone surrogates", async () => {
    const item = await alice.inv.items.create({ name: "Stock", brand: `TO${CONTROLS}HO\ud800`, manufacturerCode: `TR-\u001f48\udfff` });

    expect([item.brand, item.manufacturerCode]).toEqual(["TOHO", "TR-48"]);
  });

  it("#230: near miss, a surrogate pair, a joiner and a Polish letter are text, and stay", async () => {
    const item = await alice.inv.items.create({ name: "Stock", brand: "Świat 👩‍🎨", manufacturerCode: "Ż-🌹" });

    expect([item.brand, item.manufacturerCode]).toEqual(["Świat 👩‍🎨", "Ż-🌹"]);
  });

  it("#230: a brand or code that is only control characters is empty (null)", async () => {
    const item = await alice.inv.items.create({ name: "Stock", brand: "\u0001\ud800 ", manufacturerCode: "\u0002 \u009f" });

    expect([item.brand, item.manufacturerCode]).toEqual([null, null]);
  });

  it("#230: update drops them too", async () => {
    const item = await alice.inv.items.create({ name: "Stock", brand: "TOHO", manufacturerCode: "TR-48" });

    const updated = await alice.inv.items.update(item.id, { brand: "\u0000MIYUKI", manufacturerCode: "DB\u007f-10" });
    expect([updated.brand, updated.manufacturerCode]).toEqual(["MIYUKI", "DB-10"]);

    const cleared = await alice.inv.items.update(item.id, { brand: "\u0001", manufacturerCode: "\u0002" });
    expect([cleared.brand, cleared.manufacturerCode]).toEqual([null, null]);
  });

  it.each([
    ["itemCreateSchema", itemCreateSchema],
    ["itemUpdateSchema", itemUpdateSchema],
  ])("#230: parsing twice with %s gives the same result (the MCP SDK parses first, then the service)", (_, schema) => {
    const once = schema.parse({ name: "Stock", brand: " \u0001 TOHO \u0001 ", manufacturerCode: "\u0001 \u0002" });

    expect(once).toMatchObject({ brand: "TOHO", manufacturerCode: null });
    expect(schema.parse(once)).toEqual(once);
  });
});

describe("the brand + code lookup of Items", () => {
  const stock = (u: U) => u.inv.items.create({ name: "Cobalt", brand: "TOHO", manufacturerCode: "TR-48" });

  it("#230: input with control characters matches the clean stored row once cleaned", async () => {
    const item = await stock(alice);

    expect((await alice.inv.items.findByCode("tr-\u000148\ud800", "TO\u0000HO"))?.id).toBe(item.id);
    // A brand that is blank once cleaned is no condition, like no brand.
    expect((await alice.inv.items.findByCode("TR-48", "\u0001"))?.id).toBe(item.id);
    // Near misses: another code, another brand.
    expect(await alice.inv.items.findByCode("TR-\u0001480", "TOHO")).toBeNull();
    expect(await alice.inv.items.findByCode("TR-48", "MIYU\u0001KI")).toBeNull();
  });

  it("#230: another user's Item is not found by that lookup", async () => {
    await stock(bob);

    expect(await alice.inv.items.findByCode("TR-\u000148", "TOHO")).toBeNull();
  });

  it("#230: the duplicate check refuses an Item that is a twin once cleaned", async () => {
    await stock(alice);

    await expect(alice.inv.items.create({ name: "Again", brand: "TO\u0001HO", manufacturerCode: "tr-\u000048" })).rejects.toMatchObject({
      code: "duplicate",
    });
  });
});

describe("an Item stored before, still holding control characters (no backfill)", () => {
  const DIRTY = { brand: "TO\u0001HO", manufacturerCode: "TR-\u000148" };
  async function oldRow(u: U) {
    const id = crypto.randomUUID();
    await db.insert(itemTable).values({ id, userId: u.id, name: "Old", ...DIRTY });
    return id;
  }

  it("#230: it is not matched by a cleaned brand + code, so a clean Item can be made beside it", async () => {
    await oldRow(alice);

    expect(await alice.inv.items.findByCode("TR-48", "TOHO")).toBeNull();
    await expect(alice.inv.items.create({ name: "Clean", brand: "TOHO", manufacturerCode: "TR-48" })).resolves.toMatchObject({
      manufacturerCode: "TR-48",
    });
  });

  it("#230: an edit that changes neither brand nor code is saved though a clean twin exists, as for a Bead", async () => {
    const id = await oldRow(alice);
    await alice.inv.items.create({ name: "Clean", brand: "TOHO", manufacturerCode: "TR-48" });

    // The edit form posts both every time, cleaned.
    const fromForm = await alice.inv.items.update(id, { notes: "counted", brand: "TOHO", manufacturerCode: "TR-48" });
    expect(fromForm).toMatchObject({ notes: "counted", ...DIRTY });
    // An MCP update sends only what it changes.
    await expect(alice.inv.items.update(id, { notes: "again" })).resolves.toMatchObject({ notes: "again", ...DIRTY });
  });

  it("#230: near miss, a new code for such a row is checked for a twin and written", async () => {
    const id = await oldRow(alice);
    await alice.inv.items.create({ name: "Taken", brand: "TOHO", manufacturerCode: "TR-49" });

    await expect(alice.inv.items.update(id, { manufacturerCode: "TR-49" })).rejects.toMatchObject({ code: "duplicate" });
    await expect(alice.inv.items.update(id, { manufacturerCode: "TR-50" })).resolves.toMatchObject({ manufacturerCode: "TR-50" });
  });
});

/** A shop product as `importFromUrl` returns it, with only what these tests read filled in. */
const product = (brand: string, manufacturerCode: string): ImportedProduct => ({
  name: "Cobalt",
  brand,
  series: null,
  manufacturerCode,
  sku: null,
  sizeLabel: null,
  sizeMm: null,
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
  sourceUrl: "https://royal-stone.pl/cobalt",
  imageUrl: null,
  categoryPath: [],
});

describe("shop import", () => {
  it("#230: a new Item is stored without control characters, and the same product again adds stock to it", async () => {
    const first = await saveImported(alice.inv, alice.id, product("TO\u0001HO", "TR-\u000148"));
    expect(first).toMatchObject({ created: true, item: { brand: "TOHO", manufacturerCode: "TR-48", quantity: 10 } });

    const again = await saveImported(alice.inv, alice.id, product("TO\u0001HO", "TR-\u000148"));
    expect(again).toMatchObject({ created: false, item: { id: first.item.id, quantity: 20 } });
  });
});

describe("Stock import", () => {
  const apply = (u: U, code: string) => u.inv.stockImport.apply({ mode: "add", rows: [[code, 5]] });

  it("#230: a new Item made from a Bead stored with control characters gets its brand and code without them", async () => {
    const id = crypto.randomUUID();
    await db.insert(beadTable).values({ id, userId: alice.id, name: "Old", brand: "TO\u0001HO\u009f", manufacturerCode: "TR-48" });

    expect(await apply(alice, "TR-48")).toMatchObject({ created: 1 });

    const { items } = await alice.inv.items.search(itemFilterSchema.parse({}));
    expect(items).toMatchObject([{ beadId: id, brand: "TOHO", manufacturerCode: "TR-48", quantity: 5 }]);
  });

  it("#230: a brand that is only control characters becomes null there too", async () => {
    await db
      .insert(beadTable)
      .values({ id: crypto.randomUUID(), userId: alice.id, name: "Old", brand: "\u0001 \u007f", manufacturerCode: "TR-48" });

    await apply(alice, "TR-48");

    const { items } = await alice.inv.items.search(itemFilterSchema.parse({}));
    expect(items).toMatchObject([{ brand: null, manufacturerCode: "TR-48" }]);
  });
});

describe("MCP", () => {
  async function callTool(userId: string, name: string, args: Record<string, unknown>) {
    const handler = createMcpHandler(() => buildMcpServer(db, userId, "http://localhost:5173"), { legacy: "stateless" });
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
    );
    const text = await res.text();
    const data = text.split("\n").find((l) => l.startsWith("data: "));
    const { result } = JSON.parse(data ? data.slice(6) : text);
    expect(result.isError).not.toBe(true);
    return result.structuredContent as Record<string, unknown>;
  }

  it("#230: create_item and update_item store the cleaned text, and get_item finds it by input with control characters", async () => {
    const created = await callTool(alice.id, "create_item", { name: "Stock", brand: "TO\u0001HO", manufacturerCode: "TR-\u000148" });
    const id = created.id as string;
    expect(await alice.inv.items.get(id)).toMatchObject({ brand: "TOHO", manufacturerCode: "TR-48" });

    const found = await callTool(alice.id, "get_item", { manufacturerCode: "TR-\u000148", brand: "TO\u0001HO" });
    expect(found.id).toBe(id);

    await callTool(alice.id, "update_item", { id, brand: "MIYU\u0001KI", manufacturerCode: "\u0001" });
    expect(await alice.inv.items.get(id)).toMatchObject({ brand: "MIYUKI", manufacturerCode: null });
  });
});
