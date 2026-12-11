// How a per-user cap (issue #229) reaches the user: the MCP tool result, what a route's action answers, what the
// browser's own requests make of the answer, and the message in both languages. These run against the real caps, so the
// rows are seeded in SQL.
import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import i18next from "i18next";
import { RouterContextProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { uploadReference } from "~/components/designer/reference-image-requests";
import { requestStockApply } from "~/components/stock-import/requests";
import { capMessage } from "~/lib/cap-message";
import resources from "~/locales";
import { action as newBeadAction } from "~/routes/catalog-new";
import { action as newItemAction } from "~/routes/item-new";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { importFromUrl, type ImportedProduct } from "~/server/import";
import { inventory } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";
import { sessionContext } from "~/server/session";
// The shop page of test/mcp-catalog.test.ts (source URL below).
import royalStone from "./fixtures/royal-stone-toho-round-8-0-cobalt.html?raw";

const SHOP_URL = "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html";

// The shop page is faked: nothing here touches the network.
vi.mock("~/server/import", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/server/import")>()),
  importFromUrl: vi.fn(),
}));

const db = createDb(env.DB);

async function makeUser() {
  const id = `cap-surface-${crypto.randomUUID()}`;
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return { id, inv: inventory(db, id) };
}

/** `?1` rows, numbered `i`, for the user `?2`. */
const NUMBERS = "with recursive n(i) as (select 1 union all select i + 1 from n where i < ?1)";
const seedItems = (userId: string, n: number) =>
  env.DB.prepare(`${NUMBERS} insert into item (id, user_id, name) select ?2 || '-i' || i, ?2, 'Seeded ' || i from n`).bind(n, userId).run();
const seedBeads = (userId: string, n: number) =>
  env.DB.prepare(`${NUMBERS} insert into bead (id, user_id, name) select ?2 || '-b' || i, ?2, 'Seeded ' || i from n`).bind(n, userId).run();
const seedMovements = (userId: string, itemId: string, n: number) =>
  env.DB.prepare(
    `${NUMBERS} insert into stock_movement (id, user_id, item_id, delta, quantity_after, reason, occurred_at)
     select ?2 || '-m' || i, ?2, ?3, 1, 1, 'adjustment', 0 from n`,
  )
    .bind(n, userId, itemId)
    .run();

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
  const dataLine = text.split("\n").find((l) => l.startsWith("data: "));
  const msg = JSON.parse(dataLine ? dataLine.slice(6) : text);
  return { isError: msg.result.isError === true, text: String(msg.result.content?.[0]?.text ?? "") };
}

const shopPage: ImportedProduct = {
  name: "Toho Round 8/0",
  brand: "TOHO",
  series: "Round",
  manufacturerCode: "TR-08-8",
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
  sourceUrl: "https://shop.example/p/1",
  imageUrl: null,
};

describe("the caps in MCP tool results", () => {
  it("create_item takes the 5000th Item and says why it refuses the next one", async () => {
    const { id } = await makeUser();
    await seedItems(id, 4_999);

    expect(await callTool(id, "create_item", { name: "The 5000th" })).toMatchObject({ isError: false });
    expect(await callTool(id, "create_item", { name: "One too many" })).toEqual({
      isError: true,
      text: expect.stringContaining("You can have at most 5000 items, archived ones included."),
    });
  });

  it("import_to_catalog says why it refuses the 5001st Bead", async () => {
    const { id } = await makeUser();
    await seedBeads(id, 5_000);
    // The tool holds the real importer, so the page itself is faked: nothing here touches the network.
    const page = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        (async () => new Response(royalStone, { headers: { "content-type": "text/html; charset=utf-8" } })) as typeof fetch,
      );

    expect(await callTool(id, "import_to_catalog", { url: SHOP_URL, save: true })).toEqual({
      isError: true,
      text: expect.stringContaining("Your catalog can hold at most 5000 beads. Delete one to add another."),
    });
    page.mockRestore();
  });

  it("adjust_stock takes the 100000th movement and says why it refuses the next one", async () => {
    const { id, inv } = await makeUser();
    const item = await inv.items.create({ name: "Busy" });
    await seedMovements(id, item.id, 99_999);
    const adjust = () => callTool(id, "adjust_stock", { id: item.id, delta: 1, reason: "adjustment" });

    expect(await adjust()).toMatchObject({ isError: false });
    expect(await adjust()).toEqual({
      isError: true,
      text: expect.stringContaining("Your stock history can hold at most 100000 changes across all items"),
    });
  });
});

describe("the caps in what a route's action answers", () => {
  type Answer = { data: Record<string, unknown>; init: ResponseInit | null };

  async function post(action: (args: never) => Promise<unknown>, userId: string, path: string, fields: Record<string, string>) {
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    const request = new Request(`http://localhost${path}`, { method: "POST", body: new URLSearchParams(fields) });
    return (await action({ request, params: {}, context } as never)) as Answer;
  }

  it("/items/new keeps the form and names the cap, for a new Item", async () => {
    const { id } = await makeUser();
    await seedItems(id, 5_000);

    const answer = await post(newItemAction, id, "/items/new", { intent: "create", name: "One too many", unit: "g" });

    expect(answer.init?.status).toBe(409);
    expect(answer.data).toMatchObject({ intent: "create", cap: "items", values: { name: "One too many" } });
  });

  it("/items/new names the cap, not the stock limit, when a shop package is refused", async () => {
    const { id, inv } = await makeUser();
    const item = await inv.items.create({ name: "Busy", brand: shopPage.brand, manufacturerCode: shopPage.manufacturerCode });
    await seedMovements(id, item.id, 100_000);
    vi.mocked(importFromUrl).mockResolvedValue(shopPage);

    const answer = await post(newItemAction, id, "/items/new", { intent: "addToExisting", url: "https://shop.example/p/1" });

    expect(answer.init?.status).toBe(409);
    expect(answer.data).toMatchObject({ error: "limit", cap: "stockMovements", message: "caps.stockMovements" });
  });

  it("/catalog/new keeps the form and names the cap, by hand and from a shop page", async () => {
    const { id } = await makeUser();
    await seedBeads(id, 5_000);
    vi.mocked(importFromUrl).mockResolvedValue(shopPage);

    const byHand = await post(newBeadAction, id, "/catalog/new", { intent: "create", name: "One too many", unit: "g" });
    const imported = await post(newBeadAction, id, "/catalog/new", { intent: "saveImport", url: "https://shop.example/p/1" });

    expect(byHand.init?.status).toBe(409);
    expect(byHand.data).toMatchObject({ intent: "create", cap: "beads", values: { name: "One too many" } });
    expect(imported.init?.status).toBe(409);
    expect(imported.data).toMatchObject({ intent: "saveImport", cap: "beads", preview: { url: "https://shop.example/p/1" } });
  });
});

describe("the caps in the browser's own requests", () => {
  const answering = (body: object) => (async () => Response.json(body, { status: 409 })) as typeof fetch;

  it("a Stock import refused by a cap is not reported as a conflict", async () => {
    const input = { mode: "add" as const, rows: [] };

    expect(await requestStockApply(input, answering({ error: "limit", field: "stockMovements" }))).toEqual({
      ok: false,
      reason: "stockMovements",
    });
    expect(await requestStockApply(input, answering({ error: "conflict" }))).toEqual({ ok: false, reason: "conflict" });
  });

  it("a Reference image refused by the cap on images says so", async () => {
    const upload = (body: object) => uploadReference("d1", new Blob(), { x: 0, y: 0, scale: 1 }, answering(body));

    expect(await upload({ error: "limit", field: "images" })).toBe("image_cap");
    expect(await upload({ error: "limit" })).toBe("failed");
  });
});

describe("the message of a cap", () => {
  async function tFor(lng: "en" | "pl") {
    const i18n = i18next.createInstance();
    await i18n.init({ resources, lng, fallbackLng: false, interpolation: { escapeValue: false } });
    return i18n.t;
  }
  const refusal = (field: string) => ({ error: "limit", field });

  it.each([
    [
      "items",
      "You can have at most 5,000 items, archived ones included.",
      "Możesz mieć najwyżej 5000 produktów, łącznie z zarchiwizowanymi.",
    ],
    [
      "beads",
      "Your catalog can hold at most 5,000 beads. Delete one to add another.",
      "W katalogu może być najwyżej 5000 koralików. Usuń któryś, żeby dodać nowy.",
    ],
    [
      "stockMovements",
      "Your stock history can hold at most 100,000 changes across all items, so this change can't be saved.",
      "Historia stanu wszystkich produktów może mieć łącznie najwyżej 100 000 zmian, więc tej zmiany nie da się zapisać.",
    ],
    [
      "images",
      "You can have at most 1,000 photos. Remove one to add another.",
      "Możesz mieć najwyżej 1000 zdjęć. Usuń któreś, żeby dodać nowe.",
    ],
  ])("%s, in English and Polish", async (cap, en, pl) => {
    expect(capMessage(await tFor("en"), "en", refusal(cap))).toBe(en);
    expect(capMessage(await tFor("pl"), "pl", refusal(cap))).toBe(pl);
  });

  it("is only for a refusal by a cap", async () => {
    const t = await tFor("en");
    // The stock limit of one Item and the cap on Designs are `limit` too, with no field.
    expect(capMessage(t, "en", { error: "limit" })).toBeNull();
    expect(capMessage(t, "en", { error: "invalid", field: "items" })).toBeNull();
    expect(capMessage(t, "en", { error: "limit", field: "quantity" })).toBeNull();
    expect(capMessage(t, "en", { error: "limit", field: "toString" })).toBeNull();
    expect(capMessage(t, "en", { ok: true })).toBeNull();
    expect(capMessage(t, "en", undefined)).toBeNull();
  });
});
