/**
 * Bead catalog service (plan docs/plans/bead-designer-phase-1-catalog.md §3.1, §3.5, §6 "beads.test.ts").
 * D1 integration. Every test that reads or writes user data has a second user who must not see
 * or change the first user's rows. No network: `storeRemote` is faked through the injected `ImageStore`.
 */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  beadCreateSchema,
  beadUpdateSchema,
  designCreateSchema,
  itemCreateSchema,
  itemUpdateSchema,
  type BeadInput,
  type ItemInput,
} from "~/lib/schemas";
import { formInput } from "~/lib/form-input";
import { createDb } from "~/server/db/client";
import { bead as beadTable, item as itemTable, user } from "~/server/db/schema";
import { eq } from "drizzle-orm";
import { parseProductPage } from "~/server/import/parse";
import { copyImage, ImageError, images, storeImage, type ImageStore } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { beadService } from "~/server/inventory/beads";
import royalStone from "./fixtures/royal-stone-toho-round-8-0-cobalt.html?raw";

const db = createDb(env.DB);
const URL_ = "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html";

/** 1x1 transparent PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) =>
  c.charCodeAt(0),
);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

const bead = (extra: Record<string, unknown> = {}) => ({ name: "Toho Round 8/0 Transparent Cobalt", ...extra }) as BeadInput;
const cobalt = (extra: Record<string, unknown> = {}) =>
  bead({ brand: "TOHO", series: "Round", manufacturerCode: "TR-08-8", sizeLabel: "8/0", ...extra });
const item = (extra: Record<string, unknown> = {}) => ({ name: "Toho Round 8/0 Transparent Cobalt", unit: "g", ...extra }) as ItemInput;
const page = { limit: 60, offset: 0 } as const;

/**
 * Test setup: gives a bead a photo directly in D1. Since the fix round, `imageKey` can't be
 * written through create/update input (only the image intent and saveImported set it).
 */
async function withPhoto<T extends { id: string }>(b: T, key: string) {
  const [row] = await db.update(beadTable).set({ imageKey: key }).where(eq(beadTable.id, b.id)).returning();
  return row;
}

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}
async function expectCode(p: Promise<unknown>, ...codes: string[]) {
  const e = await errorOf(p);
  expect(e).toBeInstanceOf(InventoryError);
  expect(codes).toContain((e as InventoryError).code);
}

/** The user's real image store, except storeRemote: it stores a real PNG under the user's prefix and records the URL. */
function fakeDeps(userId: string, opts: { failRemote?: boolean } = {}) {
  const remoteCalls: string[] = [];
  const deps: ImageStore = {
    ...images(userId),
    storeRemote: async (url) => {
      remoteCalls.push(url);
      if (opts.failRemote) throw new ImageError("Image download failed");
      return storeImage(userId, PNG.slice());
    },
  };
  return { remoteCalls, deps };
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("migration 0001 (acceptance 1, 3)", () => {
  it("is additive: CREATE TABLE bead, ALTER TABLE item ADD bead_id, indexes; no rebuild", () => {
    const migration = env.TEST_MIGRATIONS.find((m) => m.queries.some((q) => /CREATE TABLE [`"]?bead[`"]?\s*\(/i.test(q)));
    expect(migration, "a migration creates the bead table").toBeTruthy();
    const sql = migration!.queries.join("\n");
    expect(sql).toMatch(/[`"]archived_at[`"] integer(,|\n)/i); // nullable, no default
    expect(sql).not.toMatch(/archived_at[`"]? integer[^,\n]*(NOT NULL|DEFAULT)/i);
    expect(sql).toMatch(/ALTER TABLE [`"]?item[`"]? ADD [`"]?bead_id/i);
    expect(sql).toMatch(/ON DELETE set null/i);
    expect(sql).toMatch(/bead_user_archived_idx/);
    expect(sql).toMatch(/bead_user_brand_code_uq/);
    expect(sql).toMatch(/item_user_bead_uq/);
    expect(sql).not.toMatch(/DROP TABLE/i);
    expect(sql).not.toMatch(/__new_/);
    expect(sql).not.toMatch(/INSERT/i);
    for (const q of migration!.queries) {
      // drizzle-kit leaves its "--> statement-breakpoint" comment lines in the split queries.
      const statement = q.replace(/^\s*--[^\n]*$/gm, "").trim();
      if (!statement) continue;
      expect(statement).toMatch(/^(CREATE TABLE [`"]?bead[`"]?|ALTER TABLE [`"]?item[`"]? ADD|CREATE (UNIQUE )?INDEX)/i);
    }
  });

  it("a new user has no beads, and existing items have beadId null", async () => {
    const it1 = await alice.inv.items.create(item());
    expect((await alice.inv.items.get(it1.id))?.beadId).toBeNull();
    expect((await alice.inv.beads.search(page)).total).toBe(0);
    const b = await alice.inv.beads.create(bead());
    expect(b.archivedAt).toBeNull();
  });
});

describe("create", () => {
  it("normalises sizeLabel (11o -> 11/0) and lowercases colorHex", async () => {
    const b = await alice.inv.beads.create(bead({ sizeLabel: "11o", colorHex: "#1A2B3C" }));
    expect(b.sizeLabel).toBe("11/0");
    expect(b.colorHex).toBe("#1a2b3c");
    expect(b.userId).toBe(alice.id);
  });

  it("acceptance 10: duplicate brand + code in any letter case -> duplicate; another user may create it", async () => {
    await alice.inv.beads.create(cobalt());
    await expectCode(alice.inv.beads.create(cobalt({ brand: "toho", manufacturerCode: "tr-08-8" })), "duplicate");
    await expect(bob.inv.beads.create(cobalt())).resolves.toMatchObject({ userId: bob.id });
  });
});

describe("findByCode", () => {
  it("matches case-insensitively, optionally by brand, and only the user's beads", async () => {
    const b = await alice.inv.beads.create(cobalt());
    expect((await alice.inv.beads.findByCode("tr-08-8"))?.id).toBe(b.id);
    expect((await alice.inv.beads.findByCode("TR-08-8", "toho"))?.id).toBe(b.id);
    expect(await alice.inv.beads.findByCode("TR-08-8", "Miyuki")).toBeNull();
    expect(await bob.inv.beads.findByCode("TR-08-8")).toBeNull();
  });
});

describe("search", () => {
  async function seed(u: U) {
    const a = await u.inv.beads.create(
      bead({
        name: "Alpha cobalt",
        brand: "TOHO",
        series: "Round",
        manufacturerCode: "TR-08-8",
        sizeLabel: "8/0",
        finish: "transparent",
        colorFamily: "blue",
        colorName: "Transparent Cobalt",
        shape: "round",
      }),
    );
    const b = await u.inv.beads.create(
      bead({
        name: "Beta black",
        brand: "Miyuki",
        manufacturerCode: "DB-0010",
        sizeLabel: "11/0",
        finish: "opaque",
        colorFamily: "black",
        colorName: "Black",
        shape: "cylinder",
      }),
    );
    const c = await u.inv.beads.create(
      bead({
        name: "Gamma gold",
        brand: "Miyuki",
        manufacturerCode: "DB-0031",
        sizeLabel: "11/0",
        finish: "metallic",
        colorFamily: "gold",
        colorName: "24kt Gold",
        shape: "cylinder",
      }),
    );
    return { a, b, c };
  }
  const names = (r: { beads: { name: string }[] }) => r.beads.map((x) => x.name);

  it("q matches name, code and colour name; '%' and '_' are literal", async () => {
    await seed(alice);
    expect(names(await alice.inv.beads.search({ ...page, q: "gamma" }))).toEqual(["Gamma gold"]);
    expect(names(await alice.inv.beads.search({ ...page, q: "db-0010" }))).toEqual(["Beta black"]);
    expect(names(await alice.inv.beads.search({ ...page, q: "24kt" }))).toEqual(["Gamma gold"]);
    expect((await alice.inv.beads.search({ ...page, q: "%" })).total).toBe(0);
    expect((await alice.inv.beads.search({ ...page, q: "DB_00" })).total).toBe(0);
  });

  it("each filter alone", async () => {
    await seed(alice);
    expect(names(await alice.inv.beads.search({ ...page, brand: "toho" }))).toEqual(["Alpha cobalt"]);
    expect(names(await alice.inv.beads.search({ ...page, sizeLabel: "11/0" }))).toEqual(["Beta black", "Gamma gold"]);
    expect(names(await alice.inv.beads.search({ ...page, finish: "metallic" }))).toEqual(["Gamma gold"]);
    expect(names(await alice.inv.beads.search({ ...page, colorFamily: "black" }))).toEqual(["Beta black"]);
    expect(names(await alice.inv.beads.search({ ...page, shape: "round" }))).toEqual(["Alpha cobalt"]);
  });

  it("inStock: linked item with quantity > 0 yes; quantity 0 no; archived item no", async () => {
    const { a, b, c } = await seed(alice);
    await alice.inv.beads.addToStock(a.id, { quantity: 5 });
    await alice.inv.beads.addToStock(b.id, { quantity: 0 });
    const { item: archived } = await alice.inv.beads.addToStock(c.id, { quantity: 5 });
    await alice.inv.items.setArchived(archived.id, true);
    expect(names(await alice.inv.beads.search({ ...page, inStock: true }))).toEqual(["Alpha cobalt"]);
  });

  it("is sorted by name, then id; paging is stable for equal names and total counts all", async () => {
    for (const n of ["Zulu", "Same", "Alpha", "Same", "Same"]) await alice.inv.beads.create(bead({ name: n }));
    const all = await alice.inv.beads.search({ limit: 200, offset: 0 });
    expect(all.total).toBe(5);
    expect(names(all)).toEqual(["Alpha", "Same", "Same", "Same", "Zulu"]);
    const sameIds = all.beads.filter((x) => x.name === "Same").map((x) => x.id);
    expect(sameIds).toEqual([...sameIds].sort());
    const paged = [];
    for (let offset = 0; offset < 5; offset += 2) {
      const p = await alice.inv.beads.search({ limit: 2, offset });
      expect(p.total).toBe(5);
      paged.push(...p.beads.map((x) => x.id));
    }
    expect(paged).toEqual(all.beads.map((x) => x.id));
  });

  it("returns stock and geometry on each bead", async () => {
    const { a } = await seed(alice);
    await alice.inv.beads.addToStock(a.id, { quantity: 5 });
    const hit = (await alice.inv.beads.search({ ...page, q: "alpha" })).beads[0];
    expect(hit.stock).toMatchObject({ quantity: 5, unit: "g", archived: false });
    expect(hit.geometry.match).toBe("line");
  });

  it("Bob's search never contains Alice's beads", async () => {
    await seed(alice);
    expect((await bob.inv.beads.search({ limit: 200, offset: 0 })).total).toBe(0);
    expect((await bob.inv.beads.search({ ...page, q: "gamma" })).total).toBe(0);
  });
});

describe("facets", () => {
  it("only the user's own brands and sizes, distinct and sorted; archivedCount counts archived only", async () => {
    expect(await alice.inv.beads.facets()).toEqual({ brands: [], sizes: [], archivedCount: 0 });
    await alice.inv.beads.create(bead({ name: "a", brand: "TOHO", manufacturerCode: "A1", sizeLabel: "15/0" }));
    await alice.inv.beads.create(bead({ name: "b", brand: "TOHO", manufacturerCode: "A2", sizeLabel: "11/0" }));
    const m = await alice.inv.beads.create(bead({ name: "c", brand: "Miyuki", manufacturerCode: "A3", sizeLabel: "11/0" }));
    const bobBead = await bob.inv.beads.create(bead({ name: "d", brand: "Preciosa", manufacturerCode: "A4", sizeLabel: "6/0" }));
    await bob.inv.beads.setArchived(bobBead.id, true);

    const f = await alice.inv.beads.facets();
    expect(f.brands).toEqual(["Miyuki", "TOHO"]);
    expect(f.sizes).toEqual(["11/0", "15/0"]);
    expect(f.archivedCount).toBe(0); // Bob's archived bead is not counted

    await alice.inv.beads.setArchived(m.id, true);
    expect((await alice.inv.beads.facets()).archivedCount).toBe(1);
    expect((await bob.inv.beads.facets()).brands).toEqual(["Preciosa"]);
  });
});

describe("get", () => {
  it("returns stock (with itemName) and geometry; null for an unknown id", async () => {
    const b = await alice.inv.beads.create(cobalt({ packageSize: 10 }));
    const { item: it1 } = await alice.inv.beads.addToStock(b.id);
    const got = await alice.inv.beads.get(b.id);
    expect(got?.stock).toEqual({
      itemId: it1.id,
      itemName: it1.name,
      quantity: 10,
      unit: "g",
      lowStock: expect.any(Boolean),
      archived: false,
    });
    expect(got?.geometry).toMatchObject({ match: "line" });
    expect(got?.geometry.diameterMm).toBeCloseTo(3, 5);
    expect(await alice.inv.beads.get("no-such-bead")).toBeNull();
  });

  it("an unlinked bead has stock null", async () => {
    const b = await alice.inv.beads.create(bead());
    expect((await alice.inv.beads.get(b.id))?.stock).toBeNull();
  });
});

describe("linkCandidates (rev 2)", () => {
  it("returns only the user's unlinked, active items; q on name and code; sorted by name", async () => {
    const free = await alice.inv.items.create(item({ name: "Free cobalt", brand: "TOHO", manufacturerCode: "F-1" }));
    const free2 = await alice.inv.items.create(item({ name: "Another free", brand: "TOHO", manufacturerCode: "F-2" }));
    const archived = await alice.inv.items.create(item({ name: "Archived free", manufacturerCode: "F-3" }));
    await alice.inv.items.setArchived(archived.id, true);
    const linked = await alice.inv.items.create(item({ name: "Linked one", manufacturerCode: "F-4" }));
    const b = await alice.inv.beads.create(bead());
    await alice.inv.beads.linkItem(b.id, linked.id);
    await bob.inv.items.create(item({ name: "Bob free", manufacturerCode: "F-5" }));

    const all = await alice.inv.beads.linkCandidates();
    expect(all.map((c) => c.id)).toEqual([free2.id, free.id]);
    expect(all[0]).toEqual({ id: free2.id, name: "Another free", manufacturerCode: "F-2", imageKey: null });
    expect((await alice.inv.beads.linkCandidates("cobalt")).map((c) => c.id)).toEqual([free.id]);
    expect((await alice.inv.beads.linkCandidates("f-2")).map((c) => c.id)).toEqual([free2.id]);
    expect(await alice.inv.beads.linkCandidates("Bob")).toEqual([]);
    expect((await bob.inv.beads.linkCandidates()).map((c) => c.name)).toEqual(["Bob free"]);
  });

  it("matches '%' and '_' literally", async () => {
    const pct = await alice.inv.items.create(item({ name: "100% wool" }));
    await alice.inv.items.create(item({ name: "1000 wool" }));
    const us = await alice.inv.items.create(item({ name: "a_b thread" }));
    await alice.inv.items.create(item({ name: "axb thread" }));
    expect((await alice.inv.beads.linkCandidates("100%")).map((c) => c.id)).toEqual([pct.id]);
    expect((await alice.inv.beads.linkCandidates("a_b")).map((c) => c.id)).toEqual([us.id]);
  });

  it("returns at most 20", async () => {
    for (let i = 0; i < 22; i++) await alice.inv.items.create(item({ name: `Item ${String(i).padStart(2, "0")}` }));
    expect(await alice.inv.beads.linkCandidates()).toHaveLength(20);
  });
});

describe("update", () => {
  it("sets and clears a geometry override", async () => {
    const b = await alice.inv.beads.create(cobalt());
    await alice.inv.beads.update(b.id, { diameterMm: 2.5 });
    let g = (await alice.inv.beads.get(b.id))!.geometry;
    expect(g.diameterMm).toBe(2.5);
    expect(g.source.diameterMm).toBe("custom");
    const cleared = await alice.inv.beads.update(b.id, { diameterMm: null });
    expect(cleared.diameterMm).toBeNull();
    g = (await alice.inv.beads.get(b.id))!.geometry;
    expect(g.source.diameterMm).toBe("default");
    expect(g.diameterMm).toBeCloseTo(3, 5);
  });

  it("a code change that clashes with another bead -> duplicate", async () => {
    await alice.inv.beads.create(cobalt());
    const other = await alice.inv.beads.create(cobalt({ name: "Other", manufacturerCode: "TR-08-9" }));
    await expectCode(alice.inv.beads.update(other.id, { manufacturerCode: "tr-08-8" }), "duplicate");
    // Saving a bead with its own code is not a clash.
    await expect(alice.inv.beads.update(other.id, { manufacturerCode: "TR-08-9", name: "Renamed" })).resolves.toMatchObject({
      name: "Renamed",
    });
  });
});

describe("remove (acceptance 14)", () => {
  it("unlinks the item (keeps its data and photo) and deletes only the bead's R2 object", async () => {
    const beadKey = await storeImage(alice.id, PNG.slice());
    const itemKey = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(cobalt()), beadKey);
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8", quantity: 7, imageKey: itemKey }));
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(b.id); // auto-linked

    await alice.inv.beads.remove(b.id);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
    const after = await alice.inv.items.get(it1.id);
    expect(after).toMatchObject({ beadId: null, quantity: 7, name: it1.name, imageKey: itemKey });
    expect(await env.IMAGES.head(beadKey)).toBeNull();
    expect(await env.IMAGES.head(itemKey)).not.toBeNull();
  });

  it("an unknown id -> not_found", async () => {
    await expectCode(alice.inv.beads.remove("no-such-bead"), "not_found");
  });
});

describe("setArchived (acceptance 15)", () => {
  it("archive sets archivedAt, unarchive clears it; stock link and imageKey do not change", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(cobalt({ packageSize: 10 })), key);
    const { item: it1 } = await alice.inv.beads.addToStock(b.id);
    const archived = await alice.inv.beads.setArchived(b.id, true);
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(archived.imageKey).toBe(key);
    expect((await alice.inv.beads.get(b.id))?.stock?.itemId).toBe(it1.id);
    const restored = await alice.inv.beads.setArchived(b.id, false);
    expect(restored.archivedAt).toBeNull();
    expect(restored.imageKey).toBe(key);
    expect((await alice.inv.beads.get(b.id))?.stock?.itemId).toBe(it1.id);
  });

  it("search hides an archived bead by default and shows it with showArchived; totals match", async () => {
    const a = await alice.inv.beads.create(bead({ name: "Active" }));
    const b = await alice.inv.beads.create(bead({ name: "Archived" }));
    await alice.inv.beads.setArchived(b.id, true);
    const def = await alice.inv.beads.search(page);
    expect(def.total).toBe(1);
    expect(def.beads.map((x) => x.id)).toEqual([a.id]);
    const withArchived = await alice.inv.beads.search({ ...page, showArchived: true });
    expect(withArchived.total).toBe(2);
    expect(withArchived.beads.map((x) => x.id)).toEqual([a.id, b.id]);
    await alice.inv.beads.setArchived(b.id, false);
    expect((await alice.inv.beads.search(page)).total).toBe(2);
  });

  it("facets still include an archived bead's brand and size", async () => {
    const b = await alice.inv.beads.create(cobalt());
    await alice.inv.beads.setArchived(b.id, true);
    const f = await alice.inv.beads.facets();
    expect(f.brands).toEqual(["TOHO"]);
    expect(f.sizes).toEqual(["8/0"]);
  });

  it("update with an archivedAt key in the input has no effect", async () => {
    const b = await alice.inv.beads.create(bead());
    const parsed = beadUpdateSchema.parse({ name: "Renamed", archivedAt: Date.now() });
    expect(parsed).not.toHaveProperty("archivedAt"); // the schema strips it
    await alice.inv.beads.update(b.id, { ...parsed, archivedAt: new Date() } as never);
    const after = await alice.inv.beads.get(b.id);
    expect(after?.name).toBe("Renamed");
    expect(after?.archivedAt).toBeNull();
  });

  it("create with the same brand + code as an archived bead -> duplicate", async () => {
    const b = await alice.inv.beads.create(cobalt());
    await alice.inv.beads.setArchived(b.id, true);
    await expectCode(alice.inv.beads.create(cobalt()), "duplicate");
  });

  it("saveImported of an archived bead -> created false, still archived, unchanged", async () => {
    const { deps } = fakeDeps(alice.id);
    const svc = beadService(db, alice.id, deps);
    const first = await svc.saveImported(parseProductPage(royalStone, URL_));
    await svc.setArchived(first.bead.id, true);
    const again = await svc.saveImported(parseProductPage(royalStone, URL_));
    expect(again.created).toBe(false);
    expect(again.bead.id).toBe(first.bead.id);
    expect(again.bead.archivedAt).toBeInstanceOf(Date);
    expect((await svc.previewImport(parseProductPage(royalStone, URL_))).existingBead?.id).toBe(first.bead.id);
  });

  it("addToStock works on an archived bead", async () => {
    const b = await alice.inv.beads.create(cobalt({ packageSize: 10 }));
    await alice.inv.beads.setArchived(b.id, true);
    const { created, item: it1 } = await alice.inv.beads.addToStock(b.id);
    expect(created).toBe(true);
    expect(it1.beadId).toBe(b.id);
  });
});

describe("saveImported with the royal-stone fixture (acceptance 11)", () => {
  it("creates the bead with the parsed fields, copies the image once, and is idempotent", async () => {
    const product = parseProductPage(royalStone, URL_);
    const { deps, remoteCalls } = fakeDeps(alice.id);
    const svc = beadService(db, alice.id, deps);
    const first = await svc.saveImported(product);
    expect(first.created).toBe(true);
    expect(first.imageStored).toBe(true);
    expect(first.linkedItemId).toBeNull();
    expect(first.bead).toMatchObject({
      userId: alice.id,
      brand: "TOHO",
      series: "Round",
      manufacturerCode: "TR-08-8",
      sizeLabel: "8/0",
      diameterMm: 3,
      holeMm: 1,
      price: 4.3,
      currency: "PLN",
      packageSize: 10,
      unit: "g",
      sourceUrl: URL_,
      archivedAt: null,
    });
    expect(first.bead.imageKey).toMatch(new RegExp(`^users/${alice.id}/`));
    expect(remoteCalls).toEqual([product.imageUrl]);

    const again = await svc.saveImported(parseProductPage(royalStone, URL_));
    expect(again.created).toBe(false);
    expect(again.bead.id).toBe(first.bead.id);
    expect(remoteCalls).toHaveLength(1); // no second download
    expect((await svc.search({ limit: 200, offset: 0 })).total).toBe(1);
  });

  it("an image failure saves the bead without a photo", async () => {
    const { deps } = fakeDeps(alice.id, { failRemote: true });
    const out = await beadService(db, alice.id, deps).saveImported(parseProductPage(royalStone, URL_));
    expect(out.created).toBe(true);
    expect(out.imageStored).toBe(false);
    expect(out.bead.imageKey).toBeNull();
  });

  it("links Alice's unlinked TOHO TR-08-8 item (acceptance 12) and leaves Bob's alone", async () => {
    const aliceItem = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const bobItem = await bob.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const { deps } = fakeDeps(alice.id);
    const out = await beadService(db, alice.id, deps).saveImported(parseProductPage(royalStone, URL_));
    expect(out.linkedItemId).toBe(aliceItem.id);
    expect((await alice.inv.items.get(aliceItem.id))?.beadId).toBe(out.bead.id);
    expect((await bob.inv.items.get(bobItem.id))?.beadId).toBeNull();
  });

  it("Bob importing the same product gets his own bead (isolation)", async () => {
    const a = await beadService(db, alice.id, fakeDeps(alice.id).deps).saveImported(parseProductPage(royalStone, URL_));
    const b = await beadService(db, bob.id, fakeDeps(bob.id).deps).saveImported(parseProductPage(royalStone, URL_));
    expect(b.created).toBe(true);
    expect(b.bead.id).not.toBe(a.bead.id);
    expect(b.bead.userId).toBe(bob.id);
  });
});

describe("previewImport", () => {
  it("returns the draft, existingBead and matchingItem without writing", async () => {
    const product = parseProductPage(royalStone, URL_);
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const { deps, remoteCalls } = fakeDeps(alice.id);
    const svc = beadService(db, alice.id, deps);

    const before = await svc.previewImport(product);
    expect(before.existingBead).toBeNull();
    expect(before.matchingItem?.id).toBe(it1.id);
    expect(before.draft).toMatchObject({ brand: "TOHO", manufacturerCode: "TR-08-8", sizeLabel: "8/0", diameterMm: 3, holeMm: 1 });
    expect((await svc.search({ limit: 200, offset: 0, showArchived: true })).total).toBe(0);
    expect((await alice.inv.items.get(it1.id))?.beadId).toBeNull();
    expect(remoteCalls).toEqual([]);

    const created = await svc.create(cobalt());
    const after = await svc.previewImport(product);
    expect(after.existingBead?.id).toBe(created.id);
    expect((await svc.search({ limit: 200, offset: 0 })).total).toBe(1);

    // Bob sees neither Alice's bead nor her item.
    const bobView = await beadService(db, bob.id, deps).previewImport(product);
    expect(bobView.existingBead).toBeNull();
    expect(bobView.matchingItem).toBeNull();
  });
});

describe("auto-link by brand + code (acceptance 12)", () => {
  it("item first, then bead: the bead links the item", async () => {
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const b = await alice.inv.beads.create(cobalt({ brand: "toho", manufacturerCode: "tr-08-8" }));
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(b.id);
    expect((await alice.inv.beads.get(b.id))?.stock?.itemId).toBe(it1.id);
  });

  it("bead first, then items.create: the item is linked", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    expect(it1.beadId).toBe(b.id);
  });

  it("an item already linked to bead A is not relinked to bead B", async () => {
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    const a = await alice.inv.beads.create(bead({ name: "Bead A, no code" }));
    await alice.inv.beads.linkItem(a.id, it1.id);
    const b = await alice.inv.beads.create(cobalt({ name: "Bead B" }));
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(a.id);
    expect((await alice.inv.beads.get(b.id))?.stock).toBeNull();
  });

  it("items.create does not link a bead that already has an item", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const first = await alice.inv.items.create(item({ name: "first", brand: "TOHO", manufacturerCode: "X-1" }));
    await alice.inv.beads.linkItem(b.id, first.id);
    const second = await alice.inv.items.create(item({ name: "second", brand: "TOHO", manufacturerCode: "TR-08-8" }));
    expect(second.beadId).toBeNull();
  });
});

describe("addToStock (acceptance 13)", () => {
  it("case 3: creates one linked item with the package quantity, one purchase, and its own photo copy", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(
      await alice.inv.beads.create(cobalt({ packageSize: 10, diameterMm: 3.1, holeMm: 1, price: 4.3, currency: "PLN" })),
      key,
    );
    const { created, item: it1 } = await alice.inv.beads.addToStock(b.id);
    expect(created).toBe(true);
    expect(it1).toMatchObject({
      beadId: b.id,
      name: b.name,
      brand: "TOHO",
      series: "Round",
      manufacturerCode: "TR-08-8",
      sizeLabel: "8/0",
      sizeMm: 3.1,
      holeMm: 1,
      quantity: 10,
      unit: "g",
      packageSize: 10,
      price: 4.3,
      currency: "PLN",
    });
    const moves = await alice.inv.items.movements(it1.id);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ delta: 10, reason: "purchase" });

    // Real copyImage on local R2: a new key under Alice's prefix with the same bytes.
    expect(it1.imageKey).toMatch(new RegExp(`^users/${alice.id}/`));
    expect(it1.imageKey).not.toBe(key);
    const copy = await env.IMAGES.get(it1.imageKey!);
    expect(copy?.httpMetadata?.contentType).toBe("image/png");
    expect(new Uint8Array(await copy!.arrayBuffer())).toEqual(PNG);
    expect(await env.IMAGES.head(key)).not.toBeNull();

    // Second call: same item, no stock change.
    const again = await alice.inv.beads.addToStock(b.id);
    expect(again.created).toBe(false);
    expect(again.item.id).toBe(it1.id);
    expect((await alice.inv.items.get(it1.id))?.quantity).toBe(10);
    expect(await alice.inv.items.movements(it1.id)).toHaveLength(1);
  });

  it("case 2: an unlinked item with the same brand + code is linked, not restocked", async () => {
    // Bead first without a code (so nothing auto-links), then the item, then give the bead the code.
    const b = await alice.inv.beads.create(bead({ brand: "TOHO", packageSize: 10 }));
    const it1 = await alice.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8", quantity: 3 }));
    await alice.inv.beads.update(b.id, { manufacturerCode: "TR-08-8" });
    expect((await alice.inv.items.get(it1.id))?.beadId).toBeNull(); // precondition: still unlinked
    const out = await alice.inv.beads.addToStock(b.id);
    expect(out.created).toBe(false);
    expect(out.item.id).toBe(it1.id);
    const after = await alice.inv.items.get(it1.id);
    expect(after?.beadId).toBe(b.id);
    expect(after?.quantity).toBe(3);
    expect(await alice.inv.items.movements(it1.id)).toHaveLength(1);
  });

  it("opts.quantity wins over the package size", async () => {
    const b = await alice.inv.beads.create(cobalt({ packageSize: 10 }));
    const { item: it1 } = await alice.inv.beads.addToStock(b.id, { quantity: 25 });
    expect(it1.quantity).toBe(25);
  });

  it("no package size: quantity 0 and no movement", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const { created, item: it1 } = await alice.inv.beads.addToStock(b.id);
    expect(created).toBe(true);
    expect(it1.quantity).toBe(0);
    expect(await alice.inv.items.movements(it1.id)).toHaveLength(0);
  });

  it("a bead without a photo gives an item without a photo", async () => {
    const b = await alice.inv.beads.create(cobalt({ packageSize: 10 }));
    expect((await alice.inv.beads.addToStock(b.id)).item.imageKey).toBeNull();
  });
});

describe("linkItem", () => {
  it("links, relinks (the previous item is unlinked) and unlinks", async () => {
    const b = await alice.inv.beads.create(bead());
    const one = await alice.inv.items.create(item({ name: "one" }));
    const two = await alice.inv.items.create(item({ name: "two" }));

    expect((await alice.inv.beads.linkItem(b.id, one.id)).stock?.itemId).toBe(one.id);
    expect((await alice.inv.items.get(one.id))?.beadId).toBe(b.id);

    const relinked = await alice.inv.beads.linkItem(b.id, two.id);
    expect(relinked.stock).toMatchObject({ itemId: two.id, itemName: "two" });
    expect((await alice.inv.items.get(one.id))?.beadId).toBeNull();
    expect((await alice.inv.items.get(two.id))?.beadId).toBe(b.id);

    expect((await alice.inv.beads.linkItem(b.id, null)).stock).toBeNull();
    expect((await alice.inv.items.get(two.id))?.beadId).toBeNull();
  });

  it("an item linked to another bead -> already_linked (fix round: was invalid)", async () => {
    const a = await alice.inv.beads.create(bead({ name: "A" }));
    const b = await alice.inv.beads.create(bead({ name: "B" }));
    const it1 = await alice.inv.items.create(item());
    await alice.inv.beads.linkItem(a.id, it1.id);
    await expectCode(alice.inv.beads.linkItem(b.id, it1.id), "already_linked");
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(a.id);
  });

  it("an unknown item -> not_found", async () => {
    const b = await alice.inv.beads.create(bead());
    await expectCode(alice.inv.beads.linkItem(b.id, "no-such-item"), "not_found");
  });
});

describe("copyImage", () => {
  it("copies the owner's object to a new key with the same bytes and type", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const copy = await copyImage(alice.id, key);
    expect(copy).toMatch(new RegExp(`^users/${alice.id}/[^/]+\\.png$`));
    expect(copy).not.toBe(key);
    const obj = await env.IMAGES.get(copy);
    expect(obj?.httpMetadata?.contentType).toBe("image/png");
    expect(new Uint8Array(await obj!.arrayBuffer())).toEqual(PNG);
  });

  it("Bob cannot copy Alice's key, and nothing is written under Bob's prefix", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    await expect(copyImage(bob.id, key)).rejects.toBeTruthy();
    await expect(copyImage(bob.id, `users/${bob.id}/../${alice.id}/${key.split("/").pop()}`)).rejects.toBeTruthy();
    expect((await env.IMAGES.list({ prefix: `users/${bob.id}/` })).objects).toHaveLength(0);
  });
});

describe("cross-user isolation (acceptance 9)", () => {
  it("Bob cannot get, update, setArchived, remove, addToStock or linkItem Alice's bead", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(cobalt({ packageSize: 10 })), key);
    const bobItem = await bob.inv.items.create(item({ name: "Bob's" }));

    expect(await bob.inv.beads.get(b.id)).toBeNull();
    await expectCode(bob.inv.beads.update(b.id, { name: "hacked" }), "not_found");
    await expectCode(bob.inv.beads.setArchived(b.id, true), "not_found");
    await expectCode(bob.inv.beads.remove(b.id), "not_found");
    await expectCode(bob.inv.beads.addToStock(b.id), "not_found");
    await expectCode(bob.inv.beads.linkItem(b.id, bobItem.id), "not_found");
    await expectCode(bob.inv.beads.linkItem(b.id, null), "not_found");

    const after = await alice.inv.beads.get(b.id);
    expect(after).toMatchObject({ name: b.name, archivedAt: null, imageKey: key, stock: null });
    expect(await env.IMAGES.head(key)).not.toBeNull();
    expect((await bob.inv.items.get(bobItem.id))?.beadId).toBeNull();
    expect((await bob.inv.items.search({ limit: 200, offset: 0 })).total).toBe(1);
  });

  it("Alice cannot link Bob's item", async () => {
    const b = await alice.inv.beads.create(bead());
    const bobItem = await bob.inv.items.create(item());
    await expectCode(alice.inv.beads.linkItem(b.id, bobItem.id), "not_found", "invalid");
    expect((await bob.inv.items.get(bobItem.id))?.beadId).toBeNull();
  });

  it("Bob's search, facets and linkCandidates never contain Alice's rows", async () => {
    await alice.inv.beads.create(cobalt());
    await alice.inv.items.create(item({ name: "Alice free item" }));
    expect((await bob.inv.beads.search({ limit: 200, offset: 0, showArchived: true })).total).toBe(0);
    expect(await bob.inv.beads.facets()).toEqual({ brands: [], sizes: [], archivedCount: 0 });
    expect(await bob.inv.beads.linkCandidates()).toEqual([]);
  });

  it("items.create with Alice's beadId as Bob -> invalid", async () => {
    const b = await alice.inv.beads.create(bead());
    await expectCode(bob.inv.items.create(item({ beadId: b.id })), "invalid");
    expect((await alice.inv.beads.get(b.id))?.stock).toBeNull();
  });

  it("items.create by Bob with TOHO TR-08-8 does not link Alice's bead", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const bobItem = await bob.inv.items.create(item({ brand: "TOHO", manufacturerCode: "TR-08-8" }));
    expect(bobItem.beadId).toBeNull();
    expect((await alice.inv.beads.get(b.id))?.stock).toBeNull();
  });

  it("defence in depth (plan §7): a foreign item pointing at Alice's bead never shows in her stock", async () => {
    // The service never creates such a link; a raw write stands in for any future bypass.
    const b = await alice.inv.beads.create(bead({ name: "Alice bead" }));
    const bobItem = await bob.inv.items.create(item({ name: "Bob's secret item", quantity: 99 }));
    await db.update(itemTable).set({ beadId: b.id }).where(eq(itemTable.id, bobItem.id));
    expect((await alice.inv.beads.get(b.id))?.stock).toBeNull();
    const listed = (await alice.inv.beads.search({ limit: 200, offset: 0 })).beads.find((x) => x.id === b.id);
    expect(listed?.stock).toBeNull();
    expect((await alice.inv.beads.search({ limit: 200, offset: 0, inStock: true })).total).toBe(0);
  });

  it("items.create with the user's own beadId links it", async () => {
    const b = await alice.inv.beads.create(bead());
    const it1 = await alice.inv.items.create(item({ beadId: b.id }));
    expect(it1.beadId).toBe(b.id);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 1 fix round (decided changes 1–4). Each test names the change it pins.
// ---------------------------------------------------------------------------------------------

/** Item update input carrying a field the decided change says the service ignores. */
type ItemUpdateArg = Parameters<U["inv"]["items"]["update"]>[1];
type BeadUpdateArg = Parameters<U["inv"]["beads"]["update"]>[1];
type BeadCreateArg = Parameters<U["inv"]["beads"]["create"]>[0];
const codeOf = (e: unknown) => (e as { code?: unknown }).code;

describe("fix 1: items.update ignores beadId", () => {
  it("beadId null in an update leaves a linked item linked", async () => {
    const a = await alice.inv.beads.create(bead({ name: "A" }));
    const it1 = await alice.inv.items.create(item());
    await alice.inv.beads.linkItem(a.id, it1.id);
    const out = await alice.inv.items.update(it1.id, { name: "Renamed", beadId: null } as ItemUpdateArg);
    expect(out.name).toBe("Renamed");
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(a.id);
    expect((await alice.inv.beads.get(a.id))?.stock?.itemId).toBe(it1.id);
  });

  it("beadId of a bead already linked to another item: no throw, both links unchanged", async () => {
    // Before the fix this hit item_user_bead_uq and escaped as a raw D1 error (a 500 in the route).
    const b = await alice.inv.beads.create(bead({ name: "B" }));
    const linked = await alice.inv.items.create(item({ name: "Linked" }));
    await alice.inv.beads.linkItem(b.id, linked.id);
    const other = await alice.inv.items.create(item({ name: "Other" }));
    await alice.inv.items.update(other.id, { name: "Other 2", beadId: b.id } as ItemUpdateArg);
    expect(await alice.inv.items.get(other.id)).toMatchObject({ name: "Other 2", beadId: null });
    expect((await alice.inv.items.get(linked.id))?.beadId).toBe(b.id);
  });

  it("beadId of a free bead does not link the item through update", async () => {
    const free = await alice.inv.beads.create(bead({ name: "Free" }));
    const it1 = await alice.inv.items.create(item());
    await alice.inv.items.update(it1.id, { beadId: free.id } as ItemUpdateArg);
    expect((await alice.inv.items.get(it1.id))?.beadId).toBeNull();
    expect((await alice.inv.beads.get(free.id))?.stock).toBeNull();
  });

  it("Bob updating his item with Alice's beadId: his item stays unlinked, Alice's bead has no stock", async () => {
    const a = await alice.inv.beads.create(bead());
    const bobItem = await bob.inv.items.create(item());
    await bob.inv.items.update(bobItem.id, { beadId: a.id } as ItemUpdateArg).catch((e: unknown) => {
      expect(e).toBeInstanceOf(InventoryError); // ignoring it or refusing it are both fine; a raw error is not
    });
    expect((await bob.inv.items.get(bobItem.id))?.beadId).toBeNull();
    expect((await alice.inv.beads.get(a.id))?.stock).toBeNull();
  });
});

describe("fix 2: linking races end in already_linked, never a raw D1 error", () => {
  it("two linkItem calls for the same item to beads A and B at once: one wins, the other gets already_linked", async () => {
    // Promise.allSettled interleaves the two calls, so both pass the read-side pre-check before
    // either writes. Only the write itself can refuse the second one.
    const a = await alice.inv.beads.create(bead({ name: "A" }));
    const b = await alice.inv.beads.create(bead({ name: "B" }));
    const it1 = await alice.inv.items.create(item());
    const [ra, rb] = await Promise.allSettled([alice.inv.beads.linkItem(a.id, it1.id), alice.inv.beads.linkItem(b.id, it1.id)]);
    const results = [ra, rb];
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(InventoryError);
    expect(codeOf(rejected.reason)).toBe("already_linked");
    const winner = ra.status === "fulfilled" ? a : b;
    const loser = winner === a ? b : a;
    expect((await alice.inv.items.get(it1.id))?.beadId).toBe(winner.id);
    expect((await alice.inv.beads.get(winner.id))?.stock?.itemId).toBe(it1.id);
    expect((await alice.inv.beads.get(loser.id))?.stock).toBeNull();
  });

  it("items.create with the beadId of a bead that already has an item -> InventoryError already_linked (item_user_bead_uq)", async () => {
    const b = await alice.inv.beads.create(bead());
    const first = await alice.inv.items.create(item({ name: "First" }));
    await alice.inv.beads.linkItem(b.id, first.id);
    const e = await errorOf(alice.inv.items.create(item({ name: "Second", beadId: b.id })));
    expect(e).toBeInstanceOf(InventoryError);
    expect(codeOf(e)).toBe("already_linked");
    expect((await alice.inv.items.search({ limit: 200, offset: 0 })).total).toBe(1);
    expect((await alice.inv.beads.get(b.id))?.stock?.itemId).toBe(first.id);
  });

  it("two addToStock calls on the same bead at once: one item, no raw D1 error", async () => {
    // A double click on "Add to stock". No manufacturer code, so only item_user_bead_uq can clash.
    const b = await alice.inv.beads.create(bead({ packageSize: 10 }));
    const results = await Promise.allSettled([alice.inv.beads.addToStock(b.id), alice.inv.beads.addToStock(b.id)]);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(InventoryError);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect((await alice.inv.items.search({ limit: 200, offset: 0 })).total).toBe(1);
    expect((await alice.inv.beads.get(b.id))?.stock?.quantity).toBe(10);
  });
});

describe("fix 3: imageKey is not writable through bead input", () => {
  it("create with another of the user's own keys (an item photo) leaves the bead without a photo", async () => {
    const itemKey = await storeImage(alice.id, PNG.slice());
    const it1 = await alice.inv.items.create(item({ name: "Has a photo", imageKey: itemKey }));
    const b = await alice.inv.beads.create({ ...bead(), imageKey: itemKey } as BeadCreateArg);
    expect(b.imageKey).toBeNull();
    expect((await alice.inv.beads.get(b.id))?.imageKey).toBeNull();
    // Deleting the bead must not take the item's photo with it.
    await alice.inv.beads.remove(b.id);
    expect(await env.IMAGES.head(itemKey)).not.toBeNull();
    expect((await alice.inv.items.get(it1.id))?.imageKey).toBe(itemKey);
  });

  it("update with an item photo key, or with null, leaves the bead's own photo in place", async () => {
    const beadKey = await storeImage(alice.id, PNG.slice());
    const itemKey = await storeImage(alice.id, PNG.slice());
    await alice.inv.items.create(item({ name: "Has a photo", imageKey: itemKey }));
    const b = await withPhoto(await alice.inv.beads.create(bead()), beadKey);
    await alice.inv.beads.update(b.id, { name: "Renamed", imageKey: itemKey } as BeadUpdateArg);
    expect(await alice.inv.beads.get(b.id)).toMatchObject({ name: "Renamed", imageKey: beadKey });
    await alice.inv.beads.update(b.id, { imageKey: null } as BeadUpdateArg);
    expect((await alice.inv.beads.get(b.id))?.imageKey).toBe(beadKey);
  });

  it("update with an imageKey on a bead without a photo leaves it without one", async () => {
    const itemKey = await storeImage(alice.id, PNG.slice());
    const b = await alice.inv.beads.create(bead());
    await alice.inv.beads.update(b.id, { imageKey: itemKey } as BeadUpdateArg);
    expect((await alice.inv.beads.get(b.id))?.imageKey).toBeNull();
  });

  it("Bob cannot point his bead at Alice's photo through input", async () => {
    const aliceKey = await storeImage(alice.id, PNG.slice());
    const b = await bob.inv.beads.create({ ...bead(), imageKey: aliceKey } as BeadCreateArg).catch((e: unknown) => {
      expect(e).toBeInstanceOf(InventoryError);
      return null;
    });
    if (b) expect((await bob.inv.beads.get(b.id))?.imageKey).toBeNull();
    expect(await env.IMAGES.head(aliceKey)).not.toBeNull();
  });
});

describe("fix 4: sourceUrl accepts only http and https", () => {
  const schemas = [
    ["beadCreateSchema", (u: string | null) => beadCreateSchema.safeParse({ name: "x", sourceUrl: u })],
    ["beadUpdateSchema", (u: string | null) => beadUpdateSchema.safeParse({ sourceUrl: u })],
    ["itemCreateSchema", (u: string | null) => itemCreateSchema.safeParse({ name: "x", unit: "g", sourceUrl: u })],
    ["itemUpdateSchema", (u: string | null) => itemUpdateSchema.safeParse({ sourceUrl: u })],
  ] as const;

  it.each(schemas)("%s rejects javascript:, data: and ftp: links", (_name, parse) => {
    for (const u of ["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,<script>alert(1)</script>", "ftp://royal-stone.pl/x"]) {
      expect(parse(u).success, u).toBe(false);
    }
  });

  it.each(schemas)("%s accepts http and https links, and null", (_name, parse) => {
    for (const u of ["http://royal-stone.pl/x.html", URL_, null]) expect(parse(u).success, String(u)).toBe(true);
  });

  it("an empty form field is null before the module parses it", () => {
    expect(itemCreateSchema.safeParse(formInput(itemCreateSchema, { name: "x", sourceUrl: "" })).success).toBe(true);
    expect(beadUpdateSchema.safeParse(formInput(beadUpdateSchema, { sourceUrl: "" })).success).toBe(true);
  });
});

describe("verifier loop 1: concurrent creates of the same bead", () => {
  async function expectOneWinner(results: PromiseSettledResult<unknown>[]) {
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(InventoryError);
    expect(codeOf(rejected.reason)).toBe("duplicate");
    expect((await alice.inv.beads.search({ ...page, showArchived: true })).total).toBe(1);
  }

  it("two creates with the same brand + code at once: one bead, the other rejects with duplicate (no raw D1 error)", async () => {
    // Both calls pass the findByCode pre-check before either inserts; only bead_user_brand_code_uq can refuse.
    await expectOneWinner(
      await Promise.allSettled([alice.inv.beads.create(cobalt({ name: "First" })), alice.inv.beads.create(cobalt({ name: "Second" }))]),
    );
  });

  // DEFERRED (coordinator decision, Phase 1 verifier loop 1). Follow-up: "case-insensitive unique index for
  // bead (and item) brand+code; null brand also not unique". bead_user_brand_code_uq compares brand and code
  // case-sensitively (and SQLite treats null brands as distinct), so two creates that differ only in letter
  // case and arrive at the same moment both insert. The findByCode pre-check covers sequential use.
  // Turn this back into `it` when the lower() index or normalised storage lands.
  it.skip("the same race with the code in another letter case is also one bead (acceptance 10: any letter case)", async () => {
    await expectOneWinner(
      await Promise.allSettled([
        alice.inv.beads.create(cobalt({ name: "First" })),
        alice.inv.beads.create(cobalt({ name: "Second", brand: "toho", manufacturerCode: "tr-08-8" })),
      ]),
    );
  });

  it("Bob creating the same bead at the same moment as Alice is not a clash", async () => {
    const both = await Promise.allSettled([bob.inv.beads.create(cobalt()), alice.inv.beads.create(cobalt())]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
  });

  it("saveImported twice at once for the same product: one bead, both answers point at it", async () => {
    const { deps } = fakeDeps(alice.id);
    const svc = beadService(db, alice.id, deps);
    const product = parseProductPage(royalStone, URL_);
    const results = await Promise.allSettled([svc.saveImported(product), svc.saveImported(product)]);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(InventoryError);
    expect((await alice.inv.beads.search({ ...page, showArchived: true })).total).toBe(1);
  });
});

/**
 * Phase 2a (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.10; §6 "test/beads.test.ts";
 * acceptance A7, A10). A bead that one of the user's designs uses cannot be deleted.
 */
describe("Phase 2: delete blocked while a design uses the bead", () => {
  const loom = (extra: Record<string, unknown> = {}) =>
    designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 2, rows: 1, ...extra });
  const beadRef = (beadId: string, symbol: string) => ({ kind: "bead", beadId, symbol });

  /** A design of `u` whose palette names the given beads (saved through the service). */
  async function designUsing(u: U, beadIds: string[], name = "Cuff") {
    const symbols = ["A", "B", "C", "D"];
    const d = await u.inv.designs.create(loom({ name, cols: Math.max(2, beadIds.length) }));
    const cells = Math.max(2, beadIds.length);
    const grid = beadIds
      .map((_, i) => String(i))
      .join("")
      .padEnd(cells, ".");
    await u.inv.designs.save(d.id, {
      revision: d.revision,
      cols: cells,
      rows: 1,
      grid,
      mask: null,
      palette: beadIds.map((id, i) => beadRef(id, symbols[i])),
    } as never);
    return d;
  }
  /** Writes a palette straight into D1, skipping the save checks (for another user's JSON). */
  async function writePalette(designId: string, palette: unknown[]) {
    await env.DB.prepare("UPDATE design SET palette = ? WHERE id = ?").bind(JSON.stringify(palette), designId).run();
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("remove of a bead in a palette -> in_use; the bead and its R2 photo stay", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(cobalt()), key);
    await designUsing(alice, [b.id]);
    await expectCode(alice.inv.beads.remove(b.id), "in_use");
    expect(await alice.inv.beads.get(b.id)).not.toBeNull();
    expect(await env.IMAGES.head(key)).not.toBeNull();
  });

  it("an archived bead in a palette is blocked too", async () => {
    const b = await alice.inv.beads.create(cobalt());
    await designUsing(alice, [b.id]);
    await alice.inv.beads.setArchived(b.id, true);
    await expectCode(alice.inv.beads.remove(b.id), "in_use");
  });

  it("after the design is deleted, remove works (and the photo goes)", async () => {
    const key = await storeImage(alice.id, PNG.slice());
    const b = await withPhoto(await alice.inv.beads.create(cobalt()), key);
    const d = await designUsing(alice, [b.id]);
    await alice.inv.designs.remove(d.id);
    await alice.inv.beads.remove(b.id);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
    expect(await env.IMAGES.head(key)).toBeNull();
  });

  it("after the colour is removed and saved, remove works", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const d = await designUsing(alice, [b.id]);
    const rev = (await alice.inv.designs.revision(d.id))!;
    await alice.inv.designs.save(d.id, { revision: rev, cols: 2, rows: 1, grid: "..", mask: null, palette: [] } as never);
    await alice.inv.beads.remove(b.id);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
  });

  it("near miss: a design using bead X does not block deleting bead X' whose id starts with X's id", async () => {
    const x = await alice.inv.beads.create(cobalt());
    const xPrime = `${x.id}-2`;
    await env.DB.prepare("INSERT INTO bead (id, user_id, name, unit) VALUES (?, ?, ?, 'g')").bind(xPrime, alice.id, "X prime").run();
    await designUsing(alice, [x.id]);
    await alice.inv.beads.remove(xPrime);
    expect(await alice.inv.beads.get(xPrime)).toBeNull();
    await expectCode(alice.inv.beads.remove(x.id), "in_use"); // X itself is still blocked
  });

  it("near miss: a design using bead X' does not block deleting X (X's id is a prefix of X')", async () => {
    const x = await alice.inv.beads.create(cobalt());
    const xPrime = `${x.id}-2`;
    await env.DB.prepare("INSERT INTO bead (id, user_id, name, unit) VALUES (?, ?, ?, 'g')").bind(xPrime, alice.id, "X prime").run();
    await designUsing(alice, [xPrime]);
    await alice.inv.beads.remove(x.id);
    expect(await alice.inv.beads.get(x.id)).toBeNull();
  });

  it("near miss: a custom colour whose label equals the bead id does not block", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const d = await alice.inv.designs.create(loom());
    await alice.inv.designs.save(d.id, {
      revision: d.revision,
      cols: 2,
      rows: 1,
      grid: "0.",
      mask: null,
      palette: [{ kind: "custom", hex: "#ff0000", label: b.id, symbol: "A" }],
    } as never);
    await alice.inv.beads.remove(b.id);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
  });

  it("only the user's own designs count: Bob's design JSON with Alice's bead id does not block Alice's delete", async () => {
    const b = await alice.inv.beads.create(cobalt());
    const bobsDesign = await bob.inv.designs.create(loom());
    await writePalette(bobsDesign.id, [{ kind: "bead", beadId: b.id, symbol: "A", hex: "#112233", code: null, label: "x" }]);
    // The JSON really is there, under Bob (read straight from D1, not through a service).
    const row = await env.DB.prepare("SELECT user_id, palette FROM design WHERE id = ?")
      .bind(bobsDesign.id)
      .first<{ user_id: string; palette: string }>();
    expect(row).toMatchObject({ user_id: bob.id });
    expect(row!.palette).toContain(b.id);
    expect((await alice.inv.beads.usage(b.id)).count).toBe(0);
    await alice.inv.beads.remove(b.id);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
  });

  it("Bob cannot delete Alice's bead whether or not it is in use (not_found, never in_use)", async () => {
    const b = await alice.inv.beads.create(cobalt());
    await expectCode(bob.inv.beads.remove(b.id), "not_found");
    await designUsing(alice, [b.id]);
    await expectCode(bob.inv.beads.remove(b.id), "not_found");
    expect(await alice.inv.beads.get(b.id)).not.toBeNull();
  });

  it("an unused bead still deletes, and an unknown id is still not_found", async () => {
    const b = await alice.inv.beads.create(cobalt());
    await designUsing(alice, []);
    await alice.inv.beads.remove(b.id);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
    await expectCode(alice.inv.beads.remove("no-such-bead"), "not_found");
  });

  describe("usage", () => {
    it("count and up to 5 names, newest first", async () => {
      const b = await alice.inv.beads.create(cobalt());
      for (const n of ["d1", "d2", "d3", "d4", "d5", "d6"]) {
        await designUsing(alice, [b.id], n);
        await sleep(5);
      }
      expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 6, names: ["d6", "d5", "d4", "d3", "d2"] });
    });

    it("0 and no names for an unused bead", async () => {
      const b = await alice.inv.beads.create(cobalt());
      const other = await alice.inv.beads.create(cobalt({ manufacturerCode: "TR-08-9" }));
      await designUsing(alice, [other.id]);
      expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 0, names: [] });
    });

    it("near miss: a design using X' (id starts with X's id) does not count for X", async () => {
      const x = await alice.inv.beads.create(cobalt());
      const xPrime = `${x.id}-2`;
      await env.DB.prepare("INSERT INTO bead (id, user_id, name, unit) VALUES (?, ?, ?, 'g')").bind(xPrime, alice.id, "X prime").run();
      await designUsing(alice, [xPrime]);
      expect((await alice.inv.beads.usage(x.id)).count).toBe(0);
      expect((await alice.inv.beads.usage(xPrime)).count).toBe(1);
    });

    it("isolation: Bob's usage of Alice's bead counts only Bob's designs (0), and shows none of Alice's names", async () => {
      const b = await alice.inv.beads.create(cobalt());
      await designUsing(alice, [b.id], "Alice secret");
      expect(await bob.inv.beads.usage(b.id)).toEqual({ count: 0, names: [] });
    });
  });

  describe("a Bead used by a Colourway that is not current (spec #105)", () => {
    /** A save body of a 2 x 1 design: red in the Current colourway "Sea", `others` the Colourways that are not. */
    const seaAnd = (revision: string, others: unknown[] | null) =>
      ({
        revision,
        cols: 2,
        rows: 1,
        grid: "0.",
        mask: null,
        palette: [{ kind: "custom", hex: "#ff0000", label: "red", symbol: "A" }],
        colorwayName: "Sea",
        colorways: others,
      }) as never;
    const colorway = (name: string, beadId: string) => ({ name, palette: [{ kind: "bead", beadId }] });

    /** A design of `u` that names the bead in a Colourway "Earth" only. */
    async function designWithColorway(u: U, beadId: string, name = "Cuff") {
      const d = await u.inv.designs.create(loom({ name }));
      const { revision } = await u.inv.designs.save(d.id, seaAnd(d.revision, [colorway("Earth", beadId)]));
      return { id: d.id, revision };
    }

    it("spec #105 story 35: usage counts the Bead, and the delete dialog's list names the Design", async () => {
      const b = await alice.inv.beads.create(cobalt());
      await designWithColorway(alice, b.id, "Bracelet");
      expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 1, names: ["Bracelet"] });
    });

    it("spec #105 story 34: delete is refused in_use; the Bead and its R2 photo stay", async () => {
      const key = await storeImage(alice.id, PNG.slice());
      const b = await withPhoto(await alice.inv.beads.create(cobalt()), key);
      await designWithColorway(alice, b.id);
      await expectCode(alice.inv.beads.remove(b.id), "in_use");
      expect(await alice.inv.beads.get(b.id)).not.toBeNull();
      expect(await env.IMAGES.head(key)).not.toBeNull();
    });

    it("spec #105 story 35: a Design naming the Bead in its Current colourway and in two others is counted once", async () => {
      const b = await alice.inv.beads.create(cobalt());
      const d = await alice.inv.designs.create(loom({ name: "Everywhere" }));
      await alice.inv.designs.save(d.id, {
        revision: d.revision,
        cols: 2,
        rows: 1,
        grid: "0.",
        mask: null,
        palette: [beadRef(b.id, "A")],
        colorwayName: "Sea",
        colorways: [colorway("Earth", b.id), colorway("Dusk", b.id)],
      } as never);
      await sleep(5);
      await designWithColorway(alice, b.id, "Colourway only");
      expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 2, names: ["Colourway only", "Everywhere"] });
    });

    it("spec #105 story 34: once the Colourway is deleted and saved, delete works", async () => {
      const b = await alice.inv.beads.create(cobalt());
      const d = await designWithColorway(alice, b.id);
      await alice.inv.designs.save(d.id, seaAnd(d.revision, null));
      await alice.inv.beads.remove(b.id);
      expect(await alice.inv.beads.get(b.id)).toBeNull();
    });

    it("near miss: a Colourway using X' (id starts with X's id) does not count or block X", async () => {
      const x = await alice.inv.beads.create(cobalt());
      const xPrime = `${x.id}-2`;
      await env.DB.prepare("INSERT INTO bead (id, user_id, name, unit) VALUES (?, ?, ?, 'g')").bind(xPrime, alice.id, "X prime").run();
      await designWithColorway(alice, xPrime);
      expect(await alice.inv.beads.usage(x.id)).toEqual({ count: 0, names: [] });
      await alice.inv.beads.remove(x.id);
      expect(await alice.inv.beads.get(x.id)).toBeNull();
    });

    it("near miss: a Colourway named as the bead id, with a custom colour labelled so, does not count or block", async () => {
      const b = await alice.inv.beads.create(cobalt());
      const d = await alice.inv.designs.create(loom());
      await alice.inv.designs.save(d.id, seaAnd(d.revision, [{ name: b.id, palette: [{ kind: "custom", hex: "#00ff00", label: b.id }] }]));
      expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 0, names: [] });
      await alice.inv.beads.remove(b.id);
      expect(await alice.inv.beads.get(b.id)).toBeNull();
    });

    it("isolation: Bob's usage of Alice's bead is empty, and shows none of the Designs that name it in a Colourway", async () => {
      const b = await alice.inv.beads.create(cobalt());
      await designWithColorway(alice, b.id, "Alice secret");
      expect(await bob.inv.beads.usage(b.id)).toEqual({ count: 0, names: [] });
      await expectCode(bob.inv.beads.remove(b.id), "not_found");
    });

    it("isolation: Bob's Colourway JSON with Alice's bead id does not count, is not listed and does not block", async () => {
      const b = await alice.inv.beads.create(cobalt());
      const bobs = await bob.inv.designs.create(loom({ name: "Bob secret" }));
      // Straight into D1: the save refuses another user's Bead.
      const stored = [{ name: "Earth", palette: [{ kind: "bead", beadId: b.id, symbol: "A", hex: "#112233", code: null, label: "x" }] }];
      const written = await env.DB.prepare("UPDATE design SET colorways = ? WHERE id = ? AND user_id = ?")
        .bind(JSON.stringify(stored), bobs.id, bob.id)
        .run();
      expect(written.meta.changes).toBe(1);
      expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 0, names: [] });
      await alice.inv.beads.remove(b.id);
      expect(await alice.inv.beads.get(b.id)).toBeNull();
    });

    it("spec #105 story 34: a save that adds the Bead to a Colourway and its delete at once never leave one naming a deleted Bead (20 runs)", async () => {
      const d = await alice.inv.designs.create(loom());
      let { revision } = d;
      for (let run = 0; run < 20; run++) {
        const b = await alice.inv.beads.create(cobalt({ manufacturerCode: `RACE-${run}` }));
        // Both orders: the save reads before it writes, so a delete started with it (even runs) lands first, and a
        // delayed one (odd runs) lands after the save.
        const remove = () => alice.inv.beads.remove(b.id);
        await Promise.allSettled([
          alice.inv.designs.save(d.id, seaAnd(revision, [colorway("Earth", b.id)])),
          run % 2 === 0 ? remove() : sleep(5).then(remove),
        ]);
        const exists = (await alice.inv.beads.get(b.id)) !== null;
        const doc = (await alice.inv.designs.get(d.id))!;
        const named = (doc.colorways ?? []).some((c) => c.palette.some((p) => p.kind === "bead" && p.beadId === b.id));
        expect({ run, exists, named }).toEqual({ run, exists: named, named });
        // Drop the Colourway again, so the next run starts from a Design that names no Bead.
        ({ revision } = await alice.inv.designs.save(d.id, seaAnd(doc.revision, null)));
      }
    }, 60_000);
  });

  describe("getMany", () => {
    it("only the user's beads; unknown ids left out; with stock and geometry", async () => {
      const a1 = await alice.inv.beads.create(cobalt());
      const a2 = await alice.inv.beads.create(cobalt({ manufacturerCode: "TR-08-9" }));
      const bobs = await bob.inv.beads.create(cobalt());
      await alice.inv.beads.addToStock(a1.id, { quantity: 5 });
      const got = await alice.inv.beads.getMany([a1.id, a2.id, bobs.id, "no-such-bead"]);
      expect(got.map((b) => b.id).sort()).toEqual([a1.id, a2.id].sort());
      const one = got.find((b) => b.id === a1.id)!;
      expect(one.stock).toMatchObject({ quantity: 5 });
      expect(one.geometry.diameterMm).not.toBeNull();
      expect(got.find((b) => b.id === a2.id)!.stock).toBeNull();
    });

    it("Bob asking for Alice's ids gets nothing", async () => {
      const a1 = await alice.inv.beads.create(cobalt());
      expect(await bob.inv.beads.getMany([a1.id])).toEqual([]);
    });

    it("an empty list gives an empty result", async () => {
      expect(await alice.inv.beads.getMany([])).toEqual([]);
    });

    it("62 ids in one call works (63 bound parameters, under D1's 100)", async () => {
      const ids: string[] = [];
      for (let i = 0; i < 62; i++) ids.push((await alice.inv.beads.create(cobalt({ manufacturerCode: `TR-${i}` }))).id);
      const got = await alice.inv.beads.getMany(ids);
      expect(got).toHaveLength(62);
      expect(new Set(got.map((b) => b.id))).toEqual(new Set(ids));
    });

    it("near miss: a prefix of an owned id is not a match", async () => {
      const a1 = await alice.inv.beads.create(cobalt());
      expect(await alice.inv.beads.getMany([a1.id.slice(0, 8)])).toEqual([]);
    });
  });
});
