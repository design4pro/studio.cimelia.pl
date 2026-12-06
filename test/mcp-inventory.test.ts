import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { beforeEach, describe, expect, it } from "vitest";
import { SORTS } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";

// Plan docs/plans/2026-12-06-service-input-parsing.md §6 and §7: the inventory MCP tools through
// buildMcpServer, no OAuth. The SDK validates arguments before the handler (R3), so refusals are
// matched on field names, never on the message prefix.

const db = createDb(env.DB);

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return inventory(db, id);
}

async function rpc(userId: string, method: string, params: Record<string, unknown>) {
  const handler = createMcpHandler(() => buildMcpServer(db, userId, "http://localhost:5173"), { legacy: "stateless" });
  const res = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await res.text();
  const dataLine = text.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(dataLine ? dataLine.slice(6) : text);
}

async function callTool(userId: string, name: string, args: Record<string, unknown>) {
  const msg = await rpc(userId, "tools/call", { name, arguments: args });
  // The SDK may answer a validation failure as a JSON-RPC error instead of an isError result.
  if (msg.error) return { isError: true, text: String(msg.error.message ?? "") };
  const text = (msg.result.content ?? []).map((c: { text?: string }) => c.text ?? "").join("\n");
  return { isError: msg.result.isError === true, text, structured: msg.result.structuredContent as Record<string, any> | undefined };
}

type JsonSchema = {
  required?: string[];
  properties: Record<string, JsonProp>;
};
type JsonProp = { description?: string; maxLength?: number; default?: unknown; format?: string; enum?: string[]; anyOf?: JsonProp[] };
/** A nullable field renders as anyOf [type, null]: the constraints sit on the non-null branch. */
const nonNull = (p: JsonProp): JsonProp => p.anyOf?.find((b) => (b as { type?: string }).type !== "null") ?? p;
async function inputSchemaOf(userId: string, tool: string): Promise<JsonSchema> {
  const msg = await rpc(userId, "tools/list", {});
  const found = msg.result.tools.find((t: { name: string }) => t.name === tool);
  expect(found, `tool ${tool} listed`).toBeTruthy();
  return found.inputSchema;
}

describe("MCP inventory tools", () => {
  let userId: string;
  let inv: Awaited<ReturnType<typeof makeUser>>;

  beforeEach(async () => {
    userId = `mcp-${crypto.randomUUID()}`;
    inv = await makeUser(userId);
  });

  const piecesItem = () => inv.items.create({ name: "Charms", unit: "pcs", quantity: 7 } as never);

  describe("update_item", () => {
    it("with only {id, notes} keeps the unit of a pcs item (the unit reset bug)", async () => {
      const item = await piecesItem();
      const res = await callTool(userId, "update_item", { id: item.id, notes: "bought at a fair" });
      expect(res.isError).toBe(false);
      const after = await inv.items.get(item.id);
      expect(after?.notes).toBe("bought at a fair");
      expect(after?.unit).toBe("pcs");
      expect(res.structured?.unit).toBe("pcs");
    });

    it("keeps the unit of an m item and an unrelated edit leaves other fields alone", async () => {
      const item = await inv.items.create({ name: "Wire", unit: "m", quantity: 3, brand: "Acme" } as never);
      await callTool(userId, "update_item", { id: item.id, colorName: "silver" });
      const after = await inv.items.get(item.id);
      expect(after).toMatchObject({ unit: "m", brand: "Acme", colorName: "silver", quantity: 3 });
    });

    it("can still change the unit when it is sent", async () => {
      const item = await piecesItem();
      await callTool(userId, "update_item", { id: item.id, unit: "pack" });
      expect((await inv.items.get(item.id))?.unit).toBe("pack");
    });

    it("lists every failing field in one answer", async () => {
      const item = await piecesItem();
      const res = await callTool(userId, "update_item", { id: item.id, name: "   ", unit: "kg", sourceUrl: "javascript:alert(1)" });
      expect(res.isError).toBe(true);
      for (const field of ["name", "unit", "sourceUrl"]) expect(res.text).toContain(field);
      // Nothing was written.
      expect((await inv.items.get(item.id))?.name).toBe("Charms");
    });
  });

  describe("create_item", () => {
    it("refuses a javascript: sourceUrl, naming the field", async () => {
      const res = await callTool(userId, "create_item", { name: "Bead", sourceUrl: "javascript:alert(1)" });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("sourceUrl");
    });

    it("refuses a 201-character name, naming the field", async () => {
      const res = await callTool(userId, "create_item", { name: "x".repeat(201) });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("name");
    });

    it("refuses a whitespace-only name, naming the field", async () => {
      const res = await callTool(userId, "create_item", { name: "   " });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("name");
    });

    it("lists every failing field in one message", async () => {
      const res = await callTool(userId, "create_item", { name: "  ", sourceUrl: "javascript:alert(1)", unit: "kg" });
      expect(res.isError).toBe(true);
      for (const field of ["name", "sourceUrl", "unit"]) expect(res.text).toContain(field);
    });

    it("stores a valid item with the default unit g", async () => {
      const res = await callTool(userId, "create_item", { name: "Toho Round 8/0", quantity: 5, tags: ["blue"] });
      expect(res.isError).toBe(false);
      expect(res.structured).toMatchObject({ name: "Toho Round 8/0", unit: "g", quantity: 5, tags: ["blue"] });
    });
  });

  describe("create_category and create_location", () => {
    it("create_category refuses a whitespace-only name", async () => {
      const res = await callTool(userId, "create_category", { name: "   " });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("name");
      expect(await inv.categories.list()).toHaveLength(0);
    });

    it("create_location refuses a whitespace-only name", async () => {
      const res = await callTool(userId, "create_location", { name: "\t  " });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("name");
      expect(await inv.locations.list()).toHaveLength(0);
    });

    it("create_category refuses an 81-character name", async () => {
      const res = await callTool(userId, "create_category", { name: "x".repeat(81) });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("name");
    });

    it("create_location refuses a 301-character description and a blank name together", async () => {
      const res = await callTool(userId, "create_location", { name: " ", description: "d".repeat(301) });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("name");
      expect(res.text).toContain("description");
    });

    it("trims a valid name", async () => {
      const res = await callTool(userId, "create_category", { name: "  Findings  " });
      expect(res.isError).toBe(false);
      expect((await inv.categories.list()).map((c) => c.name)).toEqual(["Findings"]);
    });
  });

  describe("adjust_stock", () => {
    it("refuses a zero delta, an unknown reason and a 501-character note, naming every field", async () => {
      const item = await piecesItem();
      const res = await callTool(userId, "adjust_stock", { id: item.id, delta: 0, reason: "stolen", note: "n".repeat(501) });
      expect(res.isError).toBe(true);
      for (const field of ["delta", "reason", "note"]) expect(res.text).toContain(field);
      expect((await inv.items.get(item.id))?.quantity).toBe(7);
    });

    it("refuses a delta sent as a string", async () => {
      const item = await piecesItem();
      const res = await callTool(userId, "adjust_stock", { id: item.id, delta: "5", reason: "purchase" });
      expect(res.isError).toBe(true);
      expect(res.text).toContain("delta");
      expect((await inv.items.get(item.id))?.quantity).toBe(7);
    });

    it("applies a valid adjustment", async () => {
      const item = await piecesItem();
      const res = await callTool(userId, "adjust_stock", { id: item.id, delta: -2, reason: "used", note: "bracelet" });
      expect(res.isError).toBe(false);
      expect(res.structured).toMatchObject({ previousQuantity: 7, quantity: 5 });
    });
  });

  describe("tools/list input schemas", () => {
    it("create_item: name.maxLength 200, unit default g, moved descriptions, not required beyond name", async () => {
      const s = await inputSchemaOf(userId, "create_item");
      expect(s.properties.name.maxLength).toBe(200);
      expect(s.properties.unit.default).toBe("g");
      expect(nonNull(s.properties.notes).maxLength).toBe(5000);
      expect(nonNull(s.properties.sourceUrl).format).toBe("uri");
      expect(s.required).toEqual(["name"]);
      for (const field of [
        "name",
        "categoryId",
        "locationId",
        "brand",
        "series",
        "manufacturerCode",
        "sizeLabel",
        "colorName",
        "packageSize",
        "minQuantity",
        "price",
      ]) {
        expect(s.properties[field]?.description, `${field} description`).toBeTruthy();
      }
      expect(s.properties.quantity).toBeDefined();
      // Server-owned: set only inside the service.
      expect(s.properties.imageKey).toBeUndefined();
      expect(s.properties.beadId).toBeUndefined();
    });

    it("update_item: id is the only required field, no unit default, no quantity, imageKey or beadId", async () => {
      const s = await inputSchemaOf(userId, "update_item");
      expect(s.required).toEqual(["id"]);
      expect(s.properties.unit.default).toBeUndefined();
      expect(s.properties.name.maxLength).toBe(200);
      for (const field of ["quantity", "imageKey", "beadId"]) expect(s.properties[field], field).toBeUndefined();
    });

    it("adjust_stock: id, delta and reason are required, note.maxLength 500", async () => {
      const s = await inputSchemaOf(userId, "adjust_stock");
      expect([...(s.required ?? [])].sort()).toEqual(["delta", "id", "reason"]);
      expect(nonNull(s.properties.note).maxLength).toBe(500);
    });

    it("create_category and create_location: name.maxLength 80", async () => {
      expect((await inputSchemaOf(userId, "create_category")).properties.name.maxLength).toBe(80);
      expect((await inputSchemaOf(userId, "create_location")).properties.name.maxLength).toBe(80);
      expect(nonNull((await inputSchemaOf(userId, "create_location")).properties.description).maxLength).toBe(300);
    });

    it("search_items: the sort enum is SORTS", async () => {
      const s = await inputSchemaOf(userId, "search_items");
      expect(s.properties.sort.enum).toEqual([...SORTS]);
    });
  });

  describe("per-user isolation", () => {
    it("update_item and adjust_stock cannot touch another user's item", async () => {
      const item = await piecesItem();
      const bobId = `mcp-bob-${crypto.randomUUID()}`;
      await makeUser(bobId);
      const upd = await callTool(bobId, "update_item", { id: item.id, notes: "mine now" });
      const adj = await callTool(bobId, "adjust_stock", { id: item.id, delta: 1, reason: "purchase" });
      expect(upd.isError).toBe(true);
      expect(adj.isError).toBe(true);
      expect(await inv.items.get(item.id)).toMatchObject({ notes: null, quantity: 7, unit: "pcs" });
    });
  });
});
