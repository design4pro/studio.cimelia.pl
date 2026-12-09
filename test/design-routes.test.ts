/**
 * Design route loaders and actions (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.12 routes,
 * §6 "test/design-routes.test.ts", step 2a.11; acceptance A7, A8, A9, A13, A14, A18). D1 integration: the
 * loaders and actions are called directly with a signed-in context, like test/catalog-routes.test.ts.
 *
 * Status codes under test (§3.12): `/designs/:id/save` maps conflict -> 409, not_found -> 404, invalid or a
 * schema error -> 400, a body that is not application/json -> 415, broken JSON -> 400. `/designs/:id` maps
 * not_found -> 404, conflict and in_use -> 409, other InventoryErrors -> 400, an unknown intent -> 400.
 *
 * Framing: these Requests are built in JS and handed straight to the action, so nothing here shows how a
 * browser's fetch is framed on the wire. The Worker-level size checks for the save route are in
 * test/body-limit.test.ts; the production half is A28 (after deploy).
 *
 * Each route module is imported inside the test that needs it, so a missing route fails only its own tests
 * while the routes are being built (step 2a.10 runs in parallel with this file).
 */
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { encodeMask } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { designCreateSchema } from "~/lib/schemas";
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

type Out = { status: number; data: Record<string, unknown> & unknown; location: string | null };

/** Runs a loader or action and normalises: thrown/returned Response, data(), or a plain value. */
async function call(fn: () => Promise<unknown>): Promise<Out> {
  let out: unknown;
  try {
    out = await fn();
  } catch (e) {
    out = e;
    if (!(e instanceof Response) && !(e && typeof e === "object" && "init" in e && "data" in e)) throw e;
  }
  if (out instanceof Response) {
    const type = out.headers.get("content-type") ?? "";
    const data = type.includes("json") ? await out.json() : null;
    return { status: out.status, data: data as Out["data"], location: out.headers.get("location") };
  }
  if (out && typeof out === "object" && "init" in out && "data" in out) {
    const d = out as { data: unknown; init: { status?: number; headers?: HeadersInit } | null };
    return {
      status: d.init?.status ?? 200,
      data: d.data as Out["data"],
      location: d.init?.headers ? new Headers(d.init.headers).get("location") : null,
    };
  }
  return { status: 200, data: out as Out["data"], location: null };
}

const isRedirect = (r: Out) => r.status >= 300 && r.status < 400;

function form(fields: Record<string, string>) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return body;
}
const post = (path: string, fields: Record<string, string>) =>
  new Request(`http://localhost${path}`, { method: "POST", body: form(fields) });

type Handler = (args: unknown) => Promise<unknown>;
type RouteName = "designs" | "design-new" | "design" | "design-save" | "design-bead-picker";
async function routeModule(name: RouteName) {
  const mod = (
    name === "designs"
      ? await import("~/routes/designs")
      : name === "design-new"
        ? await import("~/routes/design-new")
        : name === "design"
          ? await import("~/routes/design")
          : name === "design-save"
            ? await import("~/routes/design-save")
            : await import("~/routes/design-bead-picker")
  ) as Record<string, unknown>;
  return { loader: mod.loader as Handler, action: mod.action as Handler };
}

// Load the route modules once, outside any test's 5 s budget (the first import pulls the UI component
// tree). allSettled keeps the rule above: a missing route still fails only its own tests.
beforeAll(async () => {
  await Promise.allSettled((["designs", "design-new", "design", "design-save", "design-bead-picker"] as const).map(routeModule));
}, 30_000);

const loom = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({ name: "Loom cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3, claspMm: "10", ...extra });
const bead = (extra: Record<string, unknown> = {}) => ({ name: "Toho Round 11/0 Opaque Black", sizeLabel: "11/0", ...extra });
const custom = (symbol: string, hex = "#ff0000", label = "red") => ({ kind: "custom" as const, symbol, hex, label });
const beadRef = (beadId: string, symbol: string) => ({ kind: "bead" as const, beadId, symbol });

/** A valid save body for a 4 × 3 design: two cells of colour 0. */
const body4x3 = (revision: string, palette: unknown[] = [custom("A")], grid = "00..........") => ({
  revision,
  cols: 4,
  rows: 3,
  grid,
  mask: null,
  palette,
});

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("drt-alice");
  bob = await makeUser("drt-bob");
});

// ---------------------------------------------------------------------------------------------
describe("/designs/new action: create", () => {
  const create = async (u: U, fields: Record<string, string>) => {
    const { action } = await routeModule("design-new");
    return call(() => action({ request: post("/designs/new", { intent: "create", ...fields }), params: {}, context: sessionFor(u.id) }));
  };
  const valid = {
    name: "Summer cuff",
    stitch: "loom",
    bead: "round-11",
    cols: "10",
    rows: "79",
    wristCm: "16",
    easeCm: "1,5",
    claspMm: "10",
  };

  it("valid input -> redirect to /designs/<id> of a new design with the planned size, owned by the caller only", async () => {
    const res = await create(alice, valid);
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    const id = /^\/designs\/([^/?]+)$/.exec(res.location ?? "")?.[1];
    expect(id, `redirect to /designs/:id, got ${res.location}`).toBeTruthy();
    expect(await alice.inv.designs.get(id!)).toMatchObject({
      name: "Summer cuff",
      stitch: "loom",
      cols: 10,
      rows: 79,
      beadSize: "11/0",
      userId: alice.id,
    });
    expect(await bob.inv.designs.get(id!)).toBeNull();
    expect((await bob.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });

  it('a Polish decimal comma is accepted: wrist "16,5" stores 16.5', async () => {
    const res = await create(alice, { ...valid, wristCm: "16,5" });
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    const id = res.location!.split("/")[2];
    expect((await alice.inv.designs.get(id))?.wristCm).toBe(16.5);
  });

  it("too many cells (150 × 201 = 30 150) -> 400 with field errors; nothing created", async () => {
    const res = await create(alice, { ...valid, cols: "150", rows: "201" });
    expect(res.status).toBe(400);
    const errors = (res.data as { errors?: Record<string, unknown> }).errors;
    expect(errors, "400 body carries { errors }").toBeTruthy();
    expect(Object.keys(errors!).some((k) => k === "rows" || k === "cols")).toBe(true);
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });

  it("near miss: exactly 30 000 cells (150 × 200) is accepted", async () => {
    const res = await create(alice, { ...valid, cols: "150", rows: "200" });
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
  });

  it("stringing with 2 columns -> 400; nothing created", async () => {
    const res = await create(alice, { ...valid, stitch: "stringing", cols: "2", cord: "wire" });
    expect(res.status).toBe(400);
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });

  it("server-owned fields in the form are ignored (A14): the design belongs to the caller and starts empty", async () => {
    const res = await create(alice, { ...valid, cols: "2", rows: "2", userId: bob.id, grid: "0000", revision: "chosen", id: "chosen-id" });
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    const id = res.location!.split("/")[2];
    expect(id).not.toBe("chosen-id");
    const doc = await alice.inv.designs.get(id);
    expect(doc).toMatchObject({ userId: alice.id, grid: "....", palette: [] });
    expect(doc?.revision).not.toBe("chosen");
  });

  // Start from a photo (spec #60, ticket #67): the form sends the whole pattern as one `pattern` field.
  const photo = (u: U, pattern: string) => create(u, { ...valid, cols: "2", rows: "2", pattern });
  const total = async (u: U) => (await u.inv.designs.list({ limit: 24, offset: 0 })).total;

  it("decision 8: a pattern field creates the Design with its grid and palette and opens it in the editor", async () => {
    const { bead: mine } = await makeBead(alice, { code: "48" });

    const res = await photo(alice, JSON.stringify({ grid: "0.0.", palette: [beadRef(mine.id, "A")] }));

    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    const doc = await alice.inv.designs.get(res.location!.split("/")[2]);
    expect(doc).toMatchObject({ name: "Summer cuff", cols: 2, rows: 2, grid: "0.0." });
    expect(doc?.palette).toMatchObject([{ kind: "bead", beadId: mine.id, symbol: "A" }]);
  });

  // Keeping the photo (ticket #68): the browser names the photo it holds, and the editor offers to keep that one.
  it("decision 9: the editor is told which photo to offer, and creating stores no image", async () => {
    const res = await create(alice, { ...valid, offerPhoto: "1765123456789" });

    const [, id] = /^\/designs\/([^/?]+)\?photo=1765123456789$/.exec(res.location ?? "") ?? [];
    expect(id, `redirect with the offer, got ${res.location}`).toBeTruthy();
    expect((await alice.inv.designs.get(id!))?.referenceImage).toBeNull();
  });

  it.each(["", "0", "-1", "1.5", "12a", "1&reload=2"])(
    "decision 9: an offer of %j is ignored, and the Design is still made",
    async (offerPhoto) => {
      const res = await create(alice, { ...valid, offerPhoto });

      expect(res.location, `plain redirect, got ${res.location}`).toMatch(/^\/designs\/[^/?]+$/);
    },
  );

  it("decision 8: another user's Bead in the pattern -> 400 on the palette;nothing created", async () => {
    const { bead: bobs } = await makeBead(bob, { code: "48" });

    const res = await photo(alice, JSON.stringify({ grid: "0...", palette: [beadRef(bobs.id, "A")] }));

    expect(res.status).toBe(400);
    expect((res.data as { errors?: Record<string, unknown> }).errors).toHaveProperty("palette");
    expect(await total(alice)).toBe(0);
  });

  it.each([
    ["not JSON", "{"],
    ["no palette", JSON.stringify({ grid: "...." })],
    ["no grid", JSON.stringify({ palette: [] })],
    ["not an object", JSON.stringify("....")],
    ["empty", ""],
  ])("decision 8: a pattern that is %s -> 400, never an empty Design", async (_, pattern) => {
    const res = await photo(alice, pattern);

    expect(res.status).toBe(400);
    expect((res.data as { errors?: Record<string, unknown> }).errors).toHaveProperty("pattern");
    expect(await total(alice)).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
/**
 * A body stream that counts what anyone pulls from it (like body-limit.test.ts's meter), so a test can
 * show the action answered without reading the body.
 */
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
  return { stream, meter, length: bytes.byteLength };
}

describe("/designs/:id/save action (resource route)", () => {
  const saveRequest = (id: string, body: BodyInit, contentType: string | null = "application/json") =>
    new Request(`http://localhost/designs/${id}/save`, {
      method: "POST",
      body,
      headers: contentType ? { "content-type": contentType } : {},
    });
  const save = async (context: RouterContextProvider, id: string, request: Request) => {
    const { action } = await routeModule("design-save");
    return call(() => action({ request, params: { id }, context }));
  };
  const saveJson = (u: U, id: string, value: unknown) => save(sessionFor(u.id), id, saveRequest(id, JSON.stringify(value)));

  it("200 with { revision, updatedAt }; the grid and palette are stored and the revision is new", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await saveJson(alice, d.id, body4x3(d.revision));
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ revision: expect.any(String) });
    expect((res.data as { revision: string }).revision).not.toBe(d.revision);
    expect("updatedAt" in (res.data as object)).toBe(true);
    const after = await alice.inv.designs.get(d.id);
    expect(after).toMatchObject({ grid: "00..........", revision: (res.data as { revision: string }).revision });
    expect(after?.palette).toHaveLength(1);
  });

  it("409 { error: 'conflict' } for a stale revision; the winner's grid stays", async () => {
    const d = await alice.inv.designs.create(loom());
    expect((await saveJson(alice, d.id, body4x3(d.revision))).status).toBe(200);
    const stale = await saveJson(alice, d.id, body4x3(d.revision, [custom("A")], "0000000....."));
    expect(stale.status).toBe(409);
    expect(stale.data).toMatchObject({ error: "conflict" });
    expect((await alice.inv.designs.get(d.id))?.grid).toBe("00..........");
  });

  it("A9 through the route: two saves with the same base revision at once -> one 200, one 409; the stored grid is the 200's", async () => {
    const d = await alice.inv.designs.create(loom());
    const grids = ["0...........", "...........0"];
    const results = await Promise.all(grids.map((g) => saveJson(alice, d.id, body4x3(d.revision, [custom("A")], g))));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = grids[results.findIndex((r) => r.status === 200)];
    expect((await alice.inv.designs.get(d.id))?.grid).toBe(winner);
  });

  it("404 for another user's design (A7); Alice's design is unchanged", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await saveJson(bob, d.id, body4x3(d.revision));
    expect(res.status).toBe(404);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ grid: "............", revision: d.revision });
  });

  it("404 for an unknown id", async () => {
    expect((await saveJson(alice, "no-such-design", body4x3("r"))).status).toBe(404);
  });

  it("400 { error: 'invalid', field: 'palette' } for a palette that names another user's bead (A8); nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    const bobs = await bob.inv.beads.create(bead());
    const res = await saveJson(alice, d.id, body4x3(d.revision, [beadRef(bobs.id, "A")]));
    expect(res.status).toBe(400);
    expect(res.data).toMatchObject({ error: "invalid", field: "palette" });
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ grid: "............", revision: d.revision, palette: [] });
  });

  it("400 for a schema error (grid one cell short) and for a grid index outside the palette; nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    expect((await saveJson(alice, d.id, body4x3(d.revision, [custom("A")], "00.........."))).status).toBe(200); // control
    const rev = (await alice.inv.designs.get(d.id))!.revision;
    expect((await saveJson(alice, d.id, body4x3(rev, [custom("A")], "00........."))).status).toBe(400);
    expect((await saveJson(alice, d.id, body4x3(rev, [custom("A")], "01.........."))).status).toBe(400);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(rev);
  });

  it.each([["null"], ["[]"], ['"text"'], ["42"]])("400 (not 500) for valid JSON that is not a save object: %s", async (text) => {
    const d = await alice.inv.designs.create(loom());
    const res = await save(sessionFor(alice.id), d.id, saveRequest(d.id, text));
    expect(res.status).toBe(400);
  });

  it("A14: hex/code/label on a bead entry and extra keys (userId, preview, id) cannot change what is stored", async () => {
    const d = await alice.inv.designs.create(loom());
    const b = await alice.inv.beads.create(bead({ manufacturerCode: "TR-11-49", colorHex: "#111111" }));
    const res = await saveJson(alice, d.id, {
      ...body4x3(d.revision, [{ ...beadRef(b.id, "A"), hex: "#00ff00", code: "FAKE", label: "Fake" }]),
      userId: bob.id,
      id: "other-id",
      preview: { w: 1, h: 1, cells: "x" },
    });
    expect(res.status).toBe(200);
    const after = await alice.inv.designs.get(d.id);
    expect(after).toMatchObject({ id: d.id, userId: alice.id });
    expect(after?.palette[0]).toMatchObject({ kind: "bead", beadId: b.id, hex: "#111111", code: "TR-11-49", label: b.name });
    expect(await bob.inv.designs.get(d.id)).toBeNull();
  });

  // -- request guards (A13) ---------------------------------------------------------------------

  it("415 for text/plain (a cross-site form can send it without a CORS preflight); the body is not read; nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    const body = meteredJson(JSON.stringify(body4x3(d.revision)));
    const res = await save(sessionFor(alice.id), d.id, saveRequest(d.id, body.stream, "text/plain"));
    expect(res.status).toBe(415);
    expect(body.meter.pulled).toBe(0);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
  });

  it("415 for form data (multipart) and for urlencoded; nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    const multipart = new Request(`http://localhost/designs/${d.id}/save`, { method: "POST", body: form({ revision: d.revision }) });
    expect(multipart.headers.get("content-type")).toMatch(/^multipart\/form-data/); // precondition
    expect((await save(sessionFor(alice.id), d.id, multipart)).status).toBe(415);
    const urlencoded = saveRequest(d.id, new URLSearchParams({ revision: d.revision }).toString(), "application/x-www-form-urlencoded");
    expect((await save(sessionFor(alice.id), d.id, urlencoded)).status).toBe(415);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
  });

  it("415 with no content-type header", async () => {
    const d = await alice.inv.designs.create(loom());
    const req = saveRequest(d.id, new TextEncoder().encode(JSON.stringify(body4x3(d.revision))), null);
    expect(req.headers.get("content-type")).toBeNull(); // precondition: a byte body gets no default type
    expect((await save(sessionFor(alice.id), d.id, req)).status).toBe(415);
  });

  it.each([["application/jsonp"], ["application/json-patch+json"], ["text/json"], ["application/x-json"]])(
    "near miss: content-type %s looks like JSON but is not application/json -> 415",
    async (type) => {
      const d = await alice.inv.designs.create(loom());
      const res = await save(sessionFor(alice.id), d.id, saveRequest(d.id, JSON.stringify(body4x3(d.revision)), type));
      expect(res.status).toBe(415);
      expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
    },
  );

  it("application/json with a charset parameter is still JSON -> 200", async () => {
    // Resolved ambiguity: the plan says "must be application/json". A media-type parameter does not change
    // the type (RFC 9110 §8.3.1), so `application/json; charset=utf-8` is accepted.
    const d = await alice.inv.designs.create(loom());
    const res = await save(
      sessionFor(alice.id),
      d.id,
      saveRequest(d.id, JSON.stringify(body4x3(d.revision)), "application/json; charset=utf-8"),
    );
    expect(res.status).toBe(200);
  });

  it("400 for a broken JSON body; nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await save(sessionFor(alice.id), d.id, saveRequest(d.id, '{"revision":'));
    expect(res.status).toBe(400);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
  });

  // -- body size (security audit, low): the action bounds what it reads itself, on top of the Worker's cap --------

  /** A JSON-ish body of `total` bytes sent in 64 KB chunks, counting how much the reader pulled. */
  function chunkedBody(total: number) {
    const chunk = new TextEncoder().encode(" ".repeat(64 * 1024));
    const meter = { pulled: 0 };
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (meter.pulled >= total) return controller.close();
          meter.pulled += chunk.byteLength;
          controller.enqueue(chunk);
        },
      },
      { highWaterMark: 0 },
    );
    return { stream, meter };
  }

  it("413 for a 1 MB body with no content-length; it stops reading past 256 KB; nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    const body = chunkedBody(1024 * 1024);
    const req = saveRequest(d.id, body.stream);
    expect(req.headers.get("content-length")).toBeNull(); // precondition: the size is only known by reading
    const res = await save(sessionFor(alice.id), d.id, req);
    expect(res.status).toBe(413);
    expect(body.meter.pulled).toBeLessThanOrEqual(256 * 1024 + 64 * 1024);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
  });

  it("413 when content-length says over 256 KB, before the body is read", async () => {
    const d = await alice.inv.designs.create(loom());
    const body = meteredJson(JSON.stringify(body4x3(d.revision)));
    const req = new Request(`http://localhost/designs/${d.id}/save`, {
      method: "POST",
      body: body.stream,
      headers: { "content-type": "application/json", "content-length": String(256 * 1024 + 1) },
    });
    expect(req.headers.get("content-length")).toBe(String(256 * 1024 + 1)); // precondition: runtime kept the header
    const res = await save(sessionFor(alice.id), d.id, req);
    expect(res.status).toBe(413);
    expect(body.meter.pulled).toBe(0);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
  });

  it("near miss: the largest valid save (150 × 200, every cell painted and locked, 62 colours) -> 200", async () => {
    const d = await alice.inv.designs.create(loom({ cols: 150, rows: 200 }));
    const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let grid = "";
    for (let i = 0; i < 30_000; i++) grid += alphabet[i % 62];
    const label = "żółćęśąźń".repeat(9).slice(0, 80);
    const palette = SYMBOLS.map((sym, i) => custom(sym, `#${(0xabc000 + i).toString(16)}`, label));
    const mask = encodeMask(new Uint8Array(30_000).fill(1));
    const value = { revision: d.revision, cols: 150, rows: 200, grid, mask, palette };
    expect(new TextEncoder().encode(JSON.stringify(value)).length).toBeGreaterThan(40_000); // precondition: really the big one
    const res = await saveJson(alice, d.id, value);
    expect(res.status, JSON.stringify(res.data)).toBe(200);
    expect((await alice.inv.designs.get(d.id))?.grid).toBe(grid);
  });

  it("signed out -> redirect to /login, and the body is not read", async () => {
    const d = await alice.inv.designs.create(loom());
    const body = meteredJson(JSON.stringify(body4x3(d.revision)));
    const res = await save(signedOut(), d.id, saveRequest(d.id, body.stream));
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    expect(res.location ?? "").toMatch(/^\/login/);
    expect(body.meter.pulled).toBe(0);
    expect((await alice.inv.designs.get(d.id))?.revision).toBe(d.revision);
  });
});

describe("/designs/:id/save loader (GET, for 'Keep mine')", () => {
  const load = async (context: RouterContextProvider, id: string) => {
    const { loader } = await routeModule("design-save");
    return call(() => loader({ request: new Request(`http://localhost/designs/${id}/save`), params: { id }, context }));
  };

  it("returns { revision } of the current revision, and follows a save", async () => {
    const d = await alice.inv.designs.create(loom());
    const first = await load(sessionFor(alice.id), d.id);
    expect(first.status).toBe(200);
    expect(first.data).toMatchObject({ revision: d.revision });
    const saved = await alice.inv.designs.save(d.id, body4x3(d.revision) as never);
    expect((await load(sessionFor(alice.id), d.id)).data).toMatchObject({ revision: saved.revision });
  });

  it("another user's design and an unknown id -> 404 (no revision leaks)", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await load(sessionFor(bob.id), d.id);
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.data ?? null)).not.toContain(d.revision);
    expect((await load(sessionFor(alice.id), "no-such-design")).status).toBe(404);
  });

  it("signed out -> redirect to /login", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await load(signedOut(), d.id);
    expect(res.location ?? "").toMatch(/^\/login/);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/designs/:id action: settings, duplicate, delete", () => {
  const act = async (u: U, id: string, fields: Record<string, string>) => {
    const { action } = await routeModule("design");
    return call(() => action({ request: post(`/designs/${id}`, fields), params: { id }, context: sessionFor(u.id) }));
  };

  it('settings: changes name, collection and clasp ("12,5" -> 12.5); revision and grid unchanged', async () => {
    const d = await alice.inv.designs.create(loom());
    const saved = await alice.inv.designs.save(d.id, body4x3(d.revision) as never);
    const res = await act(alice, d.id, { intent: "settings", name: "Renamed", collection: "Summer", claspMm: "12,5" });
    expect(res.status).toBe(200);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({
      name: "Renamed",
      collection: "Summer",
      claspMm: 12.5,
      revision: saved.revision,
      grid: "00..........",
    });
  });

  it("settings: an invalid value (empty name) -> 400; nothing changes", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await act(alice, d.id, { intent: "settings", name: "" });
    expect(res.status).toBe(400);
    expect((await alice.inv.designs.get(d.id))?.name).toBe("Loom cuff");
  });

  it("duplicate: redirects to the copy, which has the same grid and palette, a new id and revision", async () => {
    const d = await alice.inv.designs.create(loom());
    await alice.inv.designs.save(d.id, body4x3(d.revision) as never);
    const res = await act(alice, d.id, { intent: "duplicate", name: "Loom cuff (copy)" });
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    const id = /^\/designs\/([^/?]+)$/.exec(res.location ?? "")?.[1];
    expect(id, `redirect to the copy, got ${res.location}`).toBeTruthy();
    expect(id).not.toBe(d.id);
    const copy = await alice.inv.designs.get(id!);
    const src = await alice.inv.designs.get(d.id);
    expect(copy).toMatchObject({ name: "Loom cuff (copy)", grid: src!.grid, userId: alice.id });
    expect(copy?.palette).toEqual(src?.palette);
    expect(copy?.revision).not.toBe(src?.revision);
  });

  it("delete: removes the design and redirects to /designs", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await act(alice, d.id, { intent: "delete" });
    expect(res.location).toBe("/designs");
    expect(await alice.inv.designs.get(d.id)).toBeNull();
  });

  it("an unknown intent -> 400", async () => {
    const d = await alice.inv.designs.create(loom());
    expect((await act(alice, d.id, { intent: "nope" })).status).toBe(400);
    expect((await act(alice, d.id, {})).status).toBe(400);
  });

  it.each([
    ["settings", { name: "hacked", collection: "x" }],
    ["duplicate", { name: "stolen" }],
    ["delete", {}],
  ] as const)("another user's design id -> 404 for %s, and Alice's design is unchanged (A7)", async (intent, fields) => {
    const d = await alice.inv.designs.create(loom());
    const res = await act(bob, d.id, { intent, ...fields });
    expect(res.status).toBe(404);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ name: "Loom cuff", collection: null, revision: d.revision });
    expect((await bob.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });
});

describe("/designs/:id loader", () => {
  const load = async (u: U, id: string) => {
    const { loader } = await routeModule("design");
    return call(() => loader({ request: new Request(`http://localhost/designs/${id}`), params: { id }, context: sessionFor(u.id) }));
  };
  const docOf = (data: unknown) => ((data as { design?: unknown }).design ?? data) as { id: string; palette: unknown[] };

  it("returns the design; sizes are the user's own bead sizes, archived beads' sizes included (A36)", async () => {
    const d = await alice.inv.designs.create(loom());
    await alice.inv.beads.create(bead({ name: "A 11", sizeLabel: "11o" })); // stored normalised as 11/0
    const archived = await alice.inv.beads.create(bead({ name: "A 15", sizeLabel: "15/0" }));
    await alice.inv.beads.setArchived(archived.id, true);
    await bob.inv.beads.create(bead({ name: "B 8", sizeLabel: "8/0" }));
    const res = await load(alice, d.id);
    expect(res.status).toBe(200);
    expect(docOf(res.data).id).toBe(d.id);
    const sizes = (res.data as { sizes: string[] }).sizes;
    expect(sizes).toContain("11/0");
    expect(sizes).toContain("15/0");
    expect(sizes, "Bob's 8/0 bead must not add 8/0 to Alice's list").not.toContain("8/0");
  });

  it("another user's design and an unknown id -> 404", async () => {
    const d = await alice.inv.designs.create(loom());
    expect((await load(bob, d.id)).status).toBe(404);
    expect((await load(alice, "no-such-design")).status).toBe(404);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/designs/bead-picker?q=&size=&showArchived= (GET resource route)", () => {
  const pick = async (context: RouterContextProvider, query: string) => {
    const { loader } = await routeModule("design-bead-picker");
    return call(() => loader({ request: new Request(`http://localhost/designs/bead-picker${query}`), params: {}, context }));
  };
  const listOf = (data: unknown) => (Array.isArray(data) ? data : (data as { beads: unknown[] }).beads) as Record<string, unknown>[];
  const names = (data: unknown) =>
    listOf(data)
      .map((b) => b.name as string)
      .sort();

  it("returns only the signed-in user's beads (A7)", async () => {
    await alice.inv.beads.create(bead({ name: "Alice black" }));
    await bob.inv.beads.create(bead({ name: "Bob black" }));
    const res = await pick(sessionFor(alice.id), "?q=black");
    expect(res.status).toBe(200);
    expect(names(res.data)).toEqual(["Alice black"]);
  });

  it("archived beads are hidden unless showArchived=1", async () => {
    await alice.inv.beads.create(bead({ name: "Active black" }));
    const old = await alice.inv.beads.create(bead({ name: "Archived black" }));
    await alice.inv.beads.setArchived(old.id, true);
    expect(names((await pick(sessionFor(alice.id), "?q=black")).data)).toEqual(["Active black"]);
    expect(names((await pick(sessionFor(alice.id), "?q=black&showArchived=1")).data)).toEqual(["Active black", "Archived black"]);
  });

  it("size=11o matches beads stored as 11/0; near miss: a 15/0 bead is not matched", async () => {
    await alice.inv.beads.create(bead({ name: "Eleven", sizeLabel: "11/0" }));
    await alice.inv.beads.create(bead({ name: "Fifteen", sizeLabel: "15/0" }));
    expect(names((await pick(sessionFor(alice.id), "?size=11o")).data)).toEqual(["Eleven"]);
    expect(names((await pick(sessionFor(alice.id), "?size=11%2F0")).data)).toEqual(["Eleven"]);
  });

  it("returns at most 40 beads", async () => {
    for (let i = 0; i < 42; i++) await alice.inv.beads.create(bead({ name: `Black ${String(i).padStart(2, "0")}` }));
    expect(listOf((await pick(sessionFor(alice.id), "?q=black")).data)).toHaveLength(40);
  });

  it("each result carries only the picker's fields (no userId)", async () => {
    await alice.inv.beads.create(bead({ name: "Alice black" }));
    const [first] = listOf((await pick(sessionFor(alice.id), "?q=black")).data);
    // §3.12's list, plus `geometry` (resolved: the PickerBead type carries the bead's geometry for the stats panel;
    // it is derived data of the user's own bead, not another user's or a server-only field).
    // And the catalog facts of the user's own bead that the Palette row's preview shows (issue #149).
    const allowed = [
      "id",
      "name",
      "code",
      "colorHex",
      "imageKey",
      "sizeLabel",
      "archived",
      "stock",
      "beadsPerGram",
      "geometry",
      "brand",
      "finish",
      "colorFamily",
      "shape",
      "supplier",
      "price",
      "currency",
      "notes",
      "sourceUrl",
    ];
    expect(Object.keys(first).filter((k) => !allowed.includes(k))).toEqual([]);
    expect(first).toMatchObject({ name: "Alice black", sizeLabel: "11/0", archived: false });
  });

  it("signed out -> redirect to /login", async () => {
    const res = await pick(signedOut(), "?q=black");
    expect(res.location ?? "").toMatch(/^\/login/);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/designs loader and action", () => {
  const load = async (u: U, query = "") => {
    const { loader } = await routeModule("designs");
    return call(() => loader({ request: new Request(`http://localhost/designs${query}`), params: {}, context: sessionFor(u.id) }));
  };
  const act = async (u: U, fields: Record<string, string>) => {
    const { action } = await routeModule("designs");
    return call(() => action({ request: post("/designs", fields), params: {}, context: sessionFor(u.id) }));
  };
  const designsOf = (data: unknown) => (data as { designs: Record<string, unknown>[] }).designs;

  it("lists only the user's designs, with finishedLengthMm and no grid (A7, A35)", async () => {
    const d = await alice.inv.designs.create(loom({ name: "Alice cuff" }));
    await bob.inv.designs.create(loom({ name: "Bob cuff" }));
    const res = await load(alice);
    expect(res.status).toBe(200);
    const list = designsOf(res.data);
    expect(list.map((x) => x.id)).toEqual([d.id]);
    expect(list[0]).toMatchObject({ finishedLengthMm: expect.any(Number) });
    expect("grid" in list[0]).toBe(false);
  });

  it("?q= filters by name", async () => {
    await alice.inv.designs.create(loom({ name: "Blue cuff" }));
    await alice.inv.designs.create(loom({ name: "Red cuff" }));
    expect(designsOf((await load(alice, "?q=blue")).data).map((x) => x.name)).toEqual(["Blue cuff"]);
  });

  it("duplicate: a copy with the given name appears in the caller's list", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await act(alice, { intent: "duplicate", id: d.id, name: "Loom cuff (copy)" });
    expect(res.status).toBeLessThan(400);
    const names = (await alice.inv.designs.list({ limit: 24, offset: 0 })).designs.map((x) => x.name).sort();
    expect(names).toEqual(["Loom cuff", "Loom cuff (copy)"]);
  });

  it("delete: the design is gone", async () => {
    const d = await alice.inv.designs.create(loom());
    const res = await act(alice, { intent: "delete", id: d.id });
    expect(res.status).toBeLessThan(400);
    expect(await alice.inv.designs.get(d.id)).toBeNull();
  });

  it.each([
    ["duplicate", { name: "stolen" }],
    ["delete", {}],
  ] as const)("another user's design id -> 404 for %s; nothing changes for either user (A7)", async (intent, fields) => {
    const d = await alice.inv.designs.create(loom());
    const res = await act(bob, { intent, id: d.id, ...fields });
    expect(res.status).toBe(404);
    expect(await alice.inv.designs.get(d.id)).not.toBeNull();
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(1);
    expect((await bob.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });

  it("an unknown intent -> 400", async () => {
    expect((await act(alice, { intent: "nope" })).status).toBe(400);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 2a security fix: the per-user design limit (500) maps to 409 on every route that adds a design.
describe("design limit -> 409", () => {
  /** 500 minimal designs in one INSERT … SELECT (see test/designs.test.ts seedDesigns). */
  async function seedDesigns(userId: string, n: number) {
    await env.DB.prepare(
      `with recursive seq(i) as (select 1 union all select i + 1 from seq where i < ?2)
       insert into design (id, user_id, name, stitch, bead_size, bead_shape, cols, rows, grid, mask, palette, preview,
                           beadwork_length_mm, revision, wrist_cm, ease_cm, clasp_mm, cord, collection)
       select lower(hex(randomblob(16))), ?1, 'Seeded ' || i, 'loom', '11/0', 'round', 1, 1, '.', null, '[]',
              '{"cols":1,"rows":1,"cells":".","colors":[]}', 0, lower(hex(randomblob(16))), null, null, null, null, null
       from seq`,
    )
      .bind(userId, n)
      .run();
  }
  const total = async (u: U) => (await u.inv.designs.list({ limit: 1, offset: 0 })).total;
  const valid = { intent: "create", name: "One too many", stitch: "loom", bead: "round-11", cols: "4", rows: "3", claspMm: "10" };

  it("/designs/new create at 500 -> 409; no row added", async () => {
    await seedDesigns(alice.id, 500);
    const { action } = await routeModule("design-new");
    const res = await call(() => action({ request: post("/designs/new", valid), params: {}, context: sessionFor(alice.id) }));
    expect(res.status).toBe(409);
    expect(await total(alice)).toBe(500);
  });

  it("near miss: /designs/new create for Alice still redirects while Bob is at 500", async () => {
    await seedDesigns(bob.id, 500);
    const { action } = await routeModule("design-new");
    const res = await call(() => action({ request: post("/designs/new", valid), params: {}, context: sessionFor(alice.id) }));
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    expect(await total(alice)).toBe(1);
  });

  it("/designs/:id duplicate at 500 -> 409; no row added", async () => {
    await seedDesigns(alice.id, 499);
    const d = await alice.inv.designs.create(loom());
    const { action } = await routeModule("design");
    const res = await call(() =>
      action({
        request: post(`/designs/${d.id}`, { intent: "duplicate", name: "Copy" }),
        params: { id: d.id },
        context: sessionFor(alice.id),
      }),
    );
    expect(res.status).toBe(409);
    expect(await total(alice)).toBe(500);
  });

  it("/designs duplicate intent at 500 -> 409; no row added", async () => {
    await seedDesigns(alice.id, 499);
    const d = await alice.inv.designs.create(loom());
    const { action } = await routeModule("designs");
    const res = await call(() =>
      action({ request: post("/designs", { intent: "duplicate", id: d.id, name: "Copy" }), params: {}, context: sessionFor(alice.id) }),
    );
    expect(res.status).toBe(409);
    expect(await total(alice)).toBe(500);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 2b (plan rev 4, §3.15.4 "/designs loader"; §6 2b "test/design-routes.test.ts"; acceptance B11).
describe("2b: /designs loader with ?collection=", () => {
  type ListData = { designs: { id: string; collection: string | null }[]; total: number; collections: string[]; collection: string | null };
  const listAs = async (u: U, query: string) => {
    const { loader } = await routeModule("designs");
    const res = await call(() =>
      loader({ request: new Request(`http://localhost/designs${query}`), params: {}, context: sessionFor(u.id) }),
    );
    expect(res.status).toBe(200);
    return res.data as unknown as ListData;
  };

  it("?collection=Lato returns only those designs, plus collections and the current collection", async () => {
    const lato = await alice.inv.designs.create(loom({ name: "Summer", collection: "Lato" }));
    await alice.inv.designs.create(loom({ name: "lower", collection: "lato" }));
    await alice.inv.designs.create(loom({ name: "none" }));
    const r = await listAs(alice, "?collection=Lato");
    expect(r.designs.map((d) => d.id)).toEqual([lato.id]);
    expect(r.total).toBe(1);
    expect(r.collection).toBe("Lato");
    expect([...r.collections].sort()).toEqual(["Lato", "lato"].sort());
  });

  it("near miss: ?collection=lato does not show the 'Lato' design (exact, case-sensitive)", async () => {
    await alice.inv.designs.create(loom({ collection: "Lato" }));
    const r = await listAs(alice, "?collection=lato");
    expect(r.designs).toEqual([]);
    expect(r.collection).toBe("lato");
  });

  it("?collection= (empty) and no parameter show all designs, collection null", async () => {
    await alice.inv.designs.create(loom({ collection: "Lato" }));
    await alice.inv.designs.create(loom());
    for (const q of ["?collection=", ""]) {
      const r = await listAs(alice, q);
      expect(r.total, q).toBe(2);
      expect(r.collection, q).toBeNull();
      expect(r.collections, q).toEqual(["Lato"]);
    }
  });

  it("?collection=<Bob's collection> shows Alice nothing, and Bob's collections are never listed for Alice", async () => {
    await bob.inv.designs.create(loom({ collection: "Bob only" }));
    await alice.inv.designs.create(loom({ collection: "Lato" }));
    const r = await listAs(alice, "?collection=Bob%20only");
    expect(r.designs).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.collections).toEqual(["Lato"]);
  });

  it("collection combines with q", async () => {
    const hit = await alice.inv.designs.create(loom({ name: "Cuff", collection: "Lato" }));
    await alice.inv.designs.create(loom({ name: "Ring", collection: "Lato" }));
    await alice.inv.designs.create(loom({ name: "Cuff", collection: "Zima" }));
    const r = await listAs(alice, "?collection=Lato&q=Cuff");
    expect(r.designs.map((d) => d.id)).toEqual([hit.id]);
  });

  it("signed out -> redirect to /login", async () => {
    const { loader } = await routeModule("designs");
    const res = await call(() =>
      loader({ request: new Request("http://localhost/designs?collection=Lato"), params: {}, context: signedOut() }),
    );
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    expect(res.location).toMatch(/^\/login/);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 3a: peyote and brick (plan docs/plans/beadbrush-parity-phase-3a.md §3.7, §6 "test/design-routes.test.ts", G14).
// The design-new and design-save routes did not change in 3a; these pin that the widened stitch enum and the
// cols >= minCols(stitch) rule reach the user as a redirect or a 400 with the field.
describe("3a: peyote and brick through the routes", () => {
  const create = async (u: U, fields: Record<string, string>) => {
    const { action } = await routeModule("design-new");
    return call(() => action({ request: post("/designs/new", { intent: "create", ...fields }), params: {}, context: sessionFor(u.id) }));
  };
  const count = (u: U) => u.inv.designs.list({ limit: 24, offset: 0 }).then((r) => r.total);
  const base = { name: "Peyote cuff", bead: "cyl-11", cols: "10", rows: "10", claspMm: "10" };

  it("POST /designs/new with peyote -> redirect to the new design's editor; stored as peyote, owned by the caller only", async () => {
    const res = await create(alice, { ...base, stitch: "peyote" });
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    const id = /^\/designs\/([^/?]+)$/.exec(res.location ?? "")?.[1];
    expect(id, `redirect to /designs/:id, got ${res.location}`).toBeTruthy();
    expect(await alice.inv.designs.get(id!)).toMatchObject({
      stitch: "peyote",
      cols: 10,
      rows: 10,
      beadShape: "cylinder",
      userId: alice.id,
    });
    expect(await bob.inv.designs.get(id!)).toBeNull();
  });

  it("near miss: POST /designs/new with brick and cols 2 -> redirect, stored as brick", async () => {
    const res = await create(alice, { ...base, stitch: "brick", cols: "2" });
    expect(isRedirect(res), `status ${res.status}`).toBe(true);
    expect(await alice.inv.designs.get(res.location!.split("/")[2])).toMatchObject({ stitch: "brick", cols: 2 });
  });

  it("POST /designs/new with brick and cols 1 -> 400 with errors.cols; nothing created", async () => {
    const res = await create(alice, { ...base, stitch: "brick", cols: "1" });
    expect(res.status).toBe(400);
    const errors = (res.data as { errors?: Record<string, unknown> }).errors;
    expect(errors?.cols, `errors: ${JSON.stringify(errors)}`).toBeTruthy();
    expect(await count(alice)).toBe(0);
  });

  it("POST /designs/new with peyote and cols 1 -> 400 with errors.cols; nothing created", async () => {
    const res = await create(alice, { ...base, stitch: "peyote", cols: "1" });
    expect(res.status).toBe(400);
    expect((res.data as { errors?: Record<string, unknown> }).errors?.cols).toBeTruthy();
    expect(await count(alice)).toBe(0);
  });

  it('POST /designs/new with an unknown stitch ("kite") -> 400; nothing created', async () => {
    const res = await create(alice, { ...base, stitch: "kite" });
    expect(res.status).toBe(400);
    expect(await count(alice)).toBe(0);
  });

  it("save route: a peyote save with cols 1 -> 400 { error: 'invalid', field: 'cols' }; nothing changes", async () => {
    const d = await alice.inv.designs.create(designCreateSchema.parse({ ...base, stitch: "peyote", cols: 4, rows: 3 }));
    const { action } = await routeModule("design-save");
    const request = new Request(`http://localhost/designs/${d.id}/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ revision: d.revision, cols: 1, rows: 3, grid: "...", mask: null, palette: [] }),
    });
    const res = await call(() => action({ request, params: { id: d.id }, context: sessionFor(alice.id) }));
    expect(res.status).toBe(400);
    expect(res.data).toMatchObject({ error: "invalid", field: "cols" });
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ cols: 4, rows: 3, revision: d.revision });
  });

  it("save route: user B saving user A's peyote design -> 404; A's design is unchanged", async () => {
    const d = await alice.inv.designs.create(designCreateSchema.parse({ ...base, stitch: "peyote", cols: 4, rows: 3 }));
    const { action } = await routeModule("design-save");
    const request = new Request(`http://localhost/designs/${d.id}/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body4x3(d.revision)),
    });
    const res = await call(() => action({ request, params: { id: d.id }, context: sessionFor(bob.id) }));
    expect(res.status).toBe(404);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ grid: "............", revision: d.revision });
  });
});

// ---------------------------------------------------------------------------------------------
// Spec #26, ticket #34: Subtract (`/designs/:id/deduction`) and Undo (`/designs/:id/deduction/undo`), two resource
// routes. Status codes: conflict -> 409, not_found -> 404, invalid -> 400. These Requests are built in JS and handed
// to the action; the browser's own form framing is covered by e2e/tests/deduction.spec.ts.
describe("Subtract and Undo (resource routes)", () => {
  async function deductionRoutes() {
    const subtract = (await import("~/routes/design-deduction")) as unknown as { action: Handler };
    const undo = (await import("~/routes/design-deduction-undo")) as unknown as { action: Handler };
    const run = (route: { action: Handler }, u: U | null, id: string, method = "POST") =>
      call(() =>
        route.action({
          // `{}` as JSON: the routes refuse any other content type (415, test/design-deduction-route.test.ts).
          request: new Request(`http://localhost/designs/${id}/deduction`, {
            method,
            body: "{}",
            headers: { "content-type": "application/json" },
          }),
          params: { id },
          context: u ? sessionFor(u.id) : signedOut(),
        }),
      );
    return {
      subtract: (u: U | null, id: string, method?: string) => run(subtract, u, id, method),
      undo: (u: U | null, id: string, method?: string) => run(undo, u, id, method),
    };
  }
  const stocked = async (u: U, code: string) => {
    const { bead, itemId } = await makeBead(u, { code, bpg: 100, item: { quantity: 10 } });
    return { itemId: itemId!, design: await makeDesign(u, [{ kind: "bead", beadId: bead.id }], [250]) };
  };

  it("Subtract answers 200 with what was subtracted; Subtract again -> 409, and the stock is taken once", async () => {
    const { subtract } = await deductionRoutes();
    const { itemId, design: d } = await stocked(alice, "RT-01");

    const first = await subtract(alice, d.id);
    expect(first.status).toBe(200);
    expect(first.data).toMatchObject({ deduction: { lines: { items: [{ itemId, subtracted: 2.5, short: 0 }], skipped: [] } } });
    const second = await subtract(alice, d.id);
    expect(second.status).toBe(409);
    expect(second.data).toEqual({ error: "conflict" });
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(7.5);
  });

  it("Subtract with nothing to subtract -> 400", async () => {
    const { subtract } = await deductionRoutes();
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#ff0000", label: "Red" }], [100]);

    const res = await subtract(alice, d.id);
    expect(res.status).toBe(400);
    expect(res.data).toEqual({ error: "invalid" });
  });

  it("Subtract on an unknown design -> 404; on another user's design -> 404 and nothing changes", async () => {
    const { subtract } = await deductionRoutes();
    const { itemId, design: d } = await stocked(alice, "RT-02");

    expect((await subtract(alice, crypto.randomUUID())).status).toBe(404);
    const res = await subtract(bob, d.id);
    expect(res.status).toBe(404);
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(10);
    expect((await alice.inv.designs.materials(d.id)).deduction).toBeNull();
  });

  it("Undo answers 200 and gives the stock back; Undo again -> 404 (no Deduction)", async () => {
    const { subtract, undo } = await deductionRoutes();
    const { itemId, design: d } = await stocked(alice, "RT-03");
    await subtract(alice, d.id);

    const first = await undo(alice, d.id);
    expect(first.status).toBe(200);
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(10);
    const second = await undo(alice, d.id);
    expect(second.status).toBe(404);
    expect(second.data).toEqual({ error: "not_found" });
    expect((await subtract(alice, d.id)).status).toBe(200);
  });

  it("Undo of another user's Deduction or an unknown design -> 404, and the Deduction stays", async () => {
    const { subtract, undo } = await deductionRoutes();
    const { itemId, design: d } = await stocked(alice, "RT-04");
    await subtract(alice, d.id);

    expect((await undo(bob, d.id)).status).toBe(404);
    expect((await undo(alice, crypto.randomUUID())).status).toBe(404);
    expect((await alice.inv.items.get(itemId))?.quantity).toBe(7.5);
    expect((await alice.inv.designs.materials(d.id)).deduction).not.toBeNull();
  });

  it("another method than POST -> 405; signed out -> a redirect to the login", async () => {
    const { subtract, undo } = await deductionRoutes();
    const { design: d } = await stocked(alice, "RT-05");

    for (const route of [subtract, undo]) {
      const res = await route(alice, d.id, "DELETE");
      expect(res.status).toBe(405);
      expect(isRedirect(await route(null, d.id))).toBe(true);
    }
    expect((await alice.inv.designs.materials(d.id)).deduction).toBeNull();
  });
});
