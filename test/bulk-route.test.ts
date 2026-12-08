/**
 * The Bulk action post of `/inventory` (spec #76, ticket #84): the route's own part, the action called directly with a
 * signed-in context like test/design-import-route.test.ts. The rules are proved on the service in test/bulk.test.ts.
 * The 64 KiB default body limit of this path is test/body-limit.test.ts's.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { sessionContext } from "~/server/session";
import { makeBead, makeUser, type U } from "./design-materials-fixtures";

type Action = (args: unknown) => Promise<unknown>;
const route = async () => (await import("~/routes/inventory")) as unknown as { action: Action };
beforeAll(async () => {
  await import("~/routes/inventory").catch(() => undefined);
}, 30_000);

/** Posts the form as the bar does and answers with the status and the JSON the action gave (a thrown redirect included). */
async function post(u: U | null, fields: [string, string][]) {
  const context = new RouterContextProvider();
  context.set(sessionContext, u ? ({ user: { id: u.id }, session: {} } as never) : null);
  const { action } = await route();
  let out: unknown;
  try {
    out = await action({
      request: new Request("http://localhost/?index", { method: "POST", body: new URLSearchParams(fields) }),
      params: {},
      context,
    });
  } catch (e) {
    out = e;
  }
  if (out instanceof Response) return { status: out.status, data: null };
  // `data(body, init)` for a refusal, the plain object otherwise.
  const answer = out as { data?: unknown; init?: { status?: number } };
  return "init" in answer ? { status: answer.init?.status ?? 200, data: answer.data } : { status: 200, data: answer };
}

describe("POST /inventory (Bulk action)", () => {
  it("decision 8: runs the intent on every posted id and answers with what changed", async () => {
    const alice = await makeUser("alice");
    const a = await alice.inv.items.create({ name: "A" });
    const b = await alice.inv.items.create({ name: "B" });

    const res = await post(alice, [
      ["intent", "archive"],
      ["id", a.id],
      ["id", b.id],
    ]);

    expect(res).toEqual({ status: 200, data: { ok: true, type: "archive", changed: 2, skipped: [] } });
    expect((await alice.inv.items.search({ limit: 200, offset: 0 })).total).toBe(0);
  });

  it("decision 8: passes the posted target on; an empty one is none", async () => {
    const alice = await makeUser("alice");
    const drawer = (await alice.inv.locations.create({ name: "Drawer" })).id;
    const beads = (await alice.inv.categories.create({ name: "Beads" })).id;
    const a = await alice.inv.items.create({ name: "A" });
    const run = (intent: string, field: string, value: string) =>
      post(alice, [
        ["intent", intent],
        [field, value],
        ["id", a.id],
      ]);
    const answer = (type: string) => ({ status: 200, data: { ok: true, type, changed: 1, skipped: [] } });

    expect(await run("moveToLocation", "locationId", drawer)).toEqual(answer("moveToLocation"));
    expect(await run("setCategory", "categoryId", beads)).toEqual(answer("setCategory"));
    expect(await alice.inv.items.get(a.id)).toMatchObject({ locationId: drawer, categoryId: beads });

    expect(await run("moveToLocation", "locationId", "")).toEqual(answer("moveToLocation"));
    expect(await run("setCategory", "categoryId", "")).toEqual(answer("setCategory"));
    expect(await alice.inv.items.get(a.id)).toMatchObject({ locationId: null, categoryId: null });
  });

  it("decision 8: markSwatchMade posts no target and answers with both reasons it skipped for", async () => {
    const alice = await makeUser("alice");
    const { itemId } = await makeBead(alice, { code: "1", item: { quantity: 1 } });
    const loose = await alice.inv.items.create({ name: "Loose" });
    const run = () =>
      post(alice, [
        ["intent", "markSwatchMade"],
        ["id", itemId!],
        ["id", loose.id],
      ]);
    const skipped = (reason: string) => ({ reason, count: 1 });

    expect(await run()).toEqual({
      status: 200,
      data: { ok: true, type: "markSwatchMade", changed: 1, skipped: [skipped("no_bead")] },
    });
    expect(await run()).toEqual({
      status: 200,
      data: { ok: true, type: "markSwatchMade", changed: 0, skipped: [skipped("no_bead"), skipped("swatch_already_made")] },
    });
  });

  it.each(["moveToLocation", "setCategory"])("decision 8: answers 400 to %s with no target field and changes nothing", async (intent) => {
    const alice = await makeUser("alice");
    const drawer = (await alice.inv.locations.create({ name: "Drawer" })).id;
    const beads = (await alice.inv.categories.create({ name: "Beads" })).id;
    const a = await alice.inv.items.create({ name: "A", locationId: drawer, categoryId: beads });

    const res = await post(alice, [
      ["intent", intent],
      ["id", a.id],
    ]);

    expect(res).toMatchObject({ status: 400, data: { error: "invalid" } });
    expect(await alice.inv.items.get(a.id)).toMatchObject({ locationId: drawer, categoryId: beads });
  });

  it.each(["delete", "setAmount", ""])("decision 8: answers 400 to the intent %j and changes nothing", async (intent) => {
    const alice = await makeUser("alice");
    const a = await alice.inv.items.create({ name: "A" });

    const res = await post(alice, [
      ["intent", intent],
      ["id", a.id],
    ]);

    expect(res).toMatchObject({ status: 400, data: { error: "invalid" } });
    expect((await alice.inv.items.get(a.id))?.archivedAt).toBeNull();
  });

  it("is refused when signed out", async () => {
    const alice = await makeUser("alice");
    const a = await alice.inv.items.create({ name: "A" });

    const res = await post(null, [
      ["intent", "archive"],
      ["id", a.id],
    ]);

    expect(res.status).toBe(302);
    expect((await alice.inv.items.get(a.id))?.archivedAt).toBeNull();
  });
});
