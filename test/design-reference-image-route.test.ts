/**
 * `/designs/:id/reference-image` (spec #60 decision U2, ticket #61): what the route itself answers. D1 + R2: the action
 * is called directly with a signed-in context, like test/design-candidates-route.test.ts. What is stored and deleted is
 * test/design-reference-image.test.ts; the body cap is test/body-limit.test.ts.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES } from "~/server/images";
import { sessionContext } from "~/server/session";
import { loom, makeUser, type U } from "./design-materials-fixtures";

/** 1x1 transparent PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);
const placement = { x: "1.5", y: "0", scale: "0.02" };

type Action = (args: unknown) => Promise<Response>;

async function call(userId: string, id: string, method: string, body?: FormData): Promise<[number, unknown]> {
  const { action } = (await import("~/routes/design-reference-image")) as unknown as { action: Action };
  const context = new RouterContextProvider();
  context.set(sessionContext, { user: { id: userId }, session: {} } as never);
  const request = new Request(`http://localhost/designs/${id}/reference-image`, { method, body });
  const res = await action({ params: { id }, context, request });
  return [res.status, await res.json()];
}

function upload(bytes: Uint8Array | null, fields: Record<string, string> = placement) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  if (bytes) form.set("image", new Blob([bytes], { type: "image/jpeg" }), "reference.jpg");
  return form;
}

beforeAll(async () => {
  await import("~/routes/design-reference-image");
}, 30_000);

let alice: U;
let bob: U;
let designId: string;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
  designId = (await alice.inv.designs.create(loom())).id;
});

const referenceOf = async () => (await alice.inv.designs.get(designId))?.referenceImage ?? null;

describe("/designs/:id/reference-image", () => {
  it("decision U2: POST sets the picture where the form says, DELETE removes it", async () => {
    expect(await call(alice.id, designId, "POST", upload(PNG))).toEqual([200, { ok: true }]);
    expect(await referenceOf()).toMatchObject({ x: 1.5, y: 0, scale: 0.02 });

    expect(await call(alice.id, designId, "DELETE")).toEqual([200, { ok: true }]);
    expect(await referenceOf()).toBeNull();
  });

  it("decision 10: a first placement outside the range is stored clamped, like a saved one", async () => {
    expect(await call(alice.id, designId, "POST", upload(PNG, { x: "999999", y: "-999999", scale: "999999" }))).toEqual([
      200,
      { ok: true },
    ]);

    expect(await referenceOf()).toMatchObject({ x: 10_000, y: -10_000, scale: 1_000 });
  });

  it("story 70: another user's design id is not found, and the picture stays", async () => {
    await call(alice.id, designId, "POST", upload(PNG));
    const mine = await referenceOf();

    expect((await call(bob.id, designId, "POST", upload(PNG)))[0]).toBe(404);
    expect((await call(bob.id, designId, "DELETE"))[0]).toBe(404);

    expect(await referenceOf()).toEqual(mine);
  });

  it.each([
    ["bytes that are no image", () => upload(new TextEncoder().encode("<svg/>")), 400, "not_image"],
    ["a file over the image cap", () => upload(new Uint8Array(MAX_IMAGE_BYTES + 1)), 413, "too_large"],
    ["no file", () => upload(null), 400, "invalid"],
    ["no placement", () => upload(PNG, {}), 400, "invalid"],
    ["a scale of zero", () => upload(PNG, { ...placement, scale: "0" }), 400, "invalid"],
  ])("story 71: %s is refused and nothing is set", async (_name, form, status, error) => {
    const [answered, body] = await call(alice.id, designId, "POST", form());

    expect(answered).toBe(status);
    expect(body).toMatchObject({ error });
    expect(await referenceOf()).toBeNull();
  });

  it("answers 405 to any other method", async () => {
    expect((await call(alice.id, designId, "PUT", upload(PNG)))[0]).toBe(405);
    expect(await referenceOf()).toBeNull();
  });
});

describe("/designs/:id/reference-image/placement", () => {
  const moved = { x: -4.25, y: 12.5, scale: 0.05, opacity: 0.35, locked: true };

  async function place(userId: string, id: string, body: string, type = "application/json"): Promise<[number, unknown]> {
    const { action } = (await import("~/routes/design-reference-placement")) as unknown as { action: Action };
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    const url = `http://localhost/designs/${id}/reference-image/placement`;
    const request = new Request(url, { method: "POST", headers: { "content-type": type }, body });
    const res = await action({ params: { id }, context, request });
    return [res.status, await res.json()];
  }

  beforeEach(async () => {
    await call(alice.id, designId, "POST", upload(PNG));
  });

  it("decision 10: POST saves the place, scale, opacity and lock", async () => {
    expect(await place(alice.id, designId, JSON.stringify(moved))).toEqual([200, { ok: true }]);
    expect(await referenceOf()).toMatchObject(moved);
  });

  it("story 70: another user's design id is not found, and nothing moves", async () => {
    const before = await referenceOf();

    expect((await place(bob.id, designId, JSON.stringify(moved)))[0]).toBe(404);

    expect(await referenceOf()).toEqual(before);
  });

  it.each([
    ["a body that is not JSON", "x=1", "application/x-www-form-urlencoded", 415],
    ["broken JSON", "{", "application/json", 400],
    ["settings with a field missing", JSON.stringify({ ...moved, locked: undefined }), "application/json", 400],
    ["a body over the cap", JSON.stringify({ ...moved, pad: "x".repeat(5_000) }), "application/json", 413],
  ])("decision 10: %s is refused and nothing moves", async (_name, body, type, status) => {
    const before = await referenceOf();

    expect((await place(alice.id, designId, body, type))[0]).toBe(status);

    expect(await referenceOf()).toEqual(before);
  });
});
