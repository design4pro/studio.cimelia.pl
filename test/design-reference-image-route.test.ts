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
