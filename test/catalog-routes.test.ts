/**
 * Catalog route loaders and actions (plan docs/plans/bead-designer-phase-1-catalog.md §3.8, §3.13,
 * §6 "catalog-routes.test.ts", acceptance 16, 29–33). D1 integration: the loaders and actions are
 * called directly with a signed-in context, like test/images.test.ts does for the item route.
 * `importFromUrl` is faked with vi.mock; nothing here touches the network.
 *
 * Each route module is imported inside the test that needs it, so a missing route fails only its
 * own tests while the routes are being built.
 */
import { env } from "cloudflare:workers";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import resources from "~/locales";
import { createDb } from "~/server/db/client";
import { bead as beadTable, user } from "~/server/db/schema";
import { eq } from "drizzle-orm";
import { ImportError, importFromUrl } from "~/server/import";
import { parseProductPage } from "~/server/import/parse";
import { storeImage } from "~/server/images";
import { inventory } from "~/server/inventory";
import { sessionContext } from "~/server/session";
import royalStone from "./fixtures/royal-stone-toho-round-8-0-cobalt.html?raw";

vi.mock("~/server/import", async (importOriginal) => {
  const real = await importOriginal<typeof import("~/server/import")>();
  return { ...real, importFromUrl: vi.fn(real.importFromUrl) };
});
const importMock = vi.mocked(importFromUrl);

const db = createDb(env.DB);
const URL_ = "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html";
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);
/** ImportError with the §3.13 constructor (code, message, status?). */
const CodedImportError = ImportError as unknown as new (code: string, message: string, status?: number) => ImportError;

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

function form(fields: Record<string, string | File>) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return body;
}
const post = (path: string, fields: Record<string, string | File>) =>
  new Request(`http://localhost${path}`, { method: "POST", body: form(fields) });

type Handler = (args: unknown) => Promise<unknown>;
async function routeModule(name: "catalog" | "catalog-new" | "catalog-bead" | "catalog-link-candidates" | "item") {
  const mod = (
    name === "catalog"
      ? await import("~/routes/catalog")
      : name === "catalog-new"
        ? await import("~/routes/catalog-new")
        : name === "catalog-bead"
          ? await import("~/routes/catalog-bead")
          : name === "catalog-link-candidates"
            ? await import("~/routes/catalog-link-candidates")
            : await import("~/routes/item")
  ) as Record<string, unknown>;
  return { loader: mod.loader as Handler, action: mod.action as Handler };
}

const bead = (extra: Record<string, unknown> = {}) => ({ name: "Toho Round 8/0 Transparent Cobalt", ...extra });
const item = (extra: Record<string, unknown> = {}) => ({ name: "Toho Round 8/0 Transparent Cobalt", unit: "g", ...extra });

/** Test setup: gives a bead a photo directly in D1 (imageKey is not writable through create/update input). */
async function withPhoto<T extends { id: string }>(b: T, key: string) {
  const [row] = await db.update(beadTable).set({ imageKey: key }).where(eq(beadTable.id, b.id)).returning();
  return row;
}

// Load the route modules once, outside any test's 5 s budget. The first import pulls the UI
// component tree (lucide-react, radix-ui, @base-ui/react barrels): ~2.5 s alone, up to ~5 s in a
// full parallel run, which timed out whichever test imported a route first. allSettled keeps
// the rule above: a missing route still fails only its own tests.
beforeAll(async () => {
  await Promise.allSettled((["catalog", "catalog-new", "catalog-bead", "catalog-link-candidates", "item"] as const).map(routeModule));
}, 30_000);

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("rt-alice");
  bob = await makeUser("rt-bob");
  importMock.mockReset();
});
afterEach(() => vi.restoreAllMocks());

// ---------------------------------------------------------------------------------------------
describe("/catalog/new action", () => {
  const newAction = async (u: U, fields: Record<string, string>) => {
    const { action } = await routeModule("catalog-new");
    return call(() => action({ request: post("/catalog/new", fields), params: {}, context: sessionFor(u.id) }));
  };

  it("import: ImportError http_status 404 -> 422 { intent, ok: false, url, error: { code, status } }", async () => {
    importMock.mockRejectedValue(new CodedImportError("http_status", "The page answered with HTTP 404", 404));
    const res = await newAction(alice, { intent: "import", url: URL_ });
    expect(res.status).toBe(422);
    expect(res.data).toMatchObject({ intent: "import", ok: false, url: URL_, error: { code: "http_status", status: 404 } });
  });

  it("import: ImportError blocked_host -> error.code blocked_host, and no English message or host details leak", async () => {
    importMock.mockRejectedValue(new CodedImportError("blocked_host", "Private addresses are not allowed"));
    const res = await newAction(alice, { intent: "import", url: "http://127.0.0.1/" });
    expect(res.status).toBe(422);
    expect(res.data).toMatchObject({ intent: "import", ok: false, url: "http://127.0.0.1/", error: { code: "blocked_host" } });
    expect(Object.keys((res.data as { error: object }).error).sort()).toEqual(expect.arrayContaining(["code"]));
    expect(JSON.stringify(res.data)).not.toContain("Private addresses");
  });

  it("saveImport with a failing re-fetch -> the same 422 shape, nothing saved", async () => {
    importMock.mockRejectedValue(new CodedImportError("timeout", "The page took too long to respond"));
    const res = await newAction(alice, { intent: "saveImport", url: URL_, name: "Edited" });
    expect(res.status).toBe(422);
    expect(res.data).toMatchObject({ intent: "saveImport", ok: false, url: URL_, error: { code: "timeout" } });
    expect((await alice.inv.beads.search({ limit: 200, offset: 0, showArchived: true })).total).toBe(0);
  });

  it("import: a non-ImportError is not swallowed as an import failure", async () => {
    importMock.mockRejectedValue(new Error("bug"));
    await expect(newAction(alice, { intent: "import", url: URL_ })).rejects.toThrow("bug");
  });

  it("import success: preview with the draft, existing bead (own only) and matching item; nothing written", async () => {
    importMock.mockResolvedValue(parseProductPage(royalStone, URL_));
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    await bob.inv.beads.create(bead({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const res = await newAction(alice, { intent: "import", url: URL_ });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      intent: "import",
      ok: true,
      preview: { url: URL_, existingBead: null, matchingItem: { id: it1.id } },
    });
    expect((res.data as { preview: { draft: Record<string, unknown> } }).preview.draft).toMatchObject({
      manufacturerCode: "TR-08-8",
      sizeLabel: "8/0",
    });
    expect(importMock).toHaveBeenCalledWith(URL_);
    expect((await alice.inv.beads.search({ limit: 200, offset: 0 })).total).toBe(0);
  });

  it("saveImport: re-fetches the page, applies edits, copies the shop image (never a form URL), redirects to ?sample=1", async () => {
    const product = parseProductPage(royalStone, URL_);
    importMock.mockResolvedValue(product);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        (async () => new Response(PNG.slice(), { status: 200, headers: { "content-type": "image/png" } })) as typeof fetch,
      );
    const res = await newAction(alice, {
      intent: "saveImport",
      url: URL_,
      ...Object.fromEntries(
        Object.entries({ ...product, name: "My cobalt" })
          .filter(([, v]) => typeof v === "string" || typeof v === "number")
          .map(([k, v]) => [k, String(v)]),
      ),
      imageUrl: "https://evil.example/x.png",
      importImageUrl: "https://evil.example/y.png",
      imageKey: `users/${bob.id}/stolen.png`,
    });
    expect(importMock).toHaveBeenCalledWith(URL_);
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    const id = /^\/catalog\/([^/?]+)\?sample=1$/.exec(res.location ?? "")?.[1];
    expect(id, `redirect to /catalog/:id?sample=1, got ${res.location}`).toBeTruthy();
    const saved = await alice.inv.beads.get(id!);
    expect(saved).toMatchObject({ name: "My cobalt", manufacturerCode: "TR-08-8", userId: alice.id });
    expect(saved?.imageKey).toMatch(new RegExp(`^users/${alice.id}/`));
    const fetched = fetchSpy.mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : input.toString()).toString());
    expect(fetched).toEqual([product.imageUrl]);
  });

  it("create: redirects to /catalog/:id; a duplicate answers 409 with the existing bead", async () => {
    const res = await newAction(alice, {
      intent: "create",
      name: "Manual bead",
      brand: "TOHO",
      manufacturerCode: "TR-08-8",
      unit: "g",
      diameterMm: "2,5",
    });
    const id = /^\/catalog\/([^/?]+)$/.exec(res.location ?? "")?.[1];
    expect(id, `redirect to /catalog/:id, got ${res.location}`).toBeTruthy();
    expect(await alice.inv.beads.get(id!)).toMatchObject({ name: "Manual bead", diameterMm: 2.5 });

    await alice.inv.beads.setArchived(id!, true);
    const dup = await newAction(alice, { intent: "create", name: "Again", brand: "toho", manufacturerCode: "tr-08-8", unit: "g" });
    expect(dup.status).toBe(409);
    expect(dup.data).toMatchObject({ intent: "create", duplicate: { id, archived: true } });

    // Bob may create the same bead.
    const bobRes = await newAction(bob, { intent: "create", name: "Bob's", brand: "TOHO", manufacturerCode: "TR-08-8", unit: "g" });
    expect(bobRes.location).toMatch(/^\/catalog\/[^/?]+$/);
  });

  it("create: invalid input -> 400 with field errors", async () => {
    const res = await newAction(alice, { intent: "create", name: "", unit: "g" });
    expect(res.status).toBe(400);
    expect((res.data as { errors?: Record<string, unknown> }).errors).toHaveProperty("name");
  });

  it("an unknown intent -> 400", async () => {
    expect((await newAction(alice, { intent: "nope" })).status).toBe(400);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/catalog/:id action: every intent in the §3.8 table", () => {
  const beadAction = async (u: U, id: string, fields: Record<string, string | File>) => {
    const { action } = await routeModule("catalog-bead");
    return call(() => action({ request: post(`/catalog/${id}`, fields), params: { id }, context: sessionFor(u.id) }));
  };

  it("update: saves the edited fields", async () => {
    const b = await alice.inv.beads.create(bead());
    const res = await beadAction(alice, b.id, { intent: "update", name: "Renamed", unit: "g", series: "Round" });
    expect(res.status).toBe(200);
    expect(await alice.inv.beads.get(b.id)).toMatchObject({ name: "Renamed", series: "Round" });
  });

  it("update: an invalid field -> 400 with errors, bead unchanged", async () => {
    const b = await alice.inv.beads.create(bead());
    const res = await beadAction(alice, b.id, { intent: "update", name: "", unit: "g" });
    expect(res.status).toBe(400);
    expect((await alice.inv.beads.get(b.id))?.name).toBe(b.name);
  });

  it("color: stores colorHex lowercase and colorSource", async () => {
    const b = await alice.inv.beads.create(bead());
    expect((await beadAction(alice, b.id, { intent: "color", colorHex: "#1A2B3C", colorSource: "manual" })).status).toBe(200);
    expect(await alice.inv.beads.get(b.id)).toMatchObject({ colorHex: "#1a2b3c", colorSource: "manual" });
    expect((await beadAction(alice, b.id, { intent: "color", colorHex: "not-a-colour", colorSource: "photo" })).status).toBe(400);
    expect((await alice.inv.beads.get(b.id))?.colorHex).toBe("#1a2b3c");
  });

  it("geometry: '2,5' stores 2.5, '1.1' stores 1.1, an empty field stores null (use default)", async () => {
    const b = await alice.inv.beads.create(bead({ brand: "TOHO", series: "Round", sizeLabel: "8/0", lengthMm: 2.8, beadsPerGram: 40 }));
    const res = await beadAction(alice, b.id, { intent: "geometry", diameterMm: "2,5", lengthMm: "", holeMm: "1.1", beadsPerGram: "" });
    expect(res.status).toBe(200);
    const after = await alice.inv.beads.get(b.id);
    expect(after).toMatchObject({ diameterMm: 2.5, lengthMm: null, holeMm: 1.1, beadsPerGram: null });
    expect(after?.geometry.source).toEqual({ diameterMm: "custom", lengthMm: "default", holeMm: "custom", beadsPerGram: "default" });
  });

  it("geometry: an out-of-range value -> 400", async () => {
    const b = await alice.inv.beads.create(bead());
    expect(
      (await beadAction(alice, b.id, { intent: "geometry", diameterMm: "0", lengthMm: "", holeMm: "", beadsPerGram: "" })).status,
    ).toBe(400);
  });

  it("decision U2: swatch sets Swatch made with made=true and clears it with made=false, on the user's own bead only", async () => {
    const b = await alice.inv.beads.create(bead());
    const mark = async () => (await alice.inv.beads.get(b.id))?.swatchMadeAt;
    expect((await beadAction(alice, b.id, { intent: "swatch", made: "true" })).status).toBe(200);
    expect(await mark()).toBeInstanceOf(Date);
    // Anything else is refused: reading it as "false" would lose the date.
    for (const made of ["", "1", "on", "TRUE"]) expect((await beadAction(alice, b.id, { intent: "swatch", made })).status).toBe(400);
    expect((await beadAction(alice, b.id, { intent: "swatch" })).status).toBe(400);
    expect((await beadAction(bob, b.id, { intent: "swatch", made: "false" })).status).toBe(404);
    expect(await mark()).toBeInstanceOf(Date);
    expect((await beadAction(alice, b.id, { intent: "swatch", made: "false" })).status).toBe(200);
    expect(await mark()).toBeNull();
  });

  it("decision U2: no other intent writes Swatch made", async () => {
    const b = await alice.inv.beads.create(bead());
    await beadAction(alice, b.id, { intent: "update", name: "Renamed", unit: "g", swatchMadeAt: "1700000000000" });
    expect((await alice.inv.beads.get(b.id))?.swatchMadeAt).toBeNull();
  });

  it("image and removeImage: store a photo under the user's prefix, then remove it from the bead and R2", async () => {
    const b = await alice.inv.beads.create(bead());
    const up = await beadAction(alice, b.id, { intent: "image", image: new File([PNG], "bead.png", { type: "image/png" }) });
    expect(up.status).toBe(200);
    const key = (await alice.inv.beads.get(b.id))?.imageKey;
    expect(key).toMatch(new RegExp(`^users/${alice.id}/[^/]+\\.png$`));
    expect(await env.IMAGES.head(key!)).not.toBeNull();

    expect((await beadAction(alice, b.id, { intent: "removeImage" })).status).toBe(200);
    expect((await alice.inv.beads.get(b.id))?.imageKey).toBeNull();
    expect(await env.IMAGES.head(key!)).toBeNull();
  });

  it("image: bytes that are not an image -> 400", async () => {
    const b = await alice.inv.beads.create(bead());
    const res = await beadAction(alice, b.id, { intent: "image", image: new File(["<html></html>"], "x.png", { type: "image/png" }) });
    expect(res.status).toBe(400);
    expect((await alice.inv.beads.get(b.id))?.imageKey).toBeNull();
  });

  it("addToStock (from the stock panel): creates the linked item", async () => {
    const b = await alice.inv.beads.create(bead({ packageSize: 10 }));
    const res = await beadAction(alice, b.id, { intent: "addToStock" });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ created: true, itemId: expect.any(String) });
    expect((await alice.inv.beads.get(b.id))?.stock).toMatchObject({ quantity: 10 });
  });

  it("linkItem and unlinkItem", async () => {
    const b = await alice.inv.beads.create(bead());
    const it1 = await alice.inv.items.create(item({ name: "My stock item" }));
    expect((await beadAction(alice, b.id, { intent: "linkItem", itemId: it1.id })).status).toBe(200);
    expect((await alice.inv.beads.get(b.id))?.stock).toMatchObject({ itemId: it1.id, itemName: "My stock item" });
    expect((await beadAction(alice, b.id, { intent: "unlinkItem" })).status).toBe(200);
    expect((await alice.inv.beads.get(b.id))?.stock).toBeNull();
    expect((await alice.inv.items.get(it1.id))?.beadId).toBeNull();
  });

  it("linkItem with Bob's item -> 404 or 400, and Bob's item stays unlinked", async () => {
    const b = await alice.inv.beads.create(bead());
    const bobItem = await bob.inv.items.create(item());
    const res = await beadAction(alice, b.id, { intent: "linkItem", itemId: bobItem.id });
    expect([400, 404]).toContain(res.status);
    expect((await bob.inv.items.get(bobItem.id))?.beadId).toBeNull();
  });

  it("archive and unarchive", async () => {
    const b = await alice.inv.beads.create(bead());
    expect((await beadAction(alice, b.id, { intent: "archive" })).status).toBe(200);
    expect((await alice.inv.beads.get(b.id))?.archivedAt).toBeInstanceOf(Date);
    expect((await beadAction(alice, b.id, { intent: "unarchive" })).status).toBe(200);
    expect((await alice.inv.beads.get(b.id))?.archivedAt).toBeNull();
  });

  it("delete: removes the bead and redirects to /catalog", async () => {
    const b = await alice.inv.beads.create(bead());
    const res = await beadAction(alice, b.id, { intent: "delete" });
    expect(res.location).toBe("/catalog");
    expect(await alice.inv.beads.get(b.id)).toBeNull();
  });

  it("an unknown intent -> 400", async () => {
    const b = await alice.inv.beads.create(bead());
    expect((await beadAction(alice, b.id, { intent: "nope" })).status).toBe(400);
  });

  it.each([
    ["update", { name: "hacked", unit: "g" }],
    ["color", { colorHex: "#000000", colorSource: "manual" }],
    ["geometry", { diameterMm: "9", lengthMm: "", holeMm: "", beadsPerGram: "" }],
    ["removeImage", {}],
    ["addToStock", {}],
    ["unlinkItem", {}],
    ["archive", {}],
    ["delete", {}],
  ] as const)("another user's bead id -> 404 for %s, and Alice's bead is unchanged", async (intent, fields) => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(bead()), key);
    const res = await beadAction(bob, b.id, { intent, ...fields });
    expect(res.status).toBe(404);
    const after = await alice.inv.beads.get(b.id);
    expect(after).toMatchObject({ name: b.name, colorHex: null, diameterMm: null, imageKey: key, archivedAt: null, stock: null });
    expect(await env.IMAGES.head(key)).not.toBeNull();
    expect((await bob.inv.items.search({ limit: 200, offset: 0 })).total).toBe(0);
  });

  it("another user's bead id -> 404 for linkItem with Bob's own item", async () => {
    const b = await alice.inv.beads.create(bead());
    const bobItem = await bob.inv.items.create(item());
    const res = await beadAction(bob, b.id, { intent: "linkItem", itemId: bobItem.id });
    expect(res.status).toBe(404);
    expect((await bob.inv.items.get(bobItem.id))?.beadId).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
describe("/catalog/:id loader", () => {
  const load = async (u: U, id: string) => {
    const { loader } = await routeModule("catalog-bead");
    return call(() => loader({ request: new Request(`http://localhost/catalog/${id}`), params: { id }, context: sessionFor(u.id) }));
  };

  it("returns the bead with stock, heavyFinish and the user's own link candidates", async () => {
    const b = await alice.inv.beads.create(bead({ finish: "galvanized" }));
    const free = await alice.inv.items.create(item({ name: "Alice free" }));
    await bob.inv.items.create(item({ name: "Bob free" }));
    const res = await load(alice, b.id);
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ bead: { id: b.id, stock: null }, heavyFinish: true });
    expect((res.data as { linkCandidates: { id: string }[] }).linkCandidates.map((c) => c.id)).toEqual([free.id]);
  });

  it("another user's bead and an unknown id -> 404", async () => {
    const b = await alice.inv.beads.create(bead());
    expect((await load(bob, b.id)).status).toBe(404);
    expect((await load(alice, "no-such-bead")).status).toBe(404);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/catalog loader and action", () => {
  const load = async (u: U, query = "") => {
    const { loader } = await routeModule("catalog");
    return call(() => loader({ request: new Request(`http://localhost/catalog${query}`), params: {}, context: sessionFor(u.id) }));
  };

  it("returns beads, total, facets, archivedCount and limit; only the user's own", async () => {
    await alice.inv.beads.create(bead({ brand: "TOHO", sizeLabel: "8/0" }));
    await bob.inv.beads.create(bead({ name: "Bob's", brand: "Preciosa", sizeLabel: "6/0" }));
    const res = await load(alice);
    expect(res.data).toMatchObject({ total: 1, archivedCount: 0, facets: { brands: ["TOHO"], sizes: ["8/0"] }, limit: 60 });
    expect((res.data as { beads: { name: string }[] }).beads.map((x) => x.name)).toEqual(["Toho Round 8/0 Transparent Cobalt"]);
  });

  it("a user whose only bead is archived gets total 0 and archivedCount 1; ?showArchived=1 lists it", async () => {
    const b = await alice.inv.beads.create(bead());
    await alice.inv.beads.setArchived(b.id, true);
    expect((await load(alice)).data).toMatchObject({ total: 0, archivedCount: 1 });
    const shown = await load(alice, "?showArchived=1");
    expect(shown.data).toMatchObject({ total: 1 });
    expect((await load(bob)).data).toMatchObject({ total: 0, archivedCount: 0 });
  });

  it("filters come from the URL (q, brand)", async () => {
    await alice.inv.beads.create(bead({ name: "Cobalt", brand: "TOHO", manufacturerCode: "A" }));
    await alice.inv.beads.create(bead({ name: "Black", brand: "Miyuki", manufacturerCode: "B" }));
    expect((await load(alice, "?q=cobalt")).data).toMatchObject({ total: 1 });
    expect((await load(alice, "?brand=Miyuki")).data).toMatchObject({ total: 1 });
  });

  it("action addToStock returns { itemId, created }; a second call returns created false", async () => {
    const { action } = await routeModule("catalog");
    const b = await alice.inv.beads.create(bead({ packageSize: 10 }));
    const run = (u: U) =>
      call(() => action({ request: post("/catalog", { intent: "addToStock", id: b.id }), params: {}, context: sessionFor(u.id) }));
    const first = await run(alice);
    expect(first.data).toMatchObject({ created: true, itemId: expect.any(String) });
    const second = await run(alice);
    expect(second.data).toMatchObject({ created: false, itemId: (first.data as { itemId: string }).itemId });

    // Bob cannot add Alice's bead to his stock.
    const other = await alice.inv.beads.create(bead({ name: "Unstocked" }));
    const bobRes = await call(() =>
      action({ request: post("/catalog", { intent: "addToStock", id: other.id }), params: {}, context: sessionFor(bob.id) }),
    );
    expect(bobRes.status).toBeGreaterThanOrEqual(400);
    expect((await bob.inv.items.search({ limit: 200, offset: 0 })).total).toBe(0);
    expect((await alice.inv.beads.get(other.id))?.stock).toBeNull();
  });

  it("action: an unknown intent -> 400", async () => {
    const { action } = await routeModule("catalog");
    const res = await call(() => action({ request: post("/catalog", { intent: "nope" }), params: {}, context: sessionFor(alice.id) }));
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------------------------
describe("/catalog/link-candidates?q=", () => {
  it("returns only the signed-in user's unlinked, active items", async () => {
    const { loader } = await routeModule("catalog-link-candidates");
    const free = await alice.inv.items.create(item({ name: "Cobalt free" }));
    await alice.inv.items.create(item({ name: "Other thing" }));
    const linked = await alice.inv.items.create(item({ name: "Cobalt linked" }));
    await alice.inv.beads.linkItem((await alice.inv.beads.create(bead())).id, linked.id);
    await bob.inv.items.create(item({ name: "Cobalt Bob" }));

    const res = await call(() =>
      loader({ request: new Request("http://localhost/catalog/link-candidates?q=cobalt"), params: {}, context: sessionFor(alice.id) }),
    );
    expect(res.status).toBe(200);
    const list = (Array.isArray(res.data) ? res.data : (res.data as { candidates: unknown[] }).candidates) as { id: string }[];
    expect(list.map((c) => c.id)).toEqual([free.id]);
  });

  it("a signed-out request is redirected to /login", async () => {
    const { loader } = await routeModule("catalog-link-candidates");
    const context = new RouterContextProvider();
    context.set(sessionContext, null);
    const res = await call(() => loader({ request: new Request("http://localhost/catalog/link-candidates"), params: {}, context }));
    expect(res.location).toBe("/login");
  });
});

// ---------------------------------------------------------------------------------------------
describe("item page shows the catalog bead (acceptance 33)", () => {
  it("the item loader returns bead { id, name, colorHex, imageKey, manufacturerCode } when linked, null otherwise", async () => {
    const { loader } = await routeModule("item");
    const b = await alice.inv.beads.create(bead({ brand: "TOHO", manufacturerCode: "TR-08-8", colorHex: "#0047ab" }));
    const linked = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const plain = await alice.inv.items.create(item({ name: "Plain", manufacturerCode: "P-1" }));
    const load = (id: string) =>
      call(() => loader({ request: new Request(`http://localhost/items/${id}`), params: { id }, context: sessionFor(alice.id) }));
    expect((await load(linked.id)).data).toMatchObject({
      bead: { id: b.id, name: b.name, colorHex: "#0047ab", imageKey: null, manufacturerCode: "TR-08-8" },
    });
    expect((await load(plain.id)).data).toMatchObject({ bead: null });
  });
});

// ---------------------------------------------------------------------------------------------
describe("prototype handover and fetch rules (acceptance 16, 30, 33)", () => {
  const appSources = import.meta.glob("../app/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

  it("components/catalog/mock-data.ts is gone and nothing imports it", () => {
    expect(Object.keys(appSources).filter((p) => p.endsWith("/components/catalog/mock-data.ts"))).toEqual([]);
    const importers = Object.entries(appSources)
      .filter(([, src]) => /from\s+["'][^"']*catalog\/mock-data["']/.test(src))
      .map(([p]) => p);
    expect(importers).toEqual([]);
  });

  it("no new catalog file calls fetch directly", () => {
    const newFiles = Object.keys(appSources).filter(
      (p) =>
        /\/lib\/beading\/(?!sample-image\.client)[^/]+\.ts$/.test(p) ||
        p.endsWith("/server/inventory/beads.ts") ||
        p.endsWith("/server/mcp/catalog-tools.ts") ||
        /\/routes\/catalog[^/]*\.tsx?$/.test(p) ||
        /\/components\/catalog\/[^/]+\.tsx?$/.test(p),
    );
    expect(newFiles.length).toBeGreaterThan(5); // the glob really found the files
    const offenders = newFiles.filter((p) => /(^|[^.\w])fetch\s*\(/.test(appSources[p]));
    expect(offenders).toEqual([]);
  });

  it("no route module imports sample-image.client statically (it must stay out of the server bundle)", () => {
    const routes = Object.entries(appSources).filter(([p]) => p.includes("/routes/"));
    const offenders = routes.filter(([, src]) => /^\s*import\s[^;]*["'][^"']*sample-image\.client["']/m.test(src)).map(([p]) => p);
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("copy: import error messages and decided terms (§3.11, §3.13)", () => {
  const CODES = ["invalid_url", "blocked_host", "redirect", "http_status", "not_html", "too_large", "timeout", "unreachable", "no_product"];
  type Tree = Record<string, unknown>;
  const at = (tree: unknown, path: string) => path.split(".").reduce<unknown>((t, k) => (t as Tree | undefined)?.[k], tree);

  it.each(["en", "pl"] as const)("%s has one catalog.new.importErrors message per code, and http_status names the status", (lang) => {
    const tr = resources[lang].translation;
    for (const code of CODES) {
      const msg = at(tr, `catalog.new.importErrors.${code}`);
      expect(typeof msg, `${lang} catalog.new.importErrors.${code}`).toBe("string");
      expect((msg as string).length).toBeGreaterThan(0);
    }
    expect(at(tr, "catalog.new.importErrors.http_status")).toContain("{{status}}");
    expect(typeof at(tr, "catalog.new.importFailed")).toBe("string");
  });

  it("decided terms: Series/Seria, Stock/Zapasy, Studio/Pracownia", () => {
    expect(at(resources.en.translation, "item.fields.series")).toBe("Series");
    expect(at(resources.pl.translation, "item.fields.series")).toBe("Seria");
    expect(at(resources.pl.translation, "nav.groupStock")).toBe("Zapasy");
    expect(at(resources.pl.translation, "nav.groupStudio")).toBe("Pracownia");
    expect(at(resources.en.translation, "nav.groupStock")).toBe("Stock");
    expect(at(resources.en.translation, "nav.groupStudio")).toBe("Studio");
  });

  it("formatDecimalInput shows 2,5 in Polish and 2.5 in English", async () => {
    const mod = (await import("~/components/catalog/format")) as Record<string, unknown>;
    const fmt = mod.formatDecimalInput as (value: number | null, lang: string) => string;
    expect(typeof fmt).toBe("function");
    expect(fmt(2.5, "pl")).toBe("2,5");
    expect(fmt(2.5, "en")).toBe("2.5");
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 1 fix round (decided changes 1, 3, 5, 6).
// ---------------------------------------------------------------------------------------------
describe("fix round: routes", () => {
  const beadAction = async (u: U, id: string, fields: Record<string, string | File>) => {
    const { action } = await routeModule("catalog-bead");
    return call(() => action({ request: post(`/catalog/${id}`, fields), params: { id }, context: sessionFor(u.id) }));
  };
  const itemAction = async (u: U, id: string, fields: Record<string, string>) => {
    const { action } = await routeModule("item");
    return call(() => action({ request: post(`/items/${id}`, fields), params: { id }, context: sessionFor(u.id) }));
  };

  it("fix 1: POST /items/<id> intent=update with the beadId of an already-linked bead -> no 500, links unchanged", async () => {
    const b = await alice.inv.beads.create(bead());
    const linked = await alice.inv.items.create(item({ name: "Linked" }));
    await alice.inv.beads.linkItem(b.id, linked.id);
    const other = await alice.inv.items.create(item({ name: "Other" }));
    const res = await itemAction(alice, other.id, { intent: "update", name: "Other 2", unit: "g", beadId: b.id });
    expect(res.status).toBe(200);
    expect(await alice.inv.items.get(other.id)).toMatchObject({ name: "Other 2", beadId: null });
    expect((await alice.inv.items.get(linked.id))?.beadId).toBe(b.id);
  });

  it("fix 1: POST /items/<id> intent=update with an empty beadId leaves a linked item linked", async () => {
    const b = await alice.inv.beads.create(bead());
    const it1 = await alice.inv.items.create(item());
    await alice.inv.beads.linkItem(b.id, it1.id);
    const res = await itemAction(alice, it1.id, { intent: "update", name: "Renamed", unit: "g", beadId: "" });
    expect(res.status).toBe(200);
    expect(await alice.inv.items.get(it1.id)).toMatchObject({ name: "Renamed", beadId: b.id });
  });

  it("fix 3: /catalog/:id update with imageKey (an item photo) leaves the bead's photo; the image intent still sets it", async () => {
    const itemKey = await storeImage(alice.id, PNG.slice());
    await alice.inv.items.create(item({ name: "Has a photo", imageKey: itemKey }));
    const b = await alice.inv.beads.create(bead());
    expect((await beadAction(alice, b.id, { intent: "update", name: "Renamed", unit: "g", imageKey: itemKey })).status).toBe(200);
    expect(await alice.inv.beads.get(b.id)).toMatchObject({ name: "Renamed", imageKey: null });

    const res = await beadAction(alice, b.id, { intent: "image", image: new File([PNG.slice()], "bead.png", { type: "image/png" }) });
    expect(res.status).toBe(200);
    const key = (await alice.inv.beads.get(b.id))?.imageKey;
    expect(key).toMatch(new RegExp(`^users/${alice.id}/`));
    expect(key).not.toBe(itemKey);
    expect(await env.IMAGES.head(itemKey)).not.toBeNull(); // the item's photo was not touched
  });

  it("fix 3: /catalog/new create with an imageKey field makes a bead without a photo", async () => {
    const itemKey = await storeImage(alice.id, PNG.slice());
    const { action } = await routeModule("catalog-new");
    const res = await call(() =>
      action({
        request: post("/catalog/new", { intent: "create", name: "From the form", unit: "g", imageKey: itemKey }),
        params: {},
        context: sessionFor(alice.id),
      }),
    );
    expect(res.location).toMatch(/^\/catalog\/[^/?]+/);
    const id = res.location!.split("/")[2].split("?")[0];
    expect((await alice.inv.beads.get(id))?.imageKey).toBeNull();
  });

  it("fix 6: a duplicate manufacturerCode on update -> errors.manufacturerCode = ['duplicate'], no English message", async () => {
    await alice.inv.beads.create(bead({ name: "First", brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const second = await alice.inv.beads.create(bead({ name: "Second", brand: "TOHO", manufacturerCode: "TR-08-9" }));
    const res = await beadAction(alice, second.id, {
      intent: "update",
      name: "Second",
      unit: "g",
      brand: "TOHO",
      manufacturerCode: "tr-08-8",
    });
    expect([400, 409]).toContain(res.status);
    expect((res.data as { errors?: Record<string, unknown> }).errors?.manufacturerCode).toEqual(["duplicate"]);
    expect((await alice.inv.beads.get(second.id))?.manufacturerCode).toBe("TR-08-9");
  });

  it("fix 6: linking an item that is linked to another bead -> error already_linked, link unchanged", async () => {
    const a = await alice.inv.beads.create(bead({ name: "A" }));
    const b = await alice.inv.beads.create(bead({ name: "B" }));
    const it1 = await alice.inv.items.create(item());
    await alice.inv.beads.linkItem(a.id, it1.id);
    const res = await beadAction(alice, b.id, { intent: "linkItem", itemId: it1.id });
    expect([400, 409]).toContain(res.status);
    expect((res.data as { error?: unknown }).error).toBe("already_linked");
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(a.id);
  });

  it.each(["en", "pl"] as const)("fix 6: %s has catalog.errors.{not_found,duplicate,invalid,insufficient_stock,already_linked}", (lang) => {
    const errors = (resources[lang].translation as Record<string, unknown> & { catalog?: { errors?: Record<string, unknown> } }).catalog
      ?.errors;
    for (const code of ["not_found", "duplicate", "invalid", "insufficient_stock", "already_linked"]) {
      const msg = errors?.[code];
      expect(typeof msg, `${lang} catalog.errors.${code}`).toBe("string");
      expect((msg as string).trim().length).toBeGreaterThan(0);
    }
  });
});

describe("fix 5: every db.update( / db.delete( in beads.ts is scoped by userId", () => {
  const sources = import.meta.glob("../app/server/inventory/beads.ts", { query: "?raw", import: "default", eager: true }) as Record<
    string,
    string
  >;

  /** For each `db.update(` / `db.delete(` call, the argument text of the `.where(...)` that follows it (null if none). */
  function writeWheres(src: string): { at: number; call: string; where: string | null }[] {
    const out: { at: number; call: string; where: string | null }[] = [];
    const re = /\bdb\s*\.\s*(update|delete)\s*\(/g;
    for (let m = re.exec(src); m; m = re.exec(src)) {
      const next = src.slice(m.index + m[0].length).search(/\bdb\s*\.\s*(update|delete|insert|select|batch)\b|;/);
      const stmt = src.slice(m.index, next === -1 ? undefined : m.index + m[0].length + next);
      const w = stmt.search(/\.\s*where\s*\(/);
      let where: string | null = null;
      if (w !== -1) {
        const start = stmt.indexOf("(", w) + 1;
        let depth = 1;
        let i = start;
        for (; i < stmt.length && depth > 0; i++) depth += stmt[i] === "(" ? 1 : stmt[i] === ")" ? -1 : 0;
        where = stmt.slice(start, i - 1);
      }
      out.push({ at: src.slice(0, m.index).split("\n").length, call: m[1], where });
    }
    return out;
  }
  const scoped = (where: string | null) => where !== null && /\buserId\b|\bown\b/.test(where);

  it("the checker flags a write without a userId/own where (so it can go red)", () => {
    const bad = `await db\n  .update(item)\n  .set({ beadId: id })\n  .where(and(eq(item.id, match.id), isNull(item.beadId)))\n  .returning();\nawait db.delete(bead).where(eq(bead.id, id));`;
    expect(writeWheres(bad).map((w) => scoped(w.where))).toEqual([false, false]);
    const good = `db.update(item).set({}).where(and(eq(item.userId, userId), eq(item.id, x)));\nawait db.delete(bead).where(and(own, eq(bead.id, id)));`;
    expect(writeWheres(good).map((w) => scoped(w.where))).toEqual([true, true]);
  });

  it("beads.ts: every write has userId or own in its where", () => {
    const [src] = Object.values(sources);
    expect(src, "glob found beads.ts").toBeTypeOf("string");
    const writes = writeWheres(src);
    expect(writes.length).toBeGreaterThanOrEqual(5); // setArchived, update, remove, addToStock, linkItem (x2)
    const offenders = writes.filter((w) => !scoped(w.where)).map((w) => `line ${w.at}: db.${w.call}(...) where ${w.where ?? "<none>"}`);
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
/**
 * Phase 2 (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.10 "Routes", §6 "test/catalog-routes.test.ts
 * (add)", step 2a.11; acceptance A7, A10, A12): a bead that one of the user's designs uses cannot be deleted.
 */
describe("Phase 2: /catalog/:id delete while a design uses the bead", () => {
  const beadAction = async (u: U, id: string, fields: Record<string, string>) => {
    const { action } = await routeModule("catalog-bead");
    return call(() => action({ request: post(`/catalog/${id}`, fields), params: { id }, context: sessionFor(u.id) }));
  };
  const load = async (u: U, id: string) => {
    const { loader } = await routeModule("catalog-bead");
    return call(() => loader({ request: new Request(`http://localhost/catalog/${id}`), params: { id }, context: sessionFor(u.id) }));
  };
  /** A design of `u` named `name` whose palette holds the bead (saved through the service). */
  async function designUsing(u: U, beadId: string, name: string) {
    const d = await u.inv.designs.create(designCreateSchema.parse({ name, stitch: "loom", bead: "round-11", cols: 2, rows: 1 }));
    await u.inv.designs.save(d.id, {
      revision: d.revision,
      cols: 2,
      rows: 1,
      grid: "0.",
      mask: null,
      palette: [{ kind: "bead", beadId, symbol: "A" }],
    } as never);
    return d;
  }
  /** Writes a palette straight into D1, skipping the save checks (for another user's JSON). */
  const writePalette = (designId: string, palette: unknown[]) =>
    env.DB.prepare("UPDATE design SET palette = ? WHERE id = ?").bind(JSON.stringify(palette), designId).run();

  it("delete on a bead in use -> 409 { error: 'in_use' }; the bead and its photo stay; no redirect", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(bead()), key);
    await designUsing(alice, b.id, "Cuff");
    const res = await beadAction(alice, b.id, { intent: "delete" });
    expect(res.status).toBe(409);
    expect(res.data).toMatchObject({ error: "in_use" });
    expect(res.location).toBeNull();
    expect(await alice.inv.beads.get(b.id)).not.toBeNull();
    expect(await env.IMAGES.head(key)).not.toBeNull();
  });

  it("an archived bead in use is blocked too; archive from the in-use dialog works (A12)", async () => {
    const b = await alice.inv.beads.create(bead());
    await designUsing(alice, b.id, "Cuff");
    expect((await beadAction(alice, b.id, { intent: "archive" })).status).toBe(200);
    expect((await beadAction(alice, b.id, { intent: "delete" })).status).toBe(409);
    expect((await alice.inv.beads.get(b.id))?.archivedAt).toBeInstanceOf(Date);
  });

  it("after the design is deleted, delete works again and redirects to /catalog", async () => {
    const b = await alice.inv.beads.create(bead());
    const d = await designUsing(alice, b.id, "Cuff");
    expect((await beadAction(alice, b.id, { intent: "delete" })).status).toBe(409);
    await alice.inv.designs.remove(d.id);
    const res = await beadAction(alice, b.id, { intent: "delete" });
    expect(res.location).toBe("/catalog");
    expect(await alice.inv.beads.get(b.id)).toBeNull();
  });

  it("isolation: a design of Bob's whose JSON names Alice's bead does not block Alice's delete", async () => {
    const b = await alice.inv.beads.create(bead());
    const bobs = await bob.inv.designs.create(
      designCreateSchema.parse({ name: "Bob's", stitch: "loom", bead: "round-11", cols: 2, rows: 1 }),
    );
    await writePalette(bobs.id, [{ kind: "bead", beadId: b.id, symbol: "A", hex: "#000000", code: null, label: "x" }]);
    const res = await beadAction(alice, b.id, { intent: "delete" });
    expect(res.location).toBe("/catalog");
    expect(await alice.inv.beads.get(b.id)).toBeNull();
  });

  it("near miss: a design using bead X does not block deleting a bead whose id starts with X's id", async () => {
    const x = await alice.inv.beads.create(bead({ name: "X" }));
    const longer = `${x.id}-2`;
    await env.DB.prepare(
      "INSERT INTO bead (id, user_id, name, created_at, updated_at) SELECT ?, user_id, 'X prime', created_at, updated_at FROM bead WHERE id = ?",
    )
      .bind(longer, x.id)
      .run();
    expect(await alice.inv.beads.get(longer)).not.toBeNull(); // precondition: the prefixed bead exists
    await designUsing(alice, x.id, "Cuff");
    const res = await beadAction(alice, longer, { intent: "delete" });
    expect(res.location).toBe("/catalog");
    expect((await beadAction(alice, x.id, { intent: "delete" })).status).toBe(409);
  });

  it("Bob deleting Alice's in-use bead -> 404 (not 409: no usage leaks), and the bead stays", async () => {
    const b = await alice.inv.beads.create(bead());
    await designUsing(alice, b.id, "Cuff");
    const res = await beadAction(bob, b.id, { intent: "delete" });
    expect(res.status).toBe(404);
    expect(await alice.inv.beads.get(b.id)).not.toBeNull();
  });

  it("the loader returns usage { count, names }: the user's own designs only, newest first, at most 5 names", async () => {
    const b = await alice.inv.beads.create(bead());
    const names = ["D1", "D2", "D3", "D4", "D5", "D6"];
    for (const n of names) {
      await designUsing(alice, b.id, n);
      await new Promise((r) => setTimeout(r, 5));
    }
    const bobs = await bob.inv.designs.create(
      designCreateSchema.parse({ name: "Bob's", stitch: "loom", bead: "round-11", cols: 2, rows: 1 }),
    );
    await writePalette(bobs.id, [{ kind: "bead", beadId: b.id, symbol: "A", hex: "#000000", code: null, label: "x" }]);
    const res = await load(alice, b.id);
    expect(res.status).toBe(200);
    const usage = (res.data as { usage: { count: number; names: string[] } }).usage;
    expect(usage.count).toBe(6);
    expect(usage.names).toEqual(["D6", "D5", "D4", "D3", "D2"]);
  });

  it("the loader returns usage { count: 0, names: [] } for an unused bead", async () => {
    const b = await alice.inv.beads.create(bead());
    expect((await load(alice, b.id)).data).toMatchObject({ usage: { count: 0, names: [] } });
  });
});
