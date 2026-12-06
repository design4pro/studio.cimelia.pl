import { env } from "cloudflare:workers";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { buildMcpServer } from "~/server/mcp/server";
import { sessionContext } from "~/server/session";

const db = createDb(env.DB);

async function makeUser(id: string) {
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return inventory(db, id);
}

describe("category parent checks", () => {
  let alice: Awaited<ReturnType<typeof makeUser>>;
  let bob: Awaited<ReturnType<typeof makeUser>>;

  beforeEach(async () => {
    alice = await makeUser(`cat-alice-${crypto.randomUUID()}`);
    bob = await makeUser(`cat-bob-${crypto.randomUUID()}`);
  });

  it("create with an unknown parentId is invalid on parentId", async () => {
    const err = await alice.categories.create({ name: "Child", parentId: crypto.randomUUID() }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "invalid", field: "parentId" });
  });

  it("create under another user's category is invalid on parentId", async () => {
    const theirs = await bob.categories.create({ name: "Theirs" });
    const err = await alice.categories.create({ name: "Child", parentId: theirs.id }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "invalid", field: "parentId" });
  });

  it("update with parentId equal to its own id is invalid on parentId", async () => {
    const a = await alice.categories.create({ name: "A" });
    const err = await alice.categories.update(a.id, { name: "A", parentId: a.id }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "invalid", field: "parentId" });
  });

  it("update that closes a two-level cycle is invalid on parentId", async () => {
    const a = await alice.categories.create({ name: "A" });
    const b = await alice.categories.create({ name: "B" });
    await alice.categories.update(a.id, { name: "A", parentId: b.id });
    const err = await alice.categories.update(b.id, { name: "B", parentId: a.id }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "invalid", field: "parentId" });
    // Nothing was written: B is still a root.
    expect((await alice.categories.list()).find((c) => c.id === b.id)?.parentId).toBeNull();
  });

  it("update that makes a root the child of its grandchild is invalid on parentId", async () => {
    const root = await alice.categories.create({ name: "Root" });
    const mid = await alice.categories.create({ name: "Mid", parentId: root.id });
    const leaf = await alice.categories.create({ name: "Leaf", parentId: mid.id });
    const err = await alice.categories.update(root.id, { name: "Root", parentId: leaf.id }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "invalid", field: "parentId" });
  });

  it("a valid re-parent still works, and so does clearing the parent", async () => {
    const a = await alice.categories.create({ name: "A" });
    const b = await alice.categories.create({ name: "B" });
    const c = await alice.categories.create({ name: "C", parentId: a.id });
    const moved = await alice.categories.update(c.id, { name: "C", parentId: b.id });
    expect(moved.parentId).toBe(b.id);
    const cleared = await alice.categories.update(c.id, { name: "C", parentId: null });
    expect(cleared.parentId).toBeNull();
  });

  it("update of an unknown id rejects with not_found", async () => {
    const err = await alice.categories.update(crypto.randomUUID(), { name: "Ghost" }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "not_found" });
  });

  it("update of another user's category rejects with not_found and leaves it unchanged", async () => {
    const theirs = await bob.categories.create({ name: "Theirs" });
    const err = await alice.categories.update(theirs.id, { name: "Hijacked" }).catch((e) => e);
    expect(err).toBeInstanceOf(InventoryError);
    expect(err).toMatchObject({ code: "not_found" });
    expect((await bob.categories.list()).find((c) => c.id === theirs.id)?.name).toBe("Theirs");
  });
});

describe("categories route action", () => {
  async function run(userId: string, fields: Record<string, string>) {
    const { action } = await import("~/routes/categories");
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    let out: unknown;
    try {
      out = await (action as (a: unknown) => Promise<unknown>)({
        request: new Request("http://localhost/categories", { method: "POST", body }),
        params: {},
        context,
      });
    } catch (e) {
      out = e;
    }
    return out as { init?: { status?: number }; data?: unknown } | Error;
  }

  beforeAll(async () => {
    await import("~/routes/categories");
  }, 30_000);

  it("create with an unknown parent answers 400 instead of throwing", async () => {
    const id = `cat-route-${crypto.randomUUID()}`;
    await makeUser(id);
    const out = await run(id, { intent: "create", name: "Child", parentId: crypto.randomUUID() });
    expect(out).not.toBeInstanceOf(Error);
    expect((out as { init?: { status?: number } }).init?.status).toBe(400);
  });

  it("update of an unknown id answers 404", async () => {
    const id = `cat-route-${crypto.randomUUID()}`;
    await makeUser(id);
    const out = await run(id, { intent: "update", id: crypto.randomUUID(), name: "Ghost" });
    expect(out).not.toBeInstanceOf(Error);
    expect((out as { init?: { status?: number } }).init?.status).toBe(404);
  });

  it("delete of an unknown id answers 404 with { error: not_found }", async () => {
    const id = `cat-route-${crypto.randomUUID()}`;
    await makeUser(id);
    const out = await run(id, { intent: "delete", id: crypto.randomUUID() });
    expect(out).not.toBeInstanceOf(Error);
    expect(out).toMatchObject({ init: { status: 404 }, data: { error: "not_found" } });
  });

  it("delete of another user's category answers 404 and keeps it", async () => {
    const aliceId = `cat-route-${crypto.randomUUID()}`;
    const bobId = `cat-route-${crypto.randomUUID()}`;
    const alice = await makeUser(aliceId);
    await makeUser(bobId);
    const mine = await alice.categories.create({ name: "Mine" } as never);
    const out = await run(bobId, { intent: "delete", id: mine.id });
    expect(out).not.toBeInstanceOf(Error);
    expect(out).toMatchObject({ init: { status: 404 }, data: { error: "not_found" } });
    expect((await alice.categories.list()).some((c) => c.id === mine.id)).toBe(true);
  });
});

describe("MCP create_category", () => {
  it("an unknown parentId is a tool result with isError, not a JSON-RPC error", async () => {
    const userId = `cat-mcp-${crypto.randomUUID()}`;
    await makeUser(userId);
    const handler = createMcpHandler(() => buildMcpServer(db, userId, "http://localhost:5173"), { legacy: "stateless" });
    const res = await handler.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "create_category", arguments: { name: "Child", parentId: crypto.randomUUID() } },
        }),
      }),
    );
    const text = await res.text();
    const line = text.split("\n").find((l) => l.startsWith("data: "));
    const msg = JSON.parse(line ? line.slice(6) : text);
    expect(msg.error).toBeUndefined();
    expect(msg.result.isError).toBe(true);
    expect(msg.result.content[0].text).toMatch(/parent/i);
  });
});
