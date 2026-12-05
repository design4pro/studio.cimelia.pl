import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { beforeEach, describe, expect, it } from "vitest";
import { itemInputSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";

const db = createDb(env.DB);

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return inventory(db, id);
}

type Fields = {
  name: string;
  quantity: number;
  minQuantity?: number;
  packageSize?: number;
  price?: number;
  currency?: "PLN" | "EUR" | "USD";
};
const make = (f: Fields) => itemInputSchema.parse({ unit: "g", ...f });

// Calls the real low_stock_report tool through buildMcpServer, without OAuth.
async function callLowStockReport(userId: string) {
  const handler = createMcpHandler(() => buildMcpServer(db, userId, "http://localhost:5173"), { legacy: "stateless" });
  const res = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "low_stock_report", arguments: {} },
      }),
    }),
  );
  const text = await res.text();
  const dataLine = text.split("\n").find((l) => l.startsWith("data: "));
  const msg = JSON.parse(dataLine ? dataLine.slice(6) : text);
  expect(msg.result?.isError).toBeFalsy();
  return msg.result.structuredContent as {
    items: Record<string, any>[];
    totals: { amount: number; currency: string }[];
    skippedCount: number;
  };
}

describe("low stock report", () => {
  let aliceId: string;
  let bobId: string;
  let alice: Awaited<ReturnType<typeof makeUser>>;
  let bob: Awaited<ReturnType<typeof makeUser>>;

  beforeEach(async () => {
    aliceId = `alice-${crypto.randomUUID()}`;
    bobId = `bob-${crypto.randomUUID()}`;
    alice = await makeUser(aliceId);
    bob = await makeUser(bobId);
  });

  // Created in the opposite order of the expected report, with names that sort the opposite way,
  // so only ordering by quantity gives the expected order.
  async function seedD1() {
    await alice.items.create(make({ name: "Well stocked", quantity: 20, minQuantity: 5, packageSize: 10, price: 4.3 }));
    await alice.items.create(make({ name: "Alpha skipped", quantity: 4, minQuantity: 5, packageSize: 10 }));
    return alice.items.create(make({ name: "Zeta costed", quantity: 3, minQuantity: 12, packageSize: 10, price: 4.3, currency: "PLN" }));
  }

  it("D1 reports low-stock items with cost, totals and skipped count", async () => {
    await seedD1();
    const report = await alice.items.lowStockReport();
    expect(report.items.map((i) => i.name)).toEqual(["Zeta costed", "Alpha skipped"]);
    expect(report.items[0]).toMatchObject({ toBuy: 21, packs: 3, restockCost: { amount: 12.9, currency: "PLN" } });
    expect(report.items[1]).toMatchObject({ toBuy: 6, packs: 1, restockCost: null });
    expect(report.totals).toEqual([{ amount: 12.9, currency: "PLN" }]);
    expect(report.skippedCount).toBe(1);
  });

  it("D1b items with the same quantity are ordered by name", async () => {
    for (const [name, quantity] of [
      ["Beta", 2],
      ["Zulu", 1],
      ["Alpha", 2],
    ] as const) {
      await alice.items.create(make({ name, quantity, minQuantity: 5, packageSize: 10, price: 1 }));
    }
    const report = await alice.items.lowStockReport();
    expect(report.items.map((i) => i.name)).toEqual(["Zulu", "Alpha", "Beta"]);
  });

  it("D2 archived items are excluded", async () => {
    const costed = await seedD1();
    await alice.items.setArchived(costed.id, true);
    const report = await alice.items.lowStockReport();
    expect(report.items).toHaveLength(1);
    expect(report.totals).toEqual([]);
  });

  it("D3 another user sees nothing", async () => {
    await seedD1();
    expect(await bob.items.lowStockReport()).toEqual({ items: [], totals: [], skippedCount: 0 });
  });

  describe("205 items", () => {
    async function seed205() {
      for (let i = 0; i < 205; i++) {
        await alice.items.create(
          make({ name: `Bead ${String(i).padStart(3, "0")}`, quantity: 0, minQuantity: 5, packageSize: 10, price: 1, currency: "PLN" }),
        );
      }
    }

    it("D4 has no 200-item limit", async () => {
      await seed205();
      const report = await alice.items.lowStockReport();
      expect(report.items).toHaveLength(205);
      expect(report.totals).toEqual([{ amount: 205, currency: "PLN" }]);
      expect(report.skippedCount).toBe(0);
    });

    it("D5 search still pages at 200 and reports the full total", async () => {
      await seed205();
      const res = await alice.items.search({ lowStock: true, sort: "quantity", limit: 200, offset: 0 });
      expect(res.items).toHaveLength(200);
      expect(res.total).toBe(205);
    });
  });

  it("M1 low_stock_report returns the same numbers as the service", async () => {
    await seedD1();
    const svc = await alice.items.lowStockReport();
    const mcp = await callLowStockReport(aliceId);
    expect(mcp.totals).toEqual(svc.totals);
    expect(mcp.skippedCount).toBe(svc.skippedCount);
    expect(mcp.items).toHaveLength(svc.items.length);
    svc.items.forEach((s, i) => {
      expect(mcp.items[i].id).toBe(s.id);
      expect(mcp.items[i].toBuy).toBe(s.toBuy);
      expect(mcp.items[i].packs).toBe(s.packs);
      expect(mcp.items[i].restockCost).toEqual(s.restockCost);
    });
  });

  it("M2 keeps every field it returned before", async () => {
    const costed = await seedD1();
    const mcp = await callLowStockReport(aliceId);
    const row = mcp.items.find((i) => i.id === costed.id)!;
    expect(row).toMatchObject({
      id: costed.id,
      name: "Zeta costed",
      quantity: 3,
      minQuantity: 12,
      price: 4.3,
      currency: "PLN",
      packageSize: 10,
      lowStock: true,
      archived: false,
      imageUrl: null,
      appUrl: `http://localhost:5173/items/${costed.id}`,
      toBuy: 21,
    });
    expect(typeof row.updatedAt).toBe("string");
    expect(row).not.toHaveProperty("userId");
  });

  it("M3 another user's tool call returns no items", async () => {
    await seedD1();
    const mcp = await callLowStockReport(bobId);
    expect(mcp.items).toEqual([]);
    expect(mcp.totals).toEqual([]);
    expect(mcp.skippedCount).toBe(0);
  });
});
