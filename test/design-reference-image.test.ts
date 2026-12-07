/**
 * Reference image (spec #60 decisions U1, U3, 10, 11; ticket #61; ADR 0005), seam E. D1 + R2 integration: the objects
 * are checked in the bucket, so "deleted" means gone and "kept" means still readable. Every test that writes user
 * data has a second user who must not see or change the first user's rows. The image store is faked only to make
 * R2 fail.
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { design as designTable, user } from "~/server/db/schema";
import { ImageError, images } from "~/server/images";
import { inventory } from "~/server/inventory";

const db = createDb(env.DB);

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

const loomInput = designCreateSchema.parse({ name: "Loom cuff", stitch: "loom", bead: "round-11", cols: 10, rows: 50, claspMm: "10" });

/** The first placement the editor sends: fitted and centred, in layout millimetres. */
const placement = { x: 1.5, y: 0, scale: 0.02 };

/** The R2 keys of one user's images. */
const keysOf = async (userId: string) => (await env.IMAGES.list({ prefix: `users/${userId}/` })).objects.map((o) => o.key);

/** The key behind the URL the editor is given. */
async function keyOf(u: U, designId: string) {
  const url = (await u.inv.designs.get(designId))?.referenceImage?.url;
  if (!url) throw new Error("no reference image");
  return url.replace("/images/", "");
}

let alice: U;
let bob: U;

beforeEach(async () => {
  [alice, bob] = await Promise.all([makeUser("alice"), makeUser("bob")]);
});

describe("setting a Reference image", () => {
  it("decision U1: stores the image and gives the editor its URL and first placement, 60 % opaque and unlocked", async () => {
    const d = await alice.inv.designs.create(loomInput);

    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);

    const [key] = await keysOf(alice.id);
    expect((await alice.inv.designs.get(d.id))?.referenceImage).toEqual({
      url: `/images/${key}`,
      x: 1.5,
      y: 0,
      scale: 0.02,
      opacity: 0.6,
      locked: false,
    });
  });

  it("decision U3: replacing it deletes the old object and keeps only the new one", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    const first = await keyOf(alice, d.id);

    await alice.inv.designs.setReferenceImage(d.id, PNG, { x: 0, y: 3, scale: 0.5 });

    const second = await keyOf(alice, d.id);
    expect(second).not.toBe(first);
    expect(await keysOf(alice.id)).toEqual([second]);
    expect((await alice.inv.designs.get(d.id))?.referenceImage).toMatchObject({ x: 0, y: 3, scale: 0.5 });
  });

  it("decision U3: of two sets at the same time, one object survives and the design names it", async () => {
    const d = await alice.inv.designs.create(loomInput);

    await Promise.all([
      alice.inv.designs.setReferenceImage(d.id, PNG, placement),
      alice.inv.designs.setReferenceImage(d.id, PNG, { ...placement, x: 9 }),
    ]);

    expect(await keysOf(alice.id)).toEqual([await keyOf(alice, d.id)]);
  });

  it("decision 12: a first placement past the limits is clamped to them, however far past", async () => {
    const d = await alice.inv.designs.create(loomInput);

    await alice.inv.designs.setReferenceImage(d.id, PNG, { x: 2e9, y: -2e9, scale: 2e9 });

    expect((await alice.inv.designs.get(d.id))?.referenceImage).toMatchObject({ x: 10_000, y: -10_000, scale: 1_000 });
  });

  it("decision U3: removing it clears the design and deletes the object", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);

    await alice.inv.designs.removeReferenceImage(d.id);

    expect((await alice.inv.designs.get(d.id))?.referenceImage).toBeNull();
    expect(await keysOf(alice.id)).toEqual([]);
  });
});

describe("deleting a design with a Reference image", () => {
  it("decision U3: deletes the design's object, and no other design's", async () => {
    const [d, other] = [await alice.inv.designs.create(loomInput), await alice.inv.designs.create(loomInput)];
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    await alice.inv.designs.setReferenceImage(other.id, PNG, placement);
    const kept = await keyOf(alice, other.id);

    await alice.inv.designs.remove(d.id);

    expect(await keysOf(alice.id)).toEqual([kept]);
  });
});

describe("duplicating a design with a Reference image", () => {
  it("decision U3: the copy gets its own object at a new key, placed alike; the original keeps its own", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    const original = await keyOf(alice, d.id);

    const copy = await alice.inv.designs.duplicate(d.id, "Copy");

    const copied = await keyOf(alice, copy.id);
    expect(copied).not.toBe(original);
    expect(await keyOf(alice, d.id)).toBe(original);
    expect((await keysOf(alice.id)).sort()).toEqual([original, copied].sort());
    expect(new Uint8Array(await (await env.IMAGES.get(copied))!.arrayBuffer())).toEqual(PNG);
    expect((await alice.inv.designs.get(copy.id))?.referenceImage).toMatchObject({ ...placement, opacity: 0.6, locked: false });

    await alice.inv.designs.remove(copy.id);
    expect(await keysOf(alice.id)).toEqual([original]);
  });

  it("decision U3: a design whose object is gone from storage duplicates without a Reference image", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    await env.IMAGES.delete(await keyOf(alice, d.id));

    const copy = await alice.inv.designs.duplicate(d.id, "Copy");

    expect((await alice.inv.designs.get(copy.id))?.referenceImage).toBeNull();
  });

  it("decision U3: a duplicate that is refused leaves no copied object behind", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    const original = await keyOf(alice, d.id);
    // The palette names a bead that does not exist, so the insert writes no row.
    await db
      .update(designTable)
      .set({ palette: [{ kind: "bead", beadId: "gone", symbol: "A", hex: "#000000", code: null, label: "Gone" }] })
      .where(eq(designTable.id, d.id));

    await expect(alice.inv.designs.duplicate(d.id, "Copy")).rejects.toMatchObject({ code: "invalid" });

    expect(await keysOf(alice.id)).toEqual([original]);
  });
});

describe("what a Reference image does not change", () => {
  it("decision 10: setting and removing it leaves the revision and the modified time alone", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await new Promise((r) => setTimeout(r, 5));

    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ revision: d.revision, updatedAt: d.updatedAt });

    await alice.inv.designs.removeReferenceImage(d.id);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ revision: d.revision, updatedAt: d.updatedAt });
  });

  it("decision 11: the Design file leaves it out", async () => {
    const d = await alice.inv.designs.create(loomInput);
    const before = await alice.inv.designs.exportDesign(d.id);

    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);

    expect(await alice.inv.designs.exportDesign(d.id)).toEqual(before);
  });
});

describe("the design list", () => {
  it("decision U3: says which designs have a Reference image, for the delete dialog, and carries no key", async () => {
    const [d, bare] = [await alice.inv.designs.create(loomInput), await alice.inv.designs.create(loomInput)];
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);

    const { designs } = await alice.inv.designs.list({ limit: 24, offset: 0 });

    expect(designs.find((x) => x.id === d.id)?.hasReferenceImage).toBe(true);
    expect(designs.find((x) => x.id === bare.id)?.hasReferenceImage).toBe(false);
    expect(JSON.stringify(designs)).not.toContain("users/");
  });
});

describe("placing a Reference image", () => {
  /** The picture dragged, enlarged, faded and locked. */
  const moved = { x: -4.25, y: 12.5, scale: 0.05, opacity: 0.35, locked: true };

  async function withImage() {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    return d;
  }

  it("decision 10, 12: place, scale, opacity and lock are stored, over the same picture", async () => {
    const d = await withImage();
    const key = await keyOf(alice, d.id);

    await alice.inv.designs.placeReferenceImage(d.id, moved);

    expect((await alice.inv.designs.get(d.id))?.referenceImage).toEqual({ url: `/images/${key}`, ...moved });
    expect(await keysOf(alice.id)).toEqual([key]);
  });

  const stored = async (id: string) => (await alice.inv.designs.get(id))?.referenceImage;

  it("decision 12: values on the limits are kept as they are", async () => {
    const d = await withImage();

    for (const edge of [
      { x: -10_000, y: 10_000, scale: 0.0001, opacity: 0, locked: false },
      { x: 10_000, y: -10_000, scale: 1_000, opacity: 1, locked: true },
    ]) {
      await alice.inv.designs.placeReferenceImage(d.id, edge);
      expect(await stored(d.id)).toMatchObject(edge);
    }
  });

  it("decision 12: values past the limits are clamped to them", async () => {
    const d = await withImage();

    await alice.inv.designs.placeReferenceImage(d.id, { x: -10_001, y: 10_001, scale: 0, opacity: -0.01, locked: false });
    expect(await stored(d.id)).toMatchObject({ x: -10_000, y: 10_000, scale: 0.0001, opacity: 0 });

    await alice.inv.designs.placeReferenceImage(d.id, { x: 1e9, y: -1e9, scale: 1_001, opacity: 1.01, locked: false });
    expect(await stored(d.id)).toMatchObject({ x: 10_000, y: -10_000, scale: 1_000, opacity: 1 });
  });

  it("decision 10: saving it leaves the revision and the modified time alone, and the last write wins", async () => {
    const d = await withImage();
    await new Promise((r) => setTimeout(r, 5));

    await alice.inv.designs.placeReferenceImage(d.id, moved);
    await alice.inv.designs.placeReferenceImage(d.id, { ...moved, x: 1, locked: false });

    expect(await alice.inv.designs.get(d.id)).toMatchObject({ revision: d.revision, updatedAt: d.updatedAt });
    expect(await stored(d.id)).toMatchObject({ ...moved, x: 1, locked: false });
  });

  it("decision 12: what is not a finite number or a yes or no is refused, and nothing changes", async () => {
    const d = await withImage();
    const before = await stored(d.id);

    for (const bad of [{ x: Number.NaN }, { y: Number.POSITIVE_INFINITY }, { scale: "2" }, { opacity: null }, { locked: "false" }]) {
      const input = { ...moved, ...bad } as typeof moved;
      await expect(alice.inv.designs.placeReferenceImage(d.id, input)).rejects.toMatchObject({ code: "invalid" });
    }

    expect(await stored(d.id)).toEqual(before);
  });

  it("decision U1: a key or URL sent with the settings is ignored", async () => {
    const d = await withImage();
    const key = await keyOf(alice, d.id);

    const input = { ...moved, key: `users/${bob.id}/theirs`, url: "/images/theirs" };
    await alice.inv.designs.placeReferenceImage(d.id, input);

    expect(await keyOf(alice, d.id)).toBe(key);
  });

  it("decision U3, story 70: another user's design is not found, and nothing changes", async () => {
    const d = await withImage();
    const before = await stored(d.id);

    await expect(bob.inv.designs.placeReferenceImage(d.id, moved)).rejects.toMatchObject({ code: "not_found" });

    expect(await stored(d.id)).toEqual(before);
  });

  it("decision U1: a design with no Reference image is not found, and gains none", async () => {
    const d = await alice.inv.designs.create(loomInput);

    await expect(alice.inv.designs.placeReferenceImage(d.id, moved)).rejects.toMatchObject({ code: "not_found" });

    expect(await stored(d.id)).toBeNull();
  });

  it("decision U3: a duplicate gets the saved place, opacity and lock", async () => {
    const d = await withImage();
    await alice.inv.designs.placeReferenceImage(d.id, moved);

    const copy = await alice.inv.designs.duplicate(d.id, "Copy");

    expect((await alice.inv.designs.get(copy.id))?.referenceImage).toMatchObject(moved);
  });
});

describe("whose Reference image", () => {
  it("decision U3: another user can neither set, replace nor remove it, and nothing is stored for them", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    const key = await keyOf(alice, d.id);

    await expect(bob.inv.designs.setReferenceImage(d.id, PNG, placement)).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.inv.designs.removeReferenceImage(d.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.inv.designs.remove(d.id)).rejects.toMatchObject({ code: "not_found" });

    expect(await keyOf(alice, d.id)).toBe(key);
    expect(await keysOf(alice.id)).toEqual([key]);
    expect(await keysOf(bob.id)).toEqual([]);
    expect(await bob.inv.designs.get(d.id)).toBeNull();
  });

  it("decision U1: a key sent with the placement is ignored", async () => {
    const [theirs, mine] = [await bob.inv.designs.create(loomInput), await alice.inv.designs.create(loomInput)];
    await bob.inv.designs.setReferenceImage(theirs.id, PNG, placement);
    const foreign = await keyOf(bob, theirs.id);

    await alice.inv.designs.setReferenceImage(mine.id, PNG, { ...placement, key: foreign, opacity: 1 } as typeof placement);

    expect(await keyOf(alice, mine.id)).toMatch(new RegExp(`^users/${alice.id}/`));
    expect((await alice.inv.designs.get(mine.id))?.referenceImage?.opacity).toBe(0.6);
  });
});

describe("a Reference image that cannot be stored or deleted", () => {
  it("decision 19: bytes that are no image, or too big, are refused and the old image stays", async () => {
    const d = await alice.inv.designs.create(loomInput);
    await alice.inv.designs.setReferenceImage(d.id, PNG, placement);
    const key = await keyOf(alice, d.id);
    const tooBig = new Uint8Array(5 * 1024 * 1024 + 1);
    tooBig.set(PNG);

    await expect(alice.inv.designs.setReferenceImage(d.id, new TextEncoder().encode("<svg/>"), placement)).rejects.toThrow(ImageError);
    await expect(alice.inv.designs.setReferenceImage(d.id, tooBig, placement)).rejects.toThrow(ImageError);

    expect(await keysOf(alice.id)).toEqual([key]);
    expect(await keyOf(alice, d.id)).toBe(key);
  });

  it("decision U1: a placement that is not a finite position and a positive scale is refused before anything is stored", async () => {
    const d = await alice.inv.designs.create(loomInput);

    for (const bad of [{ scale: 0 }, { scale: -1 }, { x: Number.NaN }, { y: Number.POSITIVE_INFINITY }]) {
      await expect(alice.inv.designs.setReferenceImage(d.id, PNG, { ...placement, ...bad })).rejects.toMatchObject({ code: "invalid" });
    }

    expect(await keysOf(alice.id)).toEqual([]);
  });

  it("decision U3: a design deleted while its image uploads leaves no object behind", async () => {
    const d = await alice.inv.designs.create(loomInput);
    const real = images(alice.id);
    const racing = inventory(db, alice.id, {
      images: {
        ...real,
        store: async (bytes) => {
          const key = await real.store(bytes);
          await alice.inv.designs.remove(d.id);
          return key;
        },
      },
    });

    await expect(racing.designs.setReferenceImage(d.id, PNG, placement)).rejects.toMatchObject({ code: "not_found" });

    expect(await keysOf(alice.id)).toEqual([]);
  });

  it("decision U3: when the old object cannot be deleted, the change still holds", async () => {
    const failing = inventory(db, alice.id, {
      images: { ...images(alice.id), delete: () => Promise.reject(new Error("R2 is down")) },
    });
    const d = await failing.designs.create(loomInput);
    await failing.designs.setReferenceImage(d.id, PNG, placement);

    await failing.designs.setReferenceImage(d.id, PNG, placement);
    await failing.designs.removeReferenceImage(d.id);
    expect((await failing.designs.get(d.id))?.referenceImage).toBeNull();

    await failing.designs.setReferenceImage(d.id, PNG, placement);
    await failing.designs.remove(d.id);
    expect(await failing.designs.get(d.id)).toBeNull();
  });
});
