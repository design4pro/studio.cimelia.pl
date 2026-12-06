import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { beforeEach, describe, expect, it } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";

// Phase 4 spec #26, seam C: `list_designs` through buildMcpServer and createMcpHandler JSON-RPC, no OAuth.
// The user comes from buildMcpServer's userId argument (the OAuth session in production), never from input.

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
  if (msg.error) return { isError: true, text: String(msg.error.message ?? ""), structured: undefined };
  const text = (msg.result.content ?? []).map((c: { text?: string }) => c.text ?? "").join("\n");
  return { isError: msg.result.isError === true, text, structured: msg.result.structuredContent as Record<string, any> | undefined };
}

const loom = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({ name: "Loom cuff", stitch: "loom", bead: "round-11", cols: 10, rows: 50, ...extra });

type Listed = {
  id: string;
  name: string;
  stitch: string;
  size: { cols: number; rows: number; beadSize: string };
  collection: string | null;
  updatedAt: string;
};

describe("MCP list_designs", () => {
  let aliceId: string;
  let bobId: string;
  let alice: Awaited<ReturnType<typeof makeUser>>;
  let bob: Awaited<ReturnType<typeof makeUser>>;

  beforeEach(async () => {
    aliceId = `mcp-d-alice-${crypto.randomUUID()}`;
    bobId = `mcp-d-bob-${crypto.randomUUID()}`;
    alice = await makeUser(aliceId);
    bob = await makeUser(bobId);
  });

  it("is listed as a read-only tool", async () => {
    const msg = await rpc(aliceId, "tools/list", {});
    const tool = msg.result.tools.find((t: { name: string }) => t.name === "list_designs");
    expect(tool?.annotations?.readOnlyHint).toBe(true);
  });

  it("returns id, name, stitch, size, collection and updated date, and no grid or preview", async () => {
    const d = await alice.designs.create(loom({ name: "Blue cuff", collection: "Summer" }));

    const res = await callTool(aliceId, "list_designs", {});

    expect(res.isError).toBe(false);
    expect(res.structured?.total).toBe(1);
    const [row] = res.structured?.designs as Listed[];
    expect(row).toEqual({
      id: d.id,
      name: "Blue cuff",
      stitch: "loom",
      size: { cols: 10, rows: 50, beadSize: d.beadSize },
      collection: "Summer",
      updatedAt: d.updatedAt.toISOString(),
    });
    expect(res.text).not.toMatch(/grid|preview|palette|mask/i);
  });

  it("shows a second user none of the first user's designs", async () => {
    await alice.designs.create(loom({ name: "Alice only" }));
    await bob.designs.create(loom({ name: "Bob only" }));

    const mine = await callTool(bobId, "list_designs", {});
    expect((mine.structured?.designs as Listed[]).map((d) => d.name)).toEqual(["Bob only"]);
    expect(mine.structured?.total).toBe(1);

    const byName = await callTool(bobId, "list_designs", { query: "Alice" });
    expect(byName.structured?.total).toBe(0);
    expect(byName.structured?.designs).toEqual([]);
  });

  it("takes the user from the session, not from input", async () => {
    await alice.designs.create(loom({ name: "Alice only" }));

    const res = await callTool(bobId, "list_designs", { userId: aliceId });

    expect(res.structured?.total).toBe(0);
  });

  it("filters by query on name and by exact collection", async () => {
    await alice.designs.create(loom({ name: "Blue cuff", collection: "Summer" }));
    await alice.designs.create(loom({ name: "Red cuff", collection: "Winter" }));
    await alice.designs.create(loom({ name: "Green band", collection: "Summer" }));

    const byQuery = await callTool(aliceId, "list_designs", { query: "cuff" });
    expect((byQuery.structured?.designs as Listed[]).map((d) => d.name).sort()).toEqual(["Blue cuff", "Red cuff"]);

    const byCollection = await callTool(aliceId, "list_designs", { collection: "Summer" });
    expect((byCollection.structured?.designs as Listed[]).map((d) => d.name).sort()).toEqual(["Blue cuff", "Green band"]);

    // Near miss: the collection filter is an exact match, not a prefix.
    const near = await callTool(aliceId, "list_designs", { collection: "Summ" });
    expect(near.structured?.total).toBe(0);
  });

  it("pages with limit and offset and reports the total", async () => {
    for (const n of ["a", "b", "c"]) await alice.designs.create(loom({ name: `Cuff ${n}` }));

    const first = await callTool(aliceId, "list_designs", { limit: 2 });
    const rest = await callTool(aliceId, "list_designs", { limit: 2, offset: 2 });

    expect(first.structured?.total).toBe(3);
    expect(first.structured?.designs).toHaveLength(2);
    expect(rest.structured?.designs).toHaveLength(1);
    const ids = [...(first.structured?.designs as Listed[]), ...(rest.structured?.designs as Listed[])].map((d) => d.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("refuses a limit above 100, naming the field", async () => {
    const res = await callTool(aliceId, "list_designs", { limit: 101 });
    expect(res.isError).toBe(true);
    expect(res.text).toContain("limit");
  });
});
