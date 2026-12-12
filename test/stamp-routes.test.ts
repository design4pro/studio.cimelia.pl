/**
 * The Stamp resource routes (issue #254): `/stamps` (list, save) and `/stamps/:id` (rename, delete). The route's own
 * part: who it runs as, and what it answers. The Stamp rules are proved on the service in test/stamps.test.ts. Loaders
 * and actions are called directly with a signed-in context, like test/bulk-route.test.ts.
 */
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { MAX_CELLS, MAX_COLORS } from "~/lib/beading/grid";
import { MAX_LABEL, MAX_STAMP_NAME } from "~/lib/schemas";
import { checkBodySize, DEFAULT_BODY_LIMIT } from "~/server/body-limit";
import { sessionContext } from "~/server/session";
import { makeBead, makeUser, type U } from "./design-materials-fixtures";

type Handler = (args: unknown) => Promise<unknown>;
type Body = { stamp: { id: string; name: string }; stamps: { name: string }[] };
const listRoute = async () => (await import("~/routes/stamps")) as unknown as { loader: Handler; action: Handler };
const oneRoute = async () => (await import("~/routes/stamp")) as unknown as { loader: Handler; action: Handler };
beforeAll(async () => {
  await Promise.all([listRoute(), oneRoute()]).catch(() => undefined);
}, 30_000);

/** Calls a loader or action as `u` (null: signed out) and answers with the status, JSON body and redirect target. */
async function call(handler: Handler, u: U | null, request: Request, params: Record<string, string> = {}) {
  const context = new RouterContextProvider();
  context.set(sessionContext, u ? ({ user: { id: u.id }, session: {} } as never) : null);
  let out: unknown;
  try {
    out = await handler({ request, params, context });
  } catch (e) {
    out = e;
  }
  if (!(out instanceof Response)) throw out;
  const location = out.headers.get("location");
  return { status: out.status, location, body: location ? null : ((await out.json()) as Body) };
}

const post = (path: string, body: unknown, type = "application/json") =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const list = async (u: U | null, query = "stitch=loom&drop=1") =>
  call((await listRoute()).loader, u, new Request(`http://localhost/stamps?${query}`));
const save = async (u: U | null, body: unknown, type?: string) => call((await listRoute()).action, u, post("/stamps", body, type));
const change = async (u: U | null, id: string, body: unknown, type?: string) =>
  call((await oneRoute()).action, u, post(`/stamps/${id}`, body, type), { id });

const draft = (over: Record<string, unknown> = {}) => ({
  name: "Leaf",
  stitch: "loom",
  drop: 1,
  col: 0,
  row: 0,
  cols: 2,
  rows: 1,
  designRows: 10,
  fringeRows: 0,
  cells: "0.",
  colors: [{ kind: "custom", hex: "#ff0000", label: "Red" }],
  ...over,
});

const names = async (u: U) => (await list(u)).body!.stamps.map((s) => s.name);

describe("signed out", () => {
  it("sends every list, save, rename and delete to /login and changes nothing", async () => {
    const alice = await makeUser("stamp-routes");
    const id = (await save(alice, draft())).body!.stamp.id;

    for (const answer of [
      await list(null),
      await save(null, draft({ name: "Anonymous" })),
      await change(null, id, { intent: "rename", name: "Anonymous" }),
      await change(null, id, { intent: "delete" }),
    ]) {
      expect(answer).toMatchObject({ status: 302, location: "/login", body: null });
    }
    expect(await names(alice)).toEqual(["Leaf"]);
  });
});

describe("another user's Stamps", () => {
  it("are never listed, renamed or deleted", async () => {
    const alice = await makeUser("stamp-routes");
    const bob = await makeUser("stamp-routes");
    const id = (await save(alice, draft())).body!.stamp.id;

    expect((await list(bob)).body).toEqual({ stamps: [] });
    expect(await change(bob, id, { intent: "rename", name: "Mine" })).toMatchObject({ status: 404, body: { error: "not_found" } });
    expect(await change(bob, id, { intent: "delete" })).toMatchObject({ status: 404, body: { error: "not_found" } });
    expect(await names(alice)).toEqual(["Leaf"]);
  });

  it("cannot be written to by naming the user in the request, nor use that user's Bead", async () => {
    const alice = await makeUser("stamp-routes");
    const bob = await makeUser("stamp-routes");
    const { bead } = await makeBead(alice, { code: "1" });

    expect(await save(bob, draft({ userId: alice.id }))).toMatchObject({ status: 200 });
    expect(await names(alice)).toEqual([]);
    expect(await names(bob)).toEqual(["Leaf"]);

    const stolen = await save(bob, draft({ colors: [{ kind: "bead", beadId: bead.id }] }));
    expect(stolen).toMatchObject({ status: 400, body: { error: "invalid", field: "colors" } });
  });
});

describe("GET /stamps", () => {
  it("lists the Stamps of the asked Stitch and Drop count only", async () => {
    const alice = await makeUser("stamp-routes");
    await save(alice, draft({ name: "loom" }));
    await save(alice, draft({ name: "peyote 1", stitch: "peyote" }));
    await save(alice, draft({ name: "peyote 2", stitch: "peyote", drop: 2 }));

    const { status, body } = await list(alice, "stitch=peyote&drop=2");
    expect(status).toBe(200);
    expect(body!.stamps.map((s) => s.name)).toEqual(["peyote 2"]);
    expect(body!.stamps[0]).not.toHaveProperty("userId");
  });

  it.each(["", "stitch=loom", "stitch=knit&drop=1", "stitch=loom&drop=4"])("refuses the query %j", async (query) => {
    const alice = await makeUser("stamp-routes");
    expect(await list(alice, query)).toMatchObject({ status: 400, body: { error: "invalid" } });
  });
});

describe("POST /stamps", () => {
  // A brick Design of 10 rows, the last 4 Fringe (rows 6 to 9).
  const fringe = (over: Record<string, unknown>) =>
    draft({ stitch: "brick", designRows: 10, fringeRows: 4, rows: 2, cells: "0.0.", ...over });

  it("takes designRows and fringeRows, so a Fringe cut is saved as one", async () => {
    const alice = await makeUser("stamp-routes");
    const { status, body } = await save(alice, fringe({ row: 8 }));
    expect(status).toBe(200);
    expect(body!.stamp).toMatchObject({ fromFringe: true, rows: 2 });
  });

  it("refuses a Fringe cut that ends past the Design's last row, and saves nothing", async () => {
    const alice = await makeUser("stamp-routes");
    expect(await save(alice, fringe({ row: 9 }))).toMatchObject({ status: 400, body: { error: "invalid", field: "rows" } });
    expect((await list(alice, "stitch=brick&drop=1")).body!.stamps).toEqual([]);
  });

  it.each(["designRows", "fringeRows"])("refuses a save without %s", async (field) => {
    const alice = await makeUser("stamp-routes");
    expect(await save(alice, fringe({ row: 6, [field]: undefined }))).toMatchObject({ status: 400, body: { error: "invalid", field } });
  });

  it("takes JSON only", async () => {
    const alice = await makeUser("stamp-routes");
    expect(await save(alice, JSON.stringify(draft()), "text/plain")).toMatchObject({ status: 415 });
    expect(await save(alice, "{")).toMatchObject({ status: 400 });
    expect(await save(alice, "null")).toMatchObject({ status: 400 });
    expect(await names(alice)).toEqual([]);
  });

  it("fits the largest save in the default body limit", async () => {
    // The widest text the schema keeps: three bytes a character (control characters are stripped before it is counted).
    const wide = "珠".repeat(MAX_LABEL);
    const colors = Array.from({ length: MAX_COLORS }, (_, i) => ({
      kind: "custom",
      hex: "#ff0000",
      label: `${wide}${i}`.slice(-MAX_LABEL),
    }));
    const body = JSON.stringify(
      draft({ name: "珠".repeat(MAX_STAMP_NAME), cols: 150, rows: 200, designRows: 200, cells: "0".repeat(MAX_CELLS), colors }),
    );
    const bytes = new TextEncoder().encode(body).byteLength;
    expect(bytes).toBeLessThan(DEFAULT_BODY_LIMIT);
    const request = new Request("http://localhost/stamps", { method: "POST", headers: { "content-length": String(bytes) }, body });
    expect(checkBodySize(request, "/stamps")).toBeNull();
  });
});

describe("a body over the default limit", () => {
  it("is refused with 413 by save and by rename, and changes nothing", async () => {
    const alice = await makeUser("stamp-routes");
    const id = (await save(alice, draft())).body!.stamp.id;
    const padding = "x".repeat(DEFAULT_BODY_LIMIT);

    expect(await save(alice, draft({ name: "Big", padding }))).toMatchObject({ status: 413, body: { error: "too_large" } });
    expect(await change(alice, id, { intent: "rename", name: "Big", padding })).toMatchObject({
      status: 413,
      body: { error: "too_large" },
    });
    expect(await names(alice)).toEqual(["Leaf"]);
  });
});

describe("POST /stamps/:id", () => {
  it("renames and deletes the user's own", async () => {
    const alice = await makeUser("stamp-routes");
    const id = (await save(alice, draft())).body!.stamp.id;

    expect(await change(alice, id, { intent: "rename", name: "  Fern " })).toMatchObject({
      status: 200,
      body: { stamp: { name: "Fern" } },
    });
    expect(await change(alice, id, { intent: "delete" })).toMatchObject({ status: 200, body: { ok: true } });
    expect(await names(alice)).toEqual([]);
  });

  it("refuses an empty name, an unknown intent and another content type", async () => {
    const alice = await makeUser("stamp-routes");
    const id = (await save(alice, draft())).body!.stamp.id;

    expect(await change(alice, id, { intent: "rename", name: "  " })).toMatchObject({ status: 400, body: { error: "invalid" } });
    expect(await change(alice, id, { intent: "drop" })).toMatchObject({ status: 400, body: { error: "invalid" } });
    expect(await change(alice, id, null)).toMatchObject({ status: 400, body: { error: "invalid" } });
    expect(await change(alice, id, "intent=delete", "application/x-www-form-urlencoded")).toMatchObject({ status: 415 });
    expect(await names(alice)).toEqual(["Leaf"]);
  });
});

// Issue #255: the editor reads one Stamp to place it.
describe("GET /stamps/:id", () => {
  const read = async (u: U | null, id: string) => call((await oneRoute()).loader, u, new Request(`http://localhost/stamps/${id}`), { id });

  it("answers with the Stamp and its colours' Beads as the bead picker shows them", async () => {
    const alice = await makeUser("stamp-routes");
    const { bead } = await makeBead(alice, { code: "1" });
    const id = (await save(alice, draft({ colors: [{ kind: "bead", beadId: bead.id }] }))).body!.stamp.id;

    const { status, body } = await read(alice, id);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      stamp: { id, colors: [{ kind: "bead", beadId: bead.id }] },
      beads: [{ id: bead.id, geometry: expect.any(Object), archived: false }],
    });
    expect(body!.stamp).not.toHaveProperty("userId");
  });

  it("is for its owner only", async () => {
    const alice = await makeUser("stamp-routes");
    const bob = await makeUser("stamp-routes");
    const id = (await save(alice, draft())).body!.stamp.id;

    expect(await read(null, id)).toMatchObject({ status: 302, location: "/login" });
    expect(await read(bob, id)).toMatchObject({ status: 404, body: { error: "not_found" } });
  });
});
