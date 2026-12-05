/**
 * MCP catalog tools through their handlers (plan docs/plans/bead-designer-phase-1-catalog.md §3.9, §6).
 * No MCP transport and no network: `fetchProduct` is faked, and the shop image is served by a
 * mocked global fetch (storeRemoteImage still goes through safeFetch).
 */
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beadInputSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead as beadTable, user } from "~/server/db/schema";
import { eq } from "drizzle-orm";
import { type ImportedProduct, ImportError } from "~/server/import";
import { parseProductPage } from "~/server/import/parse";
import { storeImage } from "~/server/images";
import { inventory } from "~/server/inventory";
import { catalogTools } from "~/server/mcp/catalog-tools";
import royalStone from "./fixtures/royal-stone-toho-round-8-0-cobalt.html?raw";

const db = createDb(env.DB);
const BASE = "https://studio.example";
const URL_ = "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html";
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  const inv = inventory(db, id);
  const fetchProduct = vi.fn(async (_url: string): Promise<ImportedProduct> => parseProductPage(royalStone, URL_));
  return { id, inv, fetchProduct, tools: catalogTools(inv, BASE, { fetchProduct }) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

const bead = (extra: Record<string, unknown> = {}) => beadInputSchema.parse({ name: "Toho Round 8/0 Transparent Cobalt", ...extra });

/** ImportError with the §3.13 constructor (code, message, status?). */
const CodedImportError = ImportError as unknown as new (code: string, message: string, status?: number) => ImportError;

type Serialized = Record<string, unknown> & { id: string; archived: boolean; imageUrl: string | null; appUrl: string };

/** Test setup: gives a bead a photo directly in D1 (imageKey is not writable through create/update input). */
async function withPhoto<T extends { id: string }>(b: T, key: string) {
  const [row] = await db.update(beadTable).set({ imageKey: key }).where(eq(beadTable.id, b.id)).returning();
  return row;
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("mcp-alice");
  bob = await makeUser("mcp-bob");
  // The shop image download (storeRemoteImage -> safeFetch -> fetch) gets a real PNG.
  vi.spyOn(globalThis, "fetch").mockImplementation(
    (async () => new Response(PNG.slice(), { status: 200, headers: { "content-type": "image/png" } })) as typeof fetch,
  );
});
afterEach(() => vi.restoreAllMocks());

describe("searchCatalog", () => {
  it("returns only the caller's beads, serialized without userId/archivedAt, with absolute URLs", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const a = await withPhoto(
      await alice.inv.beads.create(
        bead({ brand: "TOHO", manufacturerCode: "TR-08-8", sizeLabel: "8/0", series: "Round", colorHex: "#0047AB" }),
      ),
      key,
    );
    await bob.inv.beads.create(bead({ name: "Bob's bead" }));

    const out = await alice.tools.searchCatalog({});
    expect(out.total).toBe(1);
    const [s] = out.beads as unknown as Serialized[];
    expect(s.id).toBe(a.id);
    expect(s).not.toHaveProperty("userId");
    expect(s).not.toHaveProperty("archivedAt");
    expect(s.archived).toBe(false);
    expect(s.colorHex).toBe("#0047ab");
    expect(s.imageUrl).toBe(`${BASE}/images/${key}`);
    expect(s.appUrl).toBe(`${BASE}/catalog/${a.id}`);
    expect(s.geometry).toMatchObject({ approximate: true, source: { diameterMm: "default" } });
    expect((s.geometry as { diameterMm: number }).diameterMm).toBeCloseTo(3, 5);
    expect(s).toHaveProperty("stock", null);

    const bobOut = await bob.tools.searchCatalog({});
    expect(bobOut.total).toBe(1);
    expect((bobOut.beads as unknown as Serialized[]).map((b) => b.id)).not.toContain(a.id);
  });

  it("filters are parsed again with the app schema (query, brand)", async () => {
    await alice.inv.beads.create(bead({ name: "Cobalt", brand: "TOHO", manufacturerCode: "A" }));
    await alice.inv.beads.create(bead({ name: "Black", brand: "Miyuki", manufacturerCode: "B" }));
    expect((await alice.tools.searchCatalog({ query: "cobalt" })).total).toBe(1);
    expect((await alice.tools.searchCatalog({ brand: "miyuki" })).total).toBe(1);
  });

  it("leaves out an archived bead unless includeArchived is true, then marks it archived", async () => {
    const b = await alice.inv.beads.create(bead());
    await alice.inv.beads.setArchived(b.id, true);
    expect((await alice.tools.searchCatalog({})).total).toBe(0);
    const out = await alice.tools.searchCatalog({ includeArchived: true });
    expect(out.total).toBe(1);
    const [s] = out.beads as unknown as Serialized[];
    expect(s.archived).toBe(true);
    expect(s).not.toHaveProperty("archivedAt");
    // Bob's includeArchived never shows Alice's archived bead.
    expect((await bob.tools.searchCatalog({ includeArchived: true })).total).toBe(0);
  });
});

describe("importToCatalog", () => {
  it("save false: no rows written; existingBead set for Alice when she has it, null for Bob", async () => {
    const none = (await alice.tools.importToCatalog({ url: URL_, save: false })) as {
      product: ImportedProduct;
      existingBead: unknown;
      matchingItem: unknown;
    };
    expect(none.product.manufacturerCode).toBe("TR-08-8");
    expect(none.existingBead).toBeNull();
    expect((await alice.inv.beads.search({ limit: 200, offset: 0, showArchived: true })).total).toBe(0);
    expect(globalThis.fetch).not.toHaveBeenCalled(); // no image download on a preview

    const existing = await alice.inv.beads.create(bead({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const withBead = (await alice.tools.importToCatalog({ url: URL_, save: false })) as { existingBead: { id: string } | null };
    expect(withBead.existingBead?.id).toBe(existing.id);
    expect((await alice.inv.beads.search({ limit: 200, offset: 0 })).total).toBe(1);

    const forBob = (await bob.tools.importToCatalog({ url: URL_, save: false })) as { existingBead: unknown; matchingItem: unknown };
    expect(forBob.existingBead).toBeNull();
    expect(forBob.matchingItem).toBeNull();
    expect((await bob.inv.beads.search({ limit: 200, offset: 0 })).total).toBe(0);
    expect(alice.fetchProduct).toHaveBeenCalledWith(URL_);
  });

  it("save true as Bob creates Bob's own bead even when Alice has the same one", async () => {
    const aliceBead = await alice.inv.beads.create(bead({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const out = (await bob.tools.importToCatalog({ url: URL_, save: true })) as {
      created: boolean;
      bead: { id: string };
      linkedItemId: string | null;
      imageStored: boolean;
    };
    expect(out.created).toBe(true);
    expect(out.bead.id).not.toBe(aliceBead.id);
    expect(out.imageStored).toBe(true);
    expect(out.linkedItemId).toBeNull();
    expect(out.bead).not.toHaveProperty("userId");
    const bobBead = await bob.inv.beads.get(out.bead.id);
    expect(bobBead?.userId).toBe(bob.id);
    expect(bobBead?.colorHex).toBeNull(); // colour is never set by this tool
    expect(bobBead?.imageKey).toMatch(new RegExp(`^users/${bob.id}/`));
    expect(await alice.inv.beads.get(out.bead.id)).toBeNull();
    expect((await alice.inv.beads.search({ limit: 200, offset: 0 })).total).toBe(1);

    const again = (await bob.tools.importToCatalog({ url: URL_, save: true })) as { created: boolean; bead: { id: string } };
    expect(again.created).toBe(false);
    expect(again.bead.id).toBe(out.bead.id);
  });

  it("an import failure surfaces the ImportError with its English message (MCP text unchanged)", async () => {
    alice.fetchProduct.mockRejectedValueOnce(new CodedImportError("http_status", "The page answered with HTTP 404", 404));
    const err = await alice.tools.importToCatalog({ url: URL_, save: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect((err as Error).message).toBe("The page answered with HTTP 404");
    expect((await alice.inv.beads.search({ limit: 200, offset: 0 })).total).toBe(0);
  });
});
