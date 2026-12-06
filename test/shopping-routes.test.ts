/**
 * The shopping list routes (spec #26, ticket #36, ADR 0002): `/designs/:id/shopping` (add Shortfalls) and the
 * `/shopping-list` loader and action (change an amount, tick, remove). D1 integration: the loader and actions are called
 * directly with a signed-in context, like test/design-tracker-route.test.ts.
 *
 * Status codes under test: add 200 `{ added, notAdded, enough }`, another user's or an unknown design 404, another
 * method 405. List action: 200 `{ ok }`; a refused amount 400; another user's or an unknown row 404; a missing id or an
 * unknown intent 400. The SQL write is covered by test/shopping.test.ts; these tests prove what a request does with it.
 */
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { sessionContext } from "~/server/session";
import { makeBead, makeDesign } from "./design-materials-fixtures";

const db = createDb(env.DB);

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
function signedOut() {
  const context = new RouterContextProvider();
  context.set(sessionContext, null);
  return context;
}

type Out = { status: number; data: Record<string, unknown> };

/** Runs a loader or action and normalises a thrown or returned Response, `data()` or plain value. */
async function call(fn: () => Promise<unknown>): Promise<Out> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    if (!(e instanceof Response) && !(e && typeof e === "object" && "init" in e && "data" in e)) throw e;
    out = e;
  }
  if (out instanceof Response) {
    const type = out.headers.get("content-type") ?? "";
    return { status: out.status, data: (type.includes("json") ? await out.json() : null) as Out["data"] };
  }
  if (out && typeof out === "object" && "init" in out && "data" in out) {
    const d = out as { data: unknown; init: { status?: number } | null };
    return { status: d.init?.status ?? 200, data: d.data as Out["data"] };
  }
  return { status: 200, data: out as Out["data"] };
}

type Handler = (args: unknown) => Promise<unknown>;
const addModule = async () => (await import("~/routes/design-shopping")) as unknown as { action: Handler };
const listModule = async () => (await import("~/routes/shopping-list")) as unknown as { loader: Handler; action: Handler };

const addRequest = (method = "POST", contentType: string | null = "application/json") =>
  new Request("http://localhost/designs/x/shopping", {
    method,
    body: contentType === null ? undefined : "{}",
    headers: contentType === null ? {} : { "content-type": contentType },
  });
const listPost = (fields: Record<string, string>) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return new Request("http://localhost/shopping-list", { method: "POST", body });
};

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

/** Alice's design, short 1.5 g of one catalog bead, with a custom colour beside it. */
async function shortDesign() {
  const { bead } = await makeBead(alice, { code: "RT-01", bpg: 100, item: { quantity: 1, packageSize: 10 } });
  const design = await makeDesign(
    alice,
    [
      { kind: "bead", beadId: bead.id },
      { kind: "custom", hex: "#c0392b", label: "Red" },
    ],
    [250, 50],
  );
  return { bead, design };
}

describe("POST /designs/:id/shopping", () => {
  it("puts the Shortfalls on the list and answers what was and was not added", async () => {
    const { bead, design } = await shortDesign();
    const { action } = await addModule();

    const res = await call(() => action({ request: addRequest(), params: { id: design.id }, context: sessionFor(alice.id) }));

    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      added: [{ beadId: bead.id, label: "Bead RT-01", code: "RT-01", quantity: 1.5, unit: "g" }],
      notAdded: [{ label: "Red", code: null, reason: "custom" }],
      enough: 0,
      replaced: [],
    });
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it.each([
    ["no content type", null],
    ["a form post", "application/x-www-form-urlencoded"],
    ["a near miss: application/jsonp", "application/jsonp"],
  ])("answers 415 to %s and writes nothing (the cross-site guard)", async (_name, contentType) => {
    const { design } = await shortDesign();
    const { action } = await addModule();

    const res = await call(() =>
      action({ request: addRequest("POST", contentType), params: { id: design.id }, context: sessionFor(alice.id) }),
    );

    expect(res).toMatchObject({ status: 415, data: { error: "unsupported_media_type" } });
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("answers 404 for another user's design and for an unknown one, and writes nothing", async () => {
    const { design } = await shortDesign();
    const { action } = await addModule();

    const other = await call(() => action({ request: addRequest(), params: { id: design.id }, context: sessionFor(bob.id) }));
    const unknown = await call(() => action({ request: addRequest(), params: { id: "nope" }, context: sessionFor(alice.id) }));

    expect(other).toMatchObject({ status: 404, data: { error: "not_found" } });
    expect(unknown).toMatchObject({ status: 404, data: { error: "not_found" } });
    expect(await bob.inv.shopping.list()).toEqual([]);
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("answers 405 to another method, and refuses a signed-out caller", async () => {
    const { design } = await shortDesign();
    const { action } = await addModule();

    const put = await call(() => action({ request: addRequest("PUT"), params: { id: design.id }, context: sessionFor(alice.id) }));
    const out = await call(() => action({ request: addRequest(), params: { id: design.id }, context: signedOut() }));

    expect(put.status).toBe(405);
    expect(out.status).not.toBe(200);
    expect(await alice.inv.shopping.list()).toEqual([]);
  });
});

describe("/shopping-list", () => {
  it("lists only the signed-in user's rows", async () => {
    const { design } = await shortDesign();
    await alice.inv.shopping.addShortfalls(design.id);
    const { loader } = await listModule();

    const mine = await call(() => loader({ context: sessionFor(alice.id) }));
    const theirs = await call(() => loader({ context: sessionFor(bob.id) }));

    expect((mine.data.items as unknown[]).length).toBe(1);
    expect(theirs.data.items).toEqual([]);
  });

  it("changes the amount, ticks and removes a row", async () => {
    const { design } = await shortDesign();
    await alice.inv.shopping.addShortfalls(design.id);
    const [row] = await alice.inv.shopping.list();
    const { action } = await listModule();
    const run = (fields: Record<string, string>, who = alice) =>
      call(() => action({ request: listPost(fields), context: sessionFor(who.id) }));

    expect((await run({ intent: "update", id: row.id, quantity: "2,5" })).status).toBe(200);
    expect((await alice.inv.shopping.list())[0].quantity).toBe(2.5);
    expect((await run({ intent: "bought", id: row.id, bought: "true" })).status).toBe(200);
    expect((await alice.inv.shopping.list())[0].bought).toBe(true);
    expect((await run({ intent: "bought", id: row.id, bought: "false" })).status).toBe(200);
    expect((await alice.inv.shopping.list())[0].bought).toBe(false);
    expect((await run({ intent: "delete", id: row.id })).status).toBe(200);
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("refuses a bad amount with 400 and leaves the row", async () => {
    const { design } = await shortDesign();
    await alice.inv.shopping.addShortfalls(design.id);
    const [row] = await alice.inv.shopping.list();
    const { action } = await listModule();

    for (const quantity of ["0", "-3", "abc", "", "1000001"]) {
      const res = await call(() =>
        action({ request: listPost({ intent: "update", id: row.id, quantity }), context: sessionFor(alice.id) }),
      );
      expect(res, `quantity "${quantity}"`).toMatchObject({ status: 400, data: { error: "invalid" } });
    }
    expect((await alice.inv.shopping.list())[0].quantity).toBe(1.5);
  });

  it("answers 404 for another user's row, and leaves it as it was", async () => {
    const { design } = await shortDesign();
    await alice.inv.shopping.addShortfalls(design.id);
    const [row] = await alice.inv.shopping.list();
    const { action } = await listModule();
    const asBob = (fields: Record<string, string>) => call(() => action({ request: listPost(fields), context: sessionFor(bob.id) }));

    expect(await asBob({ intent: "update", id: row.id, quantity: "9" })).toMatchObject({ status: 404, data: { error: "not_found" } });
    expect(await asBob({ intent: "bought", id: row.id, bought: "true" })).toMatchObject({ status: 404 });
    expect(await asBob({ intent: "delete", id: row.id })).toMatchObject({ status: 404 });

    expect(await alice.inv.shopping.list()).toMatchObject([{ id: row.id, quantity: 1.5, bought: false }]);
  });

  it("refuses a missing id and an unknown intent with 400", async () => {
    const { action } = await listModule();
    const run = (fields: Record<string, string>) => call(() => action({ request: listPost(fields), context: sessionFor(alice.id) }));

    expect(await run({ intent: "update", quantity: "2" })).toMatchObject({ status: 400, data: { error: "invalid" } });
    expect(await run({ intent: "addToStock", id: "x" })).toMatchObject({ status: 400, data: { error: "invalid" } });
  });
});

describe("/shopping-list: add bought to stock (ticket #37)", () => {
  /** Alice's design, short 1.5 g of a bead linked to 1 g of stock, with its row ticked bought. */
  async function boughtRow() {
    const { design } = await shortDesign();
    await alice.inv.shopping.addShortfalls(design.id);
    const [row] = await alice.inv.shopping.list();
    await alice.inv.shopping.setBought(row.id, true);
    return row;
  }
  const stockAs = async (who: U, fields: Record<string, string>) => {
    const { action } = await listModule();
    return call(() => action({ request: listPost({ intent: "stock", ...fields }), context: sessionFor(who.id) }));
  };

  it("adds the row's amount to the stock, answers where it went and takes the row off the list", async () => {
    const row = await boughtRow();

    const res = await stockAs(alice, { id: row.id });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ ok: true, stock: { name: "Stock RT-01", quantity: 2.5, unit: "g", created: false } });
    const stock = (await alice.inv.beads.get(row.beadId))!.stock!;
    expect(stock.quantity).toBe(2.5);
    expect(await alice.inv.shopping.list()).toEqual([]);
  });

  it("answers 404 to a second tap, and does not add again", async () => {
    const row = await boughtRow();

    await stockAs(alice, { id: row.id });
    const again = await stockAs(alice, { id: row.id });

    expect(again).toMatchObject({ status: 404, data: { error: "not_found" } });
    expect((await alice.inv.beads.get(row.beadId))!.stock!.quantity).toBe(2.5);
  });

  it("answers 400 invalid on unit when the item counts in another unit, and leaves the row", async () => {
    const row = await boughtRow();
    const itemId = (await alice.inv.beads.get(row.beadId))!.stock!.itemId;
    await alice.inv.items.update(itemId, { unit: "pcs" });

    const res = await stockAs(alice, { id: row.id });

    expect(res).toMatchObject({ status: 400, data: { error: "invalid", field: "unit" } });
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("answers 404 for another user's row, and leaves their stock and list as they were", async () => {
    const row = await boughtRow();

    const res = await stockAs(bob, { id: row.id });

    expect(res).toMatchObject({ status: 404, data: { error: "not_found" } });
    expect((await alice.inv.beads.get(row.beadId))!.stock!.quantity).toBe(1);
    expect(await alice.inv.shopping.list()).toHaveLength(1);
  });

  it("refuses a missing id with 400", async () => {
    expect(await stockAs(alice, {})).toMatchObject({ status: 400, data: { error: "invalid" } });
  });
});
