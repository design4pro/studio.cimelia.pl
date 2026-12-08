// The upper limit of the stock of an Item: no single amount and no resulting total passes MAX_STOCK_AMOUNT, whoever
// writes it. MCP callers are third-party OAuth agents, so the tool is the first path tested.
// With it, the other bounds of a stock: the floor of a removal, an Item already stored as Infinity, a tiny package size.
import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { eq, sql } from "drizzle-orm";
import i18next from "i18next";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReasonBadge } from "~/components/stock-import/preview-step";
import type { ItemInput } from "~/lib/schemas";
import resources from "~/locales";
import { action as itemAction } from "~/routes/item";
import { action as newItemAction } from "~/routes/item-new";
import { createDb } from "~/server/db/client";
import { item as itemTable, shoppingItem, user } from "~/server/db/schema";
import { importFromUrl, type ImportedProduct } from "~/server/import";
import { inventory, type Inventory } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";
import { sessionContext } from "~/server/session";
import { makeBead, makeDesign } from "./design-materials-fixtures";

// The shop page is faked: nothing here touches the network.
vi.mock("~/server/import", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/server/import")>()),
  importFromUrl: vi.fn(),
}));

const db = createDb(env.DB);

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return inventory(db, id);
}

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
  // The SDK may answer a validation failure as a JSON-RPC error instead of an isError result.
  if (msg.error) return { isError: true, text: String(msg.error.message ?? "") };
  return { isError: msg.result.isError === true, text: String(msg.result.content?.[0]?.text ?? "") };
}

async function i18nFor(lng: string) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ resources, lng, fallbackLng: false, interpolation: { escapeValue: false } });
  return i18n;
}

let userId: string;
let inv: Inventory;

beforeEach(async () => {
  userId = `limits-${crypto.randomUUID()}`;
  inv = await makeUser(userId);
});

/** An Item holding `quantity`, written past the input limits like a row stored before them. */
async function holding(quantity: number, fields: Partial<ItemInput> = {}) {
  const item = await inv.items.create({ name: `Item ${crypto.randomUUID()}`, ...fields });
  // D1 binds an infinity as NULL, so those are written as SQLite spells them.
  const value = quantity === Infinity ? sql`9e999` : quantity === -Infinity ? sql`-9e999` : quantity;
  await db.update(itemTable).set({ quantity: value }).where(eq(itemTable.id, item.id));
  return item.id;
}

const stockOf = async (id: string) => (await inv.items.get(id))?.quantity;
const movementsOf = async (id: string) => (await inv.items.movements(id)).map((m) => [m.delta, m.quantityAfter]);

describe("adjust_stock up to the limit of an Item", () => {
  const adjust = (id: string, delta: number) => callTool(userId, "adjust_stock", { id, delta, reason: "adjustment" });

  it("takes an addition that reaches the limit and refuses one that passes it", async () => {
    const id = await holding(999_999);

    const over = await adjust(id, 1.001);
    expect(over).toEqual({ isError: true, text: "Too much stock: an item holds at most 1000000 g" });
    expect(await stockOf(id)).toBe(999_999);
    expect(await movementsOf(id)).toEqual([]);

    expect((await adjust(id, 1)).isError).toBe(false);
    expect(await stockOf(id)).toBe(1_000_000);
    expect(await movementsOf(id)).toEqual([[1, 1_000_000]]);
  });

  it("lets only one of two additions through when together they pass the limit", async () => {
    const id = await holding(999_000);

    const answers = await Promise.all([adjust(id, 600), adjust(id, 600)]);

    expect(answers.map((a) => a.isError).sort()).toEqual([false, true]);
    expect(await stockOf(id)).toBe(999_600);
    expect(await movementsOf(id)).toEqual([[600, 999_600]]);
  });

  it("always takes a removal from an Item already over the limit", async () => {
    const id = await holding(5_000_000);

    expect((await adjust(id, 1)).isError).toBe(true);
    expect((await adjust(id, -1_000_000)).isError).toBe(false);
    expect(await stockOf(id)).toBe(4_000_000);
    expect(await movementsOf(id)).toEqual([[-1_000_000, 4_000_000]]);
  });
});

describe("adjust_stock down to an empty Item", () => {
  const remove = (id: string, amount: number) => callTool(userId, "adjust_stock", { id, delta: -amount, reason: "used" });

  it("takes a removal that empties the Item and refuses one that passes zero", async () => {
    const id = await holding(5);

    expect(await remove(id, 5.001)).toEqual({ isError: true, text: "Not enough stock: 5 g available, tried to remove 5.001" });
    expect(await movementsOf(id)).toEqual([]);

    expect((await remove(id, 5)).isError).toBe(false);
    expect(await stockOf(id)).toBe(0);
    expect(await movementsOf(id)).toEqual([[-5, 0]]);
  });

  it("lets only one of two removals through when together they pass zero, and names what is left", async () => {
    const id = await holding(5);

    const answers = await Promise.all([remove(id, 4), remove(id, 4)]);

    expect(answers.filter((a) => a.isError)).toEqual([{ isError: true, text: "Not enough stock: 1 g available, tried to remove 4" }]);
    expect(await stockOf(id)).toBe(1);
    expect(await movementsOf(id)).toEqual([[-4, 1]]);
  });

  it("takes an addition to an Item already stored negative, and no removal", async () => {
    const id = await holding(-5);

    expect((await remove(id, 1)).isError).toBe(true);
    expect((await callTool(userId, "adjust_stock", { id, delta: 2, reason: "purchase" })).isError).toBe(false);
    expect(await stockOf(id)).toBe(-3);
    expect(await movementsOf(id)).toEqual([[2, -3]]);
  });
});

describe("adjustStock whose write finds no Item", () => {
  /** The user's item service, with the Item deleted after its read and before its batch. */
  function deletingBeforeTheWrite(id: string) {
    const raced = createDb(env.DB);
    const batch = raced.batch.bind(raced);
    raced.batch = (async (statements: Parameters<typeof batch>[0]) => {
      await db.delete(itemTable).where(eq(itemTable.id, id));
      return batch(statements);
    }) as typeof batch;
    return inventory(raced, userId).items;
  }

  it.each([
    ["a removal", -1],
    ["an addition", 1],
  ])("answers `not_found`, not `limit`, for %s", async (_, delta) => {
    const id = await holding(5);

    await expect(deletingBeforeTheWrite(id).adjustStock(id, { delta, reason: "adjustment" })).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("items.update corrects a stored quantity", () => {
  it("sets a valid quantity when the change is more than one delta takes", async () => {
    const id = await holding(5_000_000);

    expect((await inv.items.update(id, { quantity: 10 })).quantity).toBe(10);
    expect(await movementsOf(id)).toEqual([[-4_999_990, 10]]);
  });

  // At 1e20 `10 - quantity` rounds to `-quantity`, so a delta would leave 0. Infinity is what the old inputs could store
  // (D1 reads it back as null); the movement that repairs it counts from 0.
  it.each([
    ["1e20", 1e20, 10, -1e20],
    ["Infinity", Infinity, 10, 10],
    ["Infinity (counted as empty)", Infinity, 0, 0],
    ["-Infinity", -Infinity, 10, 10],
  ])("sets a valid quantity on a row holding %s", async (_, stored, quantity, delta) => {
    const id = await holding(stored);

    await inv.items.update(id, { quantity });

    expect(await stockOf(id)).toBe(quantity);
    expect(await movementsOf(id)).toEqual([[delta, quantity]]);
  });

  it("refuses a quantity over the limit", async () => {
    const id = await holding(5);

    await expect(inv.items.update(id, { quantity: 1_000_001 })).rejects.toMatchObject({ code: "invalid", field: "quantity" });
    expect(await stockOf(id)).toBe(5);
  });

  it("does not reach another user's Item", async () => {
    const id = await holding(5);
    const other = await makeUser(`limits-b-${crypto.randomUUID()}`);

    await expect(other.items.update(id, { quantity: 10 })).rejects.toMatchObject({ code: "not_found" });
    await expect(other.items.adjustStock(id, { delta: 1, reason: "purchase" })).rejects.toMatchObject({ code: "not_found" });
    expect(await stockOf(id)).toBe(5);
    expect(await movementsOf(id)).toEqual([]);
  });
});

describe("a Bulk top-up by one package", () => {
  const topUp = (ids: string[]) => inv.bulk(ids, { type: "topUpOnePackage" });

  it("skips the Items the package would take past the limit", async () => {
    const reaches = await holding(999_900, { packageSize: 100 });
    const passes = await holding(999_900, { packageSize: 100.001 });
    const over = await holding(2_000_000, { packageSize: 1 });

    expect(await topUp([reaches, passes, over])).toEqual({ changed: 1, skipped: [{ reason: "over_limit", count: 2 }] });

    expect([await stockOf(reaches), await stockOf(passes), await stockOf(over)]).toEqual([1_000_000, 999_900, 2_000_000]);
    expect([await movementsOf(reaches), await movementsOf(passes), await movementsOf(over)]).toEqual([[[100, 1_000_000]], [], []]);
  });

  it("adds one package once when two top-ups at once have room for one", async () => {
    const id = await holding(999_900, { packageSize: 60 });

    const results = await Promise.all([topUp([id]), topUp([id])]);

    expect(results.map((r) => r.changed).sort()).toEqual([0, 1]);
    expect(await stockOf(id)).toBe(999_960);
    expect(await movementsOf(id)).toEqual([[60, 999_960]]);
  });
});

describe("adding a bought Shopping list row to stock", () => {
  /** A bought row of 100 g of a Bead whose linked Item holds `quantity`. */
  async function boughtRow(quantity: number) {
    const { bead, itemId } = await makeBead({ inv }, { code: "TL-01", item: { quantity: 0 } });
    await db.update(itemTable).set({ quantity }).where(eq(itemTable.id, itemId!));
    const [row] = await db
      .insert(shoppingItem)
      .values({ userId, beadId: bead.id, quantity: 100, unit: "g", boughtAt: new Date() })
      .returning();
    return { rowId: row.id, itemId: itemId! };
  }

  it("takes a row that reaches the limit", async () => {
    const { rowId, itemId } = await boughtRow(999_900);

    expect((await inv.shopping.addBoughtToStock(rowId)).item.quantity).toBe(1_000_000);
    expect(await movementsOf(itemId)).toEqual([[100, 1_000_000]]);
    expect(await inv.shopping.list()).toEqual([]);
  });

  it("refuses a row that passes the limit and leaves it on the list", async () => {
    const { rowId, itemId } = await boughtRow(999_901);

    await expect(inv.shopping.addBoughtToStock(rowId)).rejects.toMatchObject({ code: "limit" });
    expect(await stockOf(itemId)).toBe(999_901);
    expect(await movementsOf(itemId)).toEqual([]);
    expect((await inv.shopping.list()).map((r) => r.id)).toEqual([rowId]);
  });

  it("lets only one of it and an adjustment at once through when together they pass the limit", async () => {
    const { rowId, itemId } = await boughtRow(999_800);

    const results = await Promise.allSettled([
      inv.shopping.addBoughtToStock(rowId),
      inv.items.adjustStock(itemId, { delta: 150, reason: "purchase" }),
    ]);

    expect(results.filter((r) => r.status === "rejected")).toMatchObject([{ reason: { code: "limit" } }]);
    const added = results[0].status === "fulfilled" ? 100 : 150;
    expect(await stockOf(itemId)).toBe(999_800 + added);
    expect(await movementsOf(itemId)).toEqual([[added, 999_800 + added]]);
    expect(await inv.shopping.list()).toHaveLength(added === 100 ? 0 : 1);
  });
});

describe("ADR 0001: the Undo of a Deduction is not held to the limit", () => {
  it("takes an Item over it by what the Deduction subtracted and no more", async () => {
    // 250 beads at 100 a gram: the Deduction takes 2.5 g.
    const { bead, itemId } = await makeBead({ inv }, { code: "UL-01", bpg: 100, item: { quantity: 1_000_000 } });
    const design = await makeDesign({ inv }, [{ kind: "bead", beadId: bead.id }], [250], "Full jar");
    await inv.designs.deductStock(design.id);
    await inv.items.adjustStock(itemId!, { delta: 2.5, reason: "purchase" });

    await inv.designs.undoDeduction(design.id);

    expect(await stockOf(itemId!)).toBe(1_000_002.5);
    expect((await movementsOf(itemId!)).filter(([, after]) => after > 1_000_000)).toEqual([[2.5, 1_000_002.5]]);
  });
});

describe("a Stock import", () => {
  const coded = (code: string, quantity: number, fields: Partial<ItemInput> = {}) =>
    holding(quantity, { brand: "TOHO", manufacturerCode: code, ...fields });

  it("leaves out as over_limit the Add rows that pass the limit, in the preview and in the apply", async () => {
    const reaches = await coded("A", 999_900);
    const passes = await coded("B", 999_900);
    const unreadable = await coded("C", Infinity);
    await inv.beads.create({ name: "Bead D", brand: "TOHO", manufacturerCode: "D" });
    await inv.beads.create({ name: "Bead E", brand: "TOHO", manufacturerCode: "E" });
    const input = {
      mode: "add" as const,
      rows: [
        ["A", 100],
        ["B", 100.001],
        ["C", 1],
        ["D", 1_000_000],
        ["E", 1_000_001],
        // An over_limit row takes nothing, so a later row for the same Item still applies.
        ["B", 50],
      ] as [string, number][],
    };
    const outcomes = ["item", "over_limit", "over_limit", "new_item", "over_limit", "item"];

    expect((await inv.stockImport.preview(input)).rows.map((r) => (r.outcome === "unmatched" ? r.reason : r.outcome))).toEqual(outcomes);
    const result = await inv.stockImport.apply(input);

    expect(result).toMatchObject({ changed: 2, created: 1 });
    expect(result.unmatched.map((r) => [r.code, r.reason])).toEqual([
      ["B", "over_limit"],
      ["C", "over_limit"],
      ["E", "over_limit"],
    ]);
    expect([await stockOf(reaches), await stockOf(passes), await stockOf(unreadable)]).toEqual([1_000_000, 999_950, null]);
  });

  it("lets Set lower a quantity that is over the limit, and refuses to raise one past it", async () => {
    const lowered = await coded("A", 5_000_000);
    const toValid = await coded("B", Infinity);
    const kept = await coded("C", 5_000_000);
    const raised = await coded("D", 10);
    const result = await inv.stockImport.apply({
      mode: "set",
      rows: [
        ["A", 2_000_000],
        ["B", 10],
        ["C", 5_000_000],
        ["D", 1_000_001],
      ],
    });

    expect(result).toMatchObject({ changed: 2, unmatched: [{ code: "D", reason: "over_limit" }] });
    expect([await stockOf(lowered), await stockOf(toValid), await stockOf(kept), await stockOf(raised)]).toEqual([
      2_000_000, 10, 5_000_000, 10,
    ]);
  });
});

describe("adjust_stock on an Item stored as Infinity", () => {
  it.each([
    ["an addition", Infinity, 5],
    ["a removal", Infinity, -5],
    ["an addition to a stored -Infinity", -Infinity, 5],
    ["a removal from a stored -Infinity", -Infinity, -5],
  ])("refuses %s and says to set the counted quantity in the app", async (_, stored, delta) => {
    const id = await holding(stored);

    expect(await callTool(userId, "adjust_stock", { id, delta, reason: "adjustment" })).toEqual({
      isError: true,
      text: 'The stored stock of this item is not a number, so nothing can be added or removed. Count it and set the quantity in the app: edit the item, or use Stock import "Set stock".',
    });
    expect(await stockOf(id)).toBe(null);
    expect(await movementsOf(id)).toEqual([]);
  });

  it("answers another user `not_found`", async () => {
    const id = await holding(Infinity);
    const other = await makeUser(`limits-b-${crypto.randomUUID()}`);

    await expect(other.items.adjustStock(id, { delta: -5, reason: "used" })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe('a Stock import "Set" on an Item stored as Infinity', () => {
  it("counts the movement from 0, and writes one even when it sets 0", async () => {
    const coded = (code: string, quantity: number) => holding(quantity, { brand: "TOHO", manufacturerCode: code });
    const counted = await coded("A", Infinity);
    const emptied = await coded("B", Infinity);
    const empty = await coded("C", 0);
    const negative = await coded("D", -Infinity);

    const result = await inv.stockImport.apply({
      mode: "set",
      rows: [
        ["A", 10],
        ["B", 0],
        ["C", 0],
        ["D", 7],
      ],
    });

    expect(result).toMatchObject({ changed: 3, unmatched: [] });
    expect([await stockOf(counted), await stockOf(emptied), await stockOf(empty), await stockOf(negative)]).toEqual([10, 0, 0, 7]);
    expect([await movementsOf(counted), await movementsOf(emptied), await movementsOf(empty)]).toEqual([[[10, 10]], [[0, 0]], []]);
    expect(await movementsOf(negative)).toEqual([[7, 7]]);
  });
});

describe("adding a shop package to an Item from /items/new", () => {
  async function addToExisting(packageSize: number) {
    vi.mocked(importFromUrl).mockResolvedValue({
      name: "Seed beads",
      brand: "TOHO",
      manufacturerCode: "SHOP-1",
      unit: "g",
      packageSize,
      sourceUrl: "https://shop.example/product.html",
      categoryPath: [],
    } as unknown as ImportedProduct);
    const body = new FormData();
    body.set("intent", "addToExisting");
    body.set("url", "https://shop.example/product.html");
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    const request = new Request("http://localhost/items/new", { method: "POST", body });
    return newItemAction({ request, params: {}, context } as never);
  }

  it.each([
    ["limit", "the Item has no room for it", 10, 409],
    ["invalid", "the package is over the limit by itself", 2_000_000, 400],
  ])("answers `%s` and adds nothing when %s", async (error, _, packageSize, status) => {
    const id = await holding(999_999, { brand: "TOHO", manufacturerCode: "SHOP-1" });

    expect(await addToExisting(packageSize)).toMatchObject({ data: { intent: "addToExisting", error }, init: { status } });
    expect(await stockOf(id)).toBe(999_999);
    expect(await movementsOf(id)).toEqual([]);
  });

  it.each([
    [
      "en",
      "The stored quantity isn't a valid number, so nothing can be added or removed. Count what you have, then set the quantity on the “Edit item” tab or with “Import stock” in “Set stock” mode.",
    ],
    [
      "pl",
      "Zapisana ilość nie jest poprawną liczbą, więc nie da się nic dodać ani odjąć. Policz, ile masz, i wpisz ilość w zakładce „Edytuj produkt” albo użyj „Importuj stany” w trybie „Ustaw stan”.",
    ],
  ])("says in %s to set the quantity when the Item is stored as Infinity", async (lng, words) => {
    await holding(Infinity, { brand: "TOHO", manufacturerCode: "SHOP-1" });

    const answer = (await addToExisting(10)) as unknown as { data: { message: "item.errors.unreadable_stock" }; init: unknown };

    expect(answer).toMatchObject({ data: { intent: "addToExisting", error: "unreadable_stock" }, init: { status: 409 } });
    expect((await i18nFor(lng)).t(answer.data.message)).toBe(words);
  });

  // The page has no form to check after this action, so the failure does not ask for that.
  it.each([
    ["en", "Couldn't add the package. Open the item in your stock and change the amount there."],
    ["pl", "Nie udało się dodać opakowania. Otwórz ten produkt w magazynie i tam zmień stan."],
  ])("says in %s what to do when the package cannot be added", async (lng, message) => {
    await holding(5, { brand: "TOHO", manufacturerCode: "SHOP-1" });

    const answer = (await addToExisting(2_000_000)) as unknown as { data: { message: "import.addFailed" } };

    expect((await i18nFor(lng)).t(answer.data.message)).toBe(message);
  });
});

describe("a Stock import preview row over the limit", () => {
  it.each([
    ["en", "Stock would pass 1,000,000"],
    ["pl", "Stan przekroczyłby 1\u00a0000\u00a0000"],
  ])("names the limit in %s", async (lng, words) => {
    const row = { code: "A", brand: null, outcome: "unmatched" as const, reason: "over_limit" as const };

    const html = renderToString(createElement(I18nextProvider, { i18n: await i18nFor(lng) }, createElement(ReasonBadge, { row })));

    expect(html).toContain(words);
  });
});

describe("adjust_stock with a huge delta", () => {
  it("two calls leave the stored quantity as it was", async () => {
    const item = await inv.items.create({ name: "Seed beads", quantity: 5 });
    const call = () => callTool(userId, "adjust_stock", { id: item.id, delta: 1e308, reason: "purchase" });
    const answers = [await call(), await call()];

    // Before the limit both calls went through and the total was Infinity, which D1 reads back as null.
    expect((await inv.items.get(item.id))?.quantity).toBe(5);
    expect(answers.map((a) => a.isError)).toEqual([true, true]);
  });
});

describe("the smallest package size", () => {
  const create = (packageSize: number) => callTool(userId, "create_item", { name: `Pack ${packageSize}`, packageSize });

  it("takes 0 (no package size) and 0.001 and up, and nothing between, on an Item", async () => {
    expect([(await create(0)).isError, (await create(0.001)).isError]).toEqual([false, false]);
    for (const packageSize of [5e-324, 0.0009]) {
      const answer = await create(packageSize);
      expect(answer.isError).toBe(true);
      expect(answer.text).toContain("Package size is 0 (none) or at least 0.001");
    }
    const { id } = await inv.items.create({ name: "Edited", packageSize: 1 });
    await expect(inv.items.update(id, { packageSize: 0.0009 })).rejects.toMatchObject({ code: "invalid", field: "packageSize" });
    expect((await inv.items.get(id))?.packageSize).toBe(1);
  });

  it("holds a Bead to the same rule", async () => {
    await expect(inv.beads.create({ name: "Tiny", packageSize: 0.0009 })).rejects.toMatchObject({ code: "invalid", field: "packageSize" });
    const { id } = await inv.beads.create({ name: "None", packageSize: 0 });
    await expect(inv.beads.update(id, { packageSize: 5e-324 })).rejects.toMatchObject({ code: "invalid", field: "packageSize" });
    expect((await inv.beads.update(id, { packageSize: 0.001 })).packageSize).toBe(0.001);
  });
});

describe("a package size stored before the minimum", () => {
  /** An Item of 1 g at 2 a package, with a package size written past the input rule. */
  async function stored(packageSize: number) {
    const { id } = await inv.items.create({ name: `Stored ${packageSize}`, quantity: 1, price: 2 });
    await db.update(itemTable).set({ packageSize }).where(eq(itemTable.id, id));
    return id;
  }

  it("counts one under 0.001 as no package size in the inventory value", async () => {
    await stored(5e-324);
    await stored(0.0009);
    await stored(0);
    await stored(0.001);

    // Only the last has a package: 1 g is 1000 packages of 0.001, at 2 each.
    expect((await inv.items.summary()).estimatedValue).toBe(2000);
  });

  it("keeps a stored 0 working: the page's form reads it, edits the Item and sends it back", async () => {
    const id = await stored(0);
    const body = new FormData();
    body.set("intent", "update");
    body.set("name", "Renamed");
    body.set("packageSize", String((await inv.items.get(id))?.packageSize));
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);

    const answer = await itemAction({
      request: new Request(`http://localhost/items/${id}`, { method: "POST", body }),
      params: { id },
      context,
    } as never);

    expect(answer).toEqual({ ok: true, toast: "saved" });
    expect(await inv.items.get(id)).toMatchObject({ name: "Renamed", packageSize: 0 });
  });
});
