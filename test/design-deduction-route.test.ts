/**
 * The Deduction resource routes (spec #26, ticket #34, ADR 0001; W1): `/designs/:id/deduction` and
 * `/designs/:id/deduction/undo`. D1 integration: the actions are called directly with a signed-in context, like
 * test/shopping-routes.test.ts.
 *
 * What is under test here is the content type guard: not `application/json` is 415 and nothing changed (the cross-site
 * guard, as in design-tracker: a JSON POST from another origin needs a CORS preflight this app never grants), with
 * near misses that must not pass. The status codes of a JSON POST (200, 404, 409, 400, 405) are in
 * test/design-routes.test.ts, "Subtract and Undo". The cross-origin 403 is the Worker's check, in
 * test/cross-origin-writes.test.ts.
 */
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { sessionContext } from "~/server/session";
import { makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

type Handler = (args: unknown) => Promise<unknown>;
const deductModule = async () => (await import("~/routes/design-deduction")) as unknown as { action: Handler };
const undoModule = async () => (await import("~/routes/design-deduction-undo")) as unknown as { action: Handler };

function sessionFor(userId: string) {
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  return context;
}
/** Runs an action and normalises a thrown or returned Response. */
async function call(fn: () => Promise<unknown>): Promise<{ status: number; data: Record<string, unknown> | null }> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    if (!(e instanceof Response)) throw e;
    out = e;
  }
  const res = out as Response;
  const json = (res.headers.get("content-type") ?? "").includes("json");
  return { status: res.status, data: json ? ((await res.json()) as Record<string, unknown>) : null };
}

const post = (path: string, contentType: string | null = "application/json", method = "POST") =>
  new Request(`http://localhost/designs/x/${path}`, {
    method,
    body: contentType === null ? undefined : "{}",
    headers: contentType === null ? {} : { "content-type": contentType },
  });

let alice: U;
beforeEach(async () => {
  alice = await makeUser("alice");
});

async function stocked() {
  const { bead, itemId } = await makeBead(alice, { code: "DR-01", bpg: 100, item: { quantity: 10 } });
  const design = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Summer cuff");
  return { itemId: itemId!, design };
}
const quantityOf = async (itemId: string) => (await alice.inv.items.get(itemId))!.quantity;

describe("POST /designs/:id/deduction", () => {
  it("accepts a JSON content type with a charset, in any case", async () => {
    const { itemId, design } = await stocked();
    const { action } = await deductModule();

    const res = await call(() =>
      action({ request: post("deduction", "Application/JSON; charset=utf-8"), params: { id: design.id }, context: sessionFor(alice.id) }),
    );

    expect(res.status).toBe(200);
    expect(await quantityOf(itemId)).toBe(7.5);
  });

  it.each([
    ["no content type", null],
    ["a form post", "application/x-www-form-urlencoded"],
    ["plain text", "text/plain"],
    ["multipart", "multipart/form-data; boundary=x"],
    ["a near miss: application/jsonp", "application/jsonp"],
  ])("answers 415 to %s and subtracts nothing", async (_name, contentType) => {
    const { itemId, design } = await stocked();
    const { action } = await deductModule();

    const res = await call(() =>
      action({ request: post("deduction", contentType), params: { id: design.id }, context: sessionFor(alice.id) }),
    );

    expect(res).toMatchObject({ status: 415, data: { error: "unsupported_media_type" } });
    expect(await quantityOf(itemId)).toBe(10);
    expect((await alice.inv.designs.materials(design.id)).deduction).toBeNull();
  });
});

describe("POST /designs/:id/deduction/undo", () => {
  it.each([
    ["no content type", null],
    ["plain text", "text/plain"],
    ["a near miss: application/jsonp", "application/jsonp"],
  ])("answers 415 to %s and undoes nothing", async (_name, contentType) => {
    const { itemId, design } = await stocked();
    await alice.inv.designs.deductStock(design.id);
    const { action } = await undoModule();

    const res = await call(() =>
      action({ request: post("deduction/undo", contentType), params: { id: design.id }, context: sessionFor(alice.id) }),
    );

    expect(res).toMatchObject({ status: 415, data: { error: "unsupported_media_type" } });
    expect(await quantityOf(itemId)).toBe(7.5);
    expect((await alice.inv.designs.materials(design.id)).deduction).not.toBeNull();
  });
});
