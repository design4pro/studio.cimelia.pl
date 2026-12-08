/**
 * `POST /stock-import` (spec #76, ticket #85; seam 3): the route's own part. The action is called directly with a
 * signed-in context, like test/design-import-route.test.ts. The matching rules are proved on the service in
 * test/stock-import.test.ts; here: the status each request gets, and that the answer is the signed-in user's own.
 *
 * Framing: these Requests are built in JS and handed straight to the action, so nothing here shows how a browser's
 * fetch is framed on the wire. The Worker-level size check with a real Worker is in test/body-limit.test.ts; how a
 * browser frames its own fetch is an after-deploy check.
 */
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionContext } from "~/server/session";
import { makeUser, type U } from "./design-materials-fixtures";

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

type Out = { status: number; data: Record<string, unknown>; location: string | null };
async function call(fn: () => Promise<unknown>): Promise<Out> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    if (!(e instanceof Response)) throw e;
    out = e;
  }
  const res = out as Response;
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, data: type.includes("json") ? await res.json() : {}, location: res.headers.get("location") };
}

type Action = (args: unknown) => Promise<unknown>;
const stockImportRoute = async () => (await import("~/routes/stock-import")) as unknown as { action: Action };
beforeAll(async () => {
  await import("~/routes/stock-import").catch(() => undefined);
}, 30_000);

const post = (
  u: U | null,
  body: BodyInit | null,
  headers: Record<string, string> = { "content-type": "application/json" },
  method = "POST",
) =>
  stockImportRoute().then(({ action }) =>
    call(() =>
      action({
        request: new Request("http://localhost/stock-import", { method, body, headers }),
        params: {},
        context: u ? sessionFor(u.id) : signedOut(),
      }),
    ),
  );
const postJson = (u: U | null, value: unknown) => post(u, JSON.stringify(value));
const PREVIEW = { intent: "preview", mode: "add", rows: [["25C", 5]] };

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("stkr-alice");
  bob = await makeUser("stkr-bob");
  await alice.inv.items.create({ name: "Cobalt", brand: "TOHO", manufacturerCode: "25C", unit: "g", quantity: 10 });
});

describe("POST /stock-import", () => {
  it("answers a preview with the signed-in user's own rows", async () => {
    const out = await postJson(alice, PREVIEW);
    expect(out.status).toBe(200);
    expect(out.data).toMatchObject({ counts: { matched: 1, unmatched: 0 }, rows: [{ name: "Cobalt", before: 10, after: 15 }] });
    expect((await postJson(bob, PREVIEW)).data).toMatchObject({ counts: { matched: 0, unmatched: 1 } });
  });

  it("sends a signed-out request to /login", async () => {
    const out = await postJson(null, PREVIEW);
    expect(out.status).toBe(302);
    expect(out.location).toMatch(/^\/login/);
  });

  const APPLY = { ...PREVIEW, intent: "apply" };
  const stockOf = async (u: U) => (await u.inv.items.search({ limit: 200, offset: 0 })).items.map((i) => i.quantity);

  it("decision 6: applies to the signed-in user's own stock only", async () => {
    await bob.inv.items.create({ name: "Cobalt", brand: "TOHO", manufacturerCode: "25C", unit: "g", quantity: 3 });
    expect(await postJson(alice, APPLY)).toMatchObject({ status: 200, data: { changed: 1, created: 0, unmatched: [] } });
    expect(await stockOf(alice)).toEqual([15]);
    expect(await stockOf(bob)).toEqual([3]);
  });

  it("refuses to apply for a signed-out request, another content type or more than 5 000 rows, and writes nothing", async () => {
    expect((await postJson(null, APPLY)).status).toBe(302);
    expect((await post(alice, JSON.stringify(APPLY), { "content-type": "text/plain" })).status).toBe(415);
    const many = { ...APPLY, rows: Array.from({ length: 5001 }, () => ["25C", 5]) };
    expect(await postJson(alice, many)).toMatchObject({ status: 400, data: { error: "invalid" } });
    expect(await stockOf(alice)).toEqual([10]);
  });

  // The server puts the brand on every row, so without a limit one small request could ask for a gigabyte. The limits
  // are the Item's own: a brand of 200 characters, a code of 64.
  it.each([
    ["a top-level brand of 201 characters", { brand: "b".repeat(201) }],
    ["a row brand of 201 characters", { rows: [["25C", 5, "b".repeat(201)]] }],
    ["a code of 65 characters", { rows: [["c".repeat(65), 5]] }],
  ])("decision 6: refuses %s with 400, before anything is read", async (_name, over) => {
    const read = vi.spyOn(env.DB, "prepare");
    for (const intent of ["preview", "apply"]) {
      expect(await postJson(alice, { ...PREVIEW, ...over, intent })).toMatchObject({ status: 400, data: { error: "invalid" } });
    }
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  it("decision 6: takes a brand of 200 characters and a code of 64, as long as an Item's own", async () => {
    const read = vi.spyOn(env.DB, "prepare");
    const longest = { ...PREVIEW, brand: "b".repeat(200), rows: [["c".repeat(64), 5, "d".repeat(200)]] };
    expect(await postJson(alice, longest)).toMatchObject({ status: 200, data: { counts: { unmatched: 1 } } });
    // The spy does see the reads of a request that gets that far.
    expect(read).toHaveBeenCalled();
    read.mockRestore();
  });

  it("decision 11: answers 409 conflict when the stock changed under the apply", async () => {
    const bead = await alice.inv.beads.create({ name: "New", brand: "TOHO", manufacturerCode: "99" });
    const other = await alice.inv.items.create({ name: "In a jar", unit: "g" });
    const batch = env.DB.batch.bind(env.DB);
    // Another tab links the Bead between the matching and the batch.
    const spy = vi.spyOn(env.DB, "batch").mockImplementationOnce(async (statements) => {
      await alice.inv.beads.linkItem(bead.id, other.id);
      return batch(statements);
    });
    const out = await postJson(alice, { ...APPLY, rows: [["99", 5]] });
    spy.mockRestore();
    expect(out).toMatchObject({ status: 409, data: { error: "conflict" } });
  });

  it("refuses another method", async () => {
    expect((await post(alice, JSON.stringify(PREVIEW), { "content-type": "application/json" }, "PUT")).status).toBe(405);
  });

  it.each(["text/plain", "application/x-www-form-urlencoded", "application/jsonp"])(
    "refuses a %s body: a cross-site form cannot send application/json",
    async (type) => {
      expect((await post(alice, JSON.stringify(PREVIEW), { "content-type": type })).status).toBe(415);
    },
  );

  it("decision U4: refuses a body over 256 KiB, declared or not", async () => {
    const big = JSON.stringify({ ...PREVIEW, pad: "a".repeat(256 * 1024) });
    expect(await post(alice, big)).toMatchObject({ status: 413, data: { error: "too_large" } });
    const declared = { "content-type": "application/json", "content-length": String(256 * 1024 + 1) };
    expect((await post(alice, "{}", declared)).status).toBe(413);
  });

  it.each([
    ["broken JSON", "{"],
    ["no intent", JSON.stringify({ mode: "add", rows: [] })],
    ["an unknown intent", JSON.stringify({ ...PREVIEW, intent: "purge" })],
    ["no rows", JSON.stringify({ intent: "preview", mode: "add" })],
  ])("answers 400 to %s", async (_name, body) => {
    const out = await post(alice, body);
    expect(out.status).toBe(400);
    expect(out.data.error).toBe("invalid");
  });
});
