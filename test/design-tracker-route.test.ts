/**
 * `/designs/:id/tracker`, the resource route that saves and reads Bead Mode Progress (spec #26 seam A, ticket #30,
 * ADR 0003). D1 integration: the loader and action are called directly with a signed-in context, like
 * test/design-routes.test.ts, whose request guards (415, 413, signed out) this route repeats.
 *
 * Status codes under test: POST 200 `{ progress }`; a refused Progress (corner, Done lines, a bad view setting) or
 * broken JSON 400; another user's design or an unknown id 404; not `application/json` 415; over the body cap 413;
 * another method 405. GET `{ progress }` (null when none), 404 likewise. 409 `conflict` has one source: a resize that
 * lands between the service's check and its write. A Request handed to the action cannot race one, so the service
 * test (test/design-tracker.test.ts, "conflict: a resize that lands ...") proves it, and `toHttp` maps conflict to 409.
 *
 * Framing: these Requests are built in JS, so nothing here shows how a browser's fetch (and its pagehide keepalive
 * send) is framed on the wire. The Worker-level size check is in test/body-limit.test.ts; the real framing is an
 * after-deploy check.
 */
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { sessionContext } from "~/server/session";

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

type Out = { status: number; data: Record<string, unknown>; location: string | null };

/** Runs a loader or action and normalises a thrown or returned Response. */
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
  const data = type.includes("json") ? ((await res.json()) as Out["data"]) : null;
  return { status: res.status, data: data as Out["data"], location: res.headers.get("location") };
}

type Handler = (args: unknown) => Promise<unknown>;
async function routeModule() {
  const mod = (await import("~/routes/design-tracker")) as Record<string, unknown>;
  return { loader: mod.loader as Handler, action: mod.action as Handler, TRACKER_BODY_LIMIT: mod.TRACKER_BODY_LIMIT as number };
}
beforeAll(async () => {
  await routeModule();
}, 30_000);

/** A loom 3 × 4 with a bead in every cell: four Lines of three beads. */
async function fullDesign(u: U) {
  const d = await u.inv.designs.create(
    designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 3, rows: 4, claspMm: "10" }),
  );
  await u.inv.designs.save(d.id, {
    revision: d.revision,
    cols: 3,
    rows: 4,
    grid: "000000000000",
    mask: null,
    palette: [{ kind: "custom", symbol: "A", hex: "#ff0000", label: "red" }],
  } as never);
  return d;
}

const trackerRequest = (id: string, body: BodyInit, contentType: string | null = "application/json", method = "POST") =>
  new Request(`http://localhost/designs/${id}/tracker`, { method, body, headers: contentType ? { "content-type": contentType } : {} });

/** A body stream that counts what anyone pulls from it, so a test can show the action answered without reading it. */
function meteredJson(text: string) {
  const bytes = new TextEncoder().encode(text);
  const meter = { pulled: 0 };
  let sent = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent) return controller.close();
        sent = true;
        meter.pulled += bytes.byteLength;
        controller.enqueue(bytes);
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, meter };
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const send = async (context: RouterContextProvider, id: string, request: Request) => {
  const { action } = await routeModule();
  return call(() => action({ request, params: { id }, context }));
};
const sendJson = (u: U, id: string, value: unknown) => send(sessionFor(u.id), id, trackerRequest(id, JSON.stringify(value)));

describe("/designs/:id/tracker action (resource route)", () => {
  it("200 with { progress }: stored as the reducer normalises it, the design's revision untouched", async () => {
    const d = await fullDesign(alice);
    const before = (await alice.inv.designs.get(d.id))!;
    const res = await sendJson(alice, d.id, { corner: "bottom-left", line: 2, bead: 1, done: "B", view: "word" });
    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      progress: { corner: "bottom-left", line: 2, bead: 1, done: "B", rotate: 0, flip: "none", autoTurn: false, view: "word" },
    });
    expect(await alice.inv.designs.tracker(d.id)).toEqual((res.data as { progress: unknown }).progress);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(before.revision);
  });

  it("the answer holds what was stored, not what was sent: a Line past the end comes back clamped", async () => {
    const d = await fullDesign(alice);
    const res = await sendJson(alice, d.id, { line: 40, bead: 40 });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ progress: { line: 3, bead: 2 } });
  });

  it("400 { error: 'invalid', field: 'corner' } for a corner the stitch does not offer; nothing is stored", async () => {
    const d = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Peyote", stitch: "peyote", bead: "cyl-11", cols: 4, rows: 6, claspMm: "10" }),
    );
    const res = await sendJson(alice, d.id, { corner: "top-left" });
    expect(res.status).toBe(400);
    expect(res.data).toMatchObject({ error: "invalid", field: "corner" });
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("400 for Done lines of the wrong length and for a view setting outside the known values; nothing is stored", async () => {
    const d = await fullDesign(alice);
    expect((await sendJson(alice, d.id, { done: "AAAA" })).data).toMatchObject({ error: "invalid", field: "done" });
    expect((await sendJson(alice, d.id, { rotate: 45 })).status).toBe(400);
    expect((await sendJson(alice, d.id, { view: "grid" })).status).toBe(400);
    expect((await sendJson(alice, d.id, [])).status).toBe(400);
    expect((await sendJson(alice, d.id, "x")).status).toBe(400);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("400 for a broken JSON body; nothing is stored", async () => {
    const d = await fullDesign(alice);
    const res = await send(sessionFor(alice.id), d.id, trackerRequest(d.id, '{"line":'));
    expect(res.status).toBe(400);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("404 for another user's design; Alice's Progress is unchanged", async () => {
    const d = await fullDesign(alice);
    await sendJson(alice, d.id, { line: 2 });
    const res = await sendJson(bob, d.id, { line: 0, done: "H" });
    expect(res.status).toBe(404);
    expect(res.data).toMatchObject({ error: "not_found" });
    expect(await alice.inv.designs.tracker(d.id)).toMatchObject({ line: 2, done: "A" });
  });

  it("404 for an unknown id", async () => {
    expect((await sendJson(alice, "no-such-design", {})).status).toBe(404);
  });

  it("405 for any other method", async () => {
    const d = await fullDesign(alice);
    const res = await send(sessionFor(alice.id), d.id, trackerRequest(d.id, JSON.stringify({ line: 2 }), "application/json", "PUT"));
    expect(res.status).toBe(405);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  // -- request guards: the same ones as /designs/:id/save ----------------------------------------------------

  it("415 for text/plain (a cross-site form can send it without a CORS preflight); the body is not read", async () => {
    const d = await fullDesign(alice);
    const body = meteredJson(JSON.stringify({ line: 2 }));
    const res = await send(sessionFor(alice.id), d.id, trackerRequest(d.id, body.stream, "text/plain"));
    expect(res.status).toBe(415);
    expect(body.meter.pulled).toBe(0);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it("415 for form data and with no content-type header", async () => {
    const d = await fullDesign(alice);
    const form = new FormData();
    form.set("line", "2");
    const multipart = new Request(`http://localhost/designs/${d.id}/tracker`, { method: "POST", body: form });
    expect(multipart.headers.get("content-type")).toMatch(/^multipart\/form-data/); // precondition
    expect((await send(sessionFor(alice.id), d.id, multipart)).status).toBe(415);
    const bare = trackerRequest(d.id, new TextEncoder().encode(JSON.stringify({ line: 2 })), null);
    expect(bare.headers.get("content-type")).toBeNull(); // precondition: a byte body gets no default type
    expect((await send(sessionFor(alice.id), d.id, bare)).status).toBe(415);
    expect(await alice.inv.designs.tracker(d.id)).toBeNull();
  });

  it.each([["application/jsonp"], ["application/json-patch+json"], ["text/json"]])(
    "near miss: content-type %s looks like JSON but is not application/json -> 415",
    async (type) => {
      const d = await fullDesign(alice);
      const res = await send(sessionFor(alice.id), d.id, trackerRequest(d.id, JSON.stringify({ line: 2 }), type));
      expect(res.status).toBe(415);
    },
  );

  it("application/json with a charset parameter is still JSON -> 200", async () => {
    const d = await fullDesign(alice);
    const res = await send(
      sessionFor(alice.id),
      d.id,
      trackerRequest(d.id, JSON.stringify({ line: 2 }), "application/json; charset=utf-8"),
    );
    expect(res.status).toBe(200);
  });

  it("413 when content-length says over the route's cap, before the body is read; near miss: at the cap is read", async () => {
    const d = await fullDesign(alice);
    const { TRACKER_BODY_LIMIT } = await routeModule();
    const body = meteredJson(JSON.stringify({ line: 2 }));
    const over = new Request(`http://localhost/designs/${d.id}/tracker`, {
      method: "POST",
      body: body.stream,
      headers: { "content-type": "application/json", "content-length": String(TRACKER_BODY_LIMIT + 1) },
    });
    expect(over.headers.get("content-length")).toBe(String(TRACKER_BODY_LIMIT + 1)); // precondition: the runtime kept the header
    expect((await send(sessionFor(alice.id), d.id, over)).status).toBe(413);
    expect(body.meter.pulled).toBe(0);

    const at = new Request(`http://localhost/designs/${d.id}/tracker`, {
      method: "POST",
      body: JSON.stringify({ line: 2 }),
      headers: { "content-type": "application/json", "content-length": String(TRACKER_BODY_LIMIT) },
    });
    expect((await send(sessionFor(alice.id), d.id, at)).status).toBe(200);
  });

  it("413 for a body with no content-length that runs past the cap; it stops reading there", async () => {
    const d = await fullDesign(alice);
    const { TRACKER_BODY_LIMIT } = await routeModule();
    const chunk = new TextEncoder().encode(" ".repeat(4096));
    const meter = { pulled: 0 };
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (meter.pulled >= 1024 * 1024) return controller.close();
          meter.pulled += chunk.byteLength;
          controller.enqueue(chunk);
        },
      },
      { highWaterMark: 0 },
    );
    const req = trackerRequest(d.id, stream);
    expect(req.headers.get("content-length")).toBeNull(); // precondition: the size is only known by reading
    expect((await send(sessionFor(alice.id), d.id, req)).status).toBe(413);
    expect(meter.pulled).toBeLessThanOrEqual(TRACKER_BODY_LIMIT + 2 * chunk.byteLength);
  });

  it("signed out -> redirect to /login, and the body is not read", async () => {
    const d = await fullDesign(alice);
    const body = meteredJson(JSON.stringify({ line: 2 }));
    const res = await send(signedOut(), d.id, trackerRequest(d.id, body.stream));
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    expect(res.location ?? "").toMatch(/^\/login/);
    expect(body.meter.pulled).toBe(0);
  });
});

describe("/designs/:id/tracker loader (GET, the reload when a tab regains focus)", () => {
  const load = async (context: RouterContextProvider, id: string) => {
    const { loader } = await routeModule();
    return call(() => loader({ request: new Request(`http://localhost/designs/${id}/tracker`), params: { id }, context }));
  };

  it("{ progress: null } for a design with none, then the saved Progress, then the newer one", async () => {
    const d = await fullDesign(alice);
    expect(await load(sessionFor(alice.id), d.id)).toMatchObject({ status: 200, data: { progress: null } });
    await sendJson(alice, d.id, { line: 2, bead: 1 });
    expect((await load(sessionFor(alice.id), d.id)).data).toMatchObject({ progress: { line: 2, bead: 1 } });
    await sendJson(alice, d.id, { line: 3, bead: 0 });
    expect((await load(sessionFor(alice.id), d.id)).data).toMatchObject({ progress: { line: 3, bead: 0 } });
  });

  it("404 for another user's design (Bob learns nothing of Alice's Progress) and for an unknown id", async () => {
    const d = await fullDesign(alice);
    await sendJson(alice, d.id, { line: 2 });
    const res = await load(sessionFor(bob.id), d.id);
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.data)).not.toContain("progress");
    expect((await load(sessionFor(alice.id), "no-such-design")).status).toBe(404);
  });

  it("signed out -> redirect to /login", async () => {
    const d = await fullDesign(alice);
    const res = await load(signedOut(), d.id);
    expect(res.location ?? "").toMatch(/^\/login/);
  });
});
