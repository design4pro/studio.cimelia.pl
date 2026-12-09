/**
 * The preview popover of a Palette row (issue #149): the read-side facts of a Bead that `designs.get` hands the editor,
 * through the design service on D1. Nothing here is saved in the Design file (`export` is covered at the end).
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead as beadTable, design as designTable, user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` });
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const FACTS = {
  name: "Matte Cobalt AB",
  brand: "TOHO",
  manufacturerCode: "TR-11-8F",
  sizeLabel: "11/0",
  shape: "cylinder",
  finish: "ab",
  colorFamily: "blue",
  colorHex: "#1a2b3c",
  beadsPerGram: 190,
  supplier: "Royal Stone",
  price: 12.5,
  currency: "PLN",
  sourceUrl: "https://royal-stone.pl/toho-tr-11-8f",
  notes: "Hand wash only",
} as const;

async function newBead(u: U, extra: Record<string, unknown> = {}) {
  const b = await u.inv.beads.create({ ...FACTS, manufacturerCode: `TR-${crypto.randomUUID().slice(0, 8)}`, ...extra });
  // The photo is set by an upload; the key is all the read side carries.
  await db
    .update(beadTable)
    .set({ imageKey: `${u.id}/cobalt.jpg` })
    .where(eq(beadTable.id, b.id));
  return b;
}

/** A 2 x 1 design with the Bead as colour A and a custom colour as B. */
async function designWith(u: U, beadId: string) {
  const d = await u.inv.designs.create(designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 2, rows: 1 }));
  await u.inv.designs.save(d.id, {
    revision: d.revision,
    cols: 2,
    rows: 1,
    grid: "01",
    mask: null,
    palette: [
      { kind: "bead", beadId, symbol: "A" },
      { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
    ],
  } as never);
  return d;
}

describe("designs.get: the facts a Palette row's preview shows", () => {
  it("the Bead carries its photo key, brand, finish, colour family, shape, supplier, price, notes and shop link", async () => {
    const mine = await newBead(alice);
    const d = await designWith(alice, mine.id);

    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.palette[0].bead).toMatchObject({
      id: mine.id,
      imageKey: `${alice.id}/cobalt.jpg`,
      brand: "TOHO",
      finish: "ab",
      colorFamily: "blue",
      shape: "cylinder",
      supplier: "Royal Stone",
      price: 12.5,
      currency: "PLN",
      sourceUrl: "https://royal-stone.pl/toho-tr-11-8f",
      notes: "Hand wash only",
      sizeLabel: "11/0",
      geometry: expect.objectContaining({ beadsPerGram: 190 }),
    });
  });

  it("a Bead without those facts reads them as null, and a custom colour has no Bead at all", async () => {
    const bare = await alice.inv.beads.create({ name: "Plain", sizeLabel: "11/0" });
    const d = await designWith(alice, bare.id);

    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.palette[0].bead).toMatchObject({
      imageKey: null,
      brand: null,
      finish: null,
      colorFamily: null,
      shape: null,
      supplier: null,
      price: null,
      sourceUrl: null,
      notes: null,
    });
    expect(doc.palette[1].bead).toBeNull();
  });

  it("the other Colourways carry the same facts", async () => {
    const mine = await newBead(alice);
    const d = await designWith(alice, mine.id);
    const saved = (await alice.inv.designs.get(d.id))!;
    await alice.inv.designs.save(d.id, {
      revision: saved.revision,
      cols: 2,
      rows: 1,
      grid: "01",
      mask: null,
      palette: [
        { kind: "bead", beadId: mine.id, symbol: "A" },
        { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
      ],
      colorwayName: "Sea",
      colorways: [
        {
          name: "Earth",
          palette: [
            { kind: "bead", beadId: mine.id },
            { kind: "custom", hex: "#111111", label: "Dark" },
          ],
        },
      ],
    } as never);

    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.colorways![0].palette[0].bead).toMatchObject({ imageKey: `${alice.id}/cobalt.jpg`, brand: "TOHO", notes: "Hand wash only" });
  });

  it("another user's Bead never leaks: a Palette that names it shows no Bead and none of its facts", async () => {
    const mine = await newBead(alice);
    const bobs = await newBead(bob, { name: "Bob's secret", notes: "Bob's private note", supplier: "Bob's supplier" });
    const d = await designWith(alice, mine.id);
    // The save refuses a foreign Bead, so the row is written straight, as a bad import or an old bug could leave it.
    await db
      .update(designTable)
      .set({ palette: [{ kind: "bead", beadId: bobs.id, symbol: "A", hex: "#000000", code: null, label: "Stored copy" }] })
      .where(eq(designTable.id, d.id));

    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.palette[0].bead).toBeNull();
    const text = JSON.stringify(doc);
    expect(text).not.toContain("Bob's private note");
    expect(text).not.toContain("Bob's supplier");
    expect(text).not.toContain(`${bob.id}/cobalt.jpg`);
  });

  it("a shop link that is not http or https is dropped, so it never reaches an href", async () => {
    const mine = await newBead(alice);
    // Written straight: the schema refuses it, a bad row from before the schema or an import could still hold it.
    await db.update(beadTable).set({ sourceUrl: "javascript:alert(1)" }).where(eq(beadTable.id, mine.id));
    const d = await designWith(alice, mine.id);

    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.palette[0].bead!.sourceUrl).toBeNull();
  });

  it("near miss: an http link and an https link are kept", async () => {
    const plain = await newBead(alice, { sourceUrl: "http://shop.example/p/1" });
    const d = await designWith(alice, plain.id);

    expect((await alice.inv.designs.get(d.id))!.palette[0].bead!.sourceUrl).toBe("http://shop.example/p/1");
  });

  it("the saved Design file does not change: the export holds no photo key, notes or price", async () => {
    const mine = await newBead(alice);
    const d = await designWith(alice, mine.id);

    const file = JSON.stringify(await alice.inv.designs.exportDesign(d.id));

    expect(file).not.toContain("cobalt.jpg");
    expect(file).not.toContain("Hand wash only");
    expect(file).not.toContain("Royal Stone");
  });
});
