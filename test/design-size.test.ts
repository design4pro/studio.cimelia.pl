/**
 * The Design size cap (ADR 0009, issue #119): one Design holds at most 256 KiB of stored grid, mask, Palette,
 * Colourways, preview, Progress and Reference image, measured as written. Seam: the design service on D1
 * (`inventory(db, userId).designs`), plus `designService` with a smaller cap where the real cap cannot be reached
 * through the schemas (`create` and `importDesign` hold one Palette of at most 62 entries).
 * ADR 0009 has no numbered decisions; each test names the decision it covers after "ADR 0009".
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { RouterContextProvider } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { sendResultOf } from "~/lib/designer/save-queue";
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead as beadTable, design as designTable, user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { sessionContext } from "~/server/session";
import { designService, designSize, MAX_DESIGN_BYTES } from "~/server/inventory/designs";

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

const newBead = (u: U, extra: Record<string, unknown> = {}) =>
  u.inv.beads.create({
    name: "Toho Round 11/0 Cobalt",
    sizeLabel: "11/0",
    colorHex: "#1a2b3c",
    manufacturerCode: `TR-${crypto.randomUUID().slice(0, 8)}`,
    ...extra,
  });

/** A palette entry as a save names it for a Colourway that is not current: no symbol. */
const bead = (beadId: string) => ({ kind: "bead" as const, beadId });
const lettered = (...entries: object[]) => entries.map((entry, i) => ({ ...entry, symbol: SYMBOLS[i] }));

/** 150 x 200 = 30 000 cells, the most a Design holds, every colour of a 62-colour Palette used. */
const COLS = 150;
const ROWS = 200;
const FULL_GRID = Array.from({ length: COLS * ROWS }, (_, i) => GRID_ALPHABET[i % 62]).join("");

const newBig = (u: U) =>
  u.inv.designs.create(designCreateSchema.parse({ name: "Big", stitch: "loom", bead: "round-11", cols: COLS, rows: ROWS }));

/** A save body of the big design: `colourways` Colourways in all, every Palette 62 entries naming `beadId`. */
function bigBody(d: { revision: string }, beadId: string, colourways: number) {
  const entries = Array.from({ length: 62 }, () => bead(beadId));
  return {
    revision: d.revision,
    cols: COLS,
    rows: ROWS,
    grid: FULL_GRID,
    mask: null,
    palette: lettered(...entries),
    colorwayName: "Colourway 1",
    colorways: Array.from({ length: colourways - 1 }, (_, i) => ({ name: `Colourway ${i + 2}`, palette: entries })),
  } as never;
}

/** 200 characters of 3 bytes each in UTF-8: the widest a Bead name can be. */
const WIDE_NAME = "字".repeat(200);

describe("designSize: the UTF-8 bytes of the stored fields, as written", () => {
  const preview = { cols: 1, rows: 1, cells: "0", colors: [] };
  const base = { grid: "01", mask: "Ab", palette: [], colorways: null, preview, trackerState: null, referenceImage: null };

  it("ADR 0009 Design size: counts grid, mask and the JSON of each column, and a null column as nothing", () => {
    // 2 (grid) + 2 (mask) + 2 ("[]") + 43 (the preview JSON, counted by hand).
    expect(designSize(base)).toBe(49);
    expect(designSize({ ...base, mask: null })).toBe(47);
  });

  it("ADR 0009 Design size: Progress, Reference image and Colourways count too", () => {
    expect(designSize({ ...base, trackerState: { a: 1 } })).toBe(49 + 7);
    expect(designSize({ ...base, colorways: [] })).toBe(49 + 2);
    expect(designSize({ ...base, referenceImage: { key: "k", x: 0, y: 0, scale: 1, opacity: 1, locked: false } })).toBe(49 + 60);
  });

  it("ADR 0009 Design size: bytes, not characters: 3 bytes for a CJK character, 4 for an emoji, 6 for a lone surrogate", () => {
    const entry = (label: string) => [{ kind: "custom", symbol: "A", hex: "#ff0000", label }] as never;
    // `[{"kind":"custom","symbol":"A","hex":"#ff0000","label":""}]` is 59 bytes without the label text.
    expect(designSize({ ...base, palette: entry("") })).toBe(47 + 59);
    expect(designSize({ ...base, palette: entry("x") })).toBe(47 + 59 + 1);
    expect(designSize({ ...base, palette: entry("字") })).toBe(47 + 59 + 3);
    expect(designSize({ ...base, palette: entry("😀") })).toBe(47 + 59 + 4);
    expect(designSize({ ...base, palette: entry("\ud800") })).toBe(47 + 59 + 6);
  });
});

describe("save over the cap", () => {
  it("ADR 0009 cap: ten Colourways of 62 entries that copy a 200-character 3-byte Bead name are refused as too_large and nothing changes", async () => {
    const wide = await newBead(alice, { name: WIDE_NAME });
    const d = await newBig(alice);

    await expect(alice.inv.designs.save(d.id, bigBody(d, wide.id, 10))).rejects.toMatchObject({ code: "too_large" });

    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc).toMatchObject({ revision: d.revision, palette: [], colorways: null });
  });

  it("ADR 0009 cap: near miss, the same Palettes with an ordinary Bead name are saved, at full grid size", async () => {
    const ordinary = await newBead(alice, { name: "Toho Round 11/0 Transparent Cobalt", manufacturerCode: "TR-08-8", brand: "TOHO" });
    const d = await newBig(alice);

    const { revision } = await alice.inv.designs.save(d.id, bigBody(d, ordinary.id, 10));

    expect(revision).not.toBe(d.revision);
    expect((await alice.inv.designs.get(d.id))!.colorways).toHaveLength(9);
  });

  it("ADR 0009 cap: fewer Colourways of the wide-named Bead fit, so the cap is on the bytes, not on the Colourway count", async () => {
    const wide = await newBead(alice, { name: WIDE_NAME });
    const d = await newBig(alice);

    // One Palette of 62 entries is about 62 * 700 + 35 000 bytes: well under the cap.
    await expect(alice.inv.designs.save(d.id, bigBody(d, wide.id, 1))).resolves.toBeTruthy();
  });

  it("ADR 0009 cap: another user's Design is never measured or touched (user B gets not_found, not too_large)", async () => {
    const wide = await newBead(bob, { name: WIDE_NAME });
    const d = await newBig(alice);

    await expect(bob.inv.designs.save(d.id, bigBody(d, wide.id, 10))).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("the cap at its boundary (create)", () => {
  // An empty 2 x 1 design: grid ".." (2) + palette "[]" (2) + preview {"cols":2,"rows":1,"cells":"..","colors":[]} (44).
  const input = designCreateSchema.parse({ name: "Tiny", stitch: "loom", bead: "round-11", cols: 2, rows: 1 });

  it("ADR 0009 cap: a create of exactly the cap is written", async () => {
    await expect(designService(db, alice.id, { maxDesignBytes: 48 }).create(input)).resolves.toBeTruthy();
  });

  it("ADR 0009 cap: a create one byte over the cap is refused as too_large and writes nothing", async () => {
    await expect(designService(db, alice.id, { maxDesignBytes: 47 }).create(input)).rejects.toMatchObject({ code: "too_large" });

    expect((await alice.inv.designs.list({})).total).toBe(0);
  });

  it("ADR 0009 cap: the cap is MAX_DESIGN_BYTES, 256 KiB", () => {
    expect(MAX_DESIGN_BYTES).toBe(262_144);
  });
});

// Progress and the Reference image are written by their own methods (`saveTracker`, `setReferenceImage`,
// `placeReferenceImage`), which do not run the check of the cap: what they store has a bound of its own, far under it.
describe("the routes answer 413", () => {
  const sessionFor = (userId: string) => {
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    return context;
  };

  it("ADR 0009 413: the save route answers 413 { error: too_large, field: design }, which the editor's save queue reads as too large, not a conflict", async () => {
    const wide = await newBead(alice, { name: WIDE_NAME });
    const d = await newBig(alice);
    const { action } = await import("~/routes/design-save");

    const res = (await action({
      request: new Request(`http://localhost/designs/${d.id}/save`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(bigBody(d, wide.id, 10)),
      }),
      params: { id: d.id },
      context: sessionFor(alice.id),
    } as never)) as Response;

    expect(res.status).toBe(413);
    expect(await sendResultOf(res.clone())).toEqual({ ok: false, reason: "tooLarge" });
    expect(await res.json()).toEqual({ error: "too_large", field: "design" });
  }, 30_000);

  it("ADR 0009 413: the design list's duplicate answers 413 { error: too_large } for a Design over the cap", async () => {
    const old = designService(db, alice.id, { maxDesignBytes: 2_000_000 });
    const wide = await newBead(alice, { name: WIDE_NAME });
    const d = await newBig(alice);
    await old.save(d.id, bigBody(d, wide.id, 10));
    const { action } = await import("~/routes/designs");
    const form = new FormData();
    form.set("intent", "duplicate");
    form.set("id", d.id);
    form.set("name", "Copy");

    const out = (await action({
      request: new Request("http://localhost/designs", { method: "POST", body: form }),
      params: {},
      context: sessionFor(alice.id),
    } as never)) as { init: { status: number }; data: unknown };

    expect(out.init.status).toBe(413);
    expect(out.data).toEqual({ error: "too_large", field: "design" });
  }, 30_000);
});

describe("Progress and Reference image: documents too small to push a Design over the cap", () => {
  const empty = { grid: "", mask: null, palette: [], colorways: null, preview: null as never };

  it("ADR 0009 Progress: the stored Progress of the tallest design is under 1 KiB (its Done lines are a mask of at most 2 000 Lines)", async () => {
    const d = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Tall", stitch: "loom", bead: "round-11", cols: 30, rows: 1000 }),
    );
    await alice.inv.designs.saveTracker(d.id, {
      line: 999,
      bead: 29,
      done: `${"_".repeat(166)}A`,
      rotate: 270,
      flip: "v",
      autoTurn: true,
      view: "split",
    });
    const [row] = await db.select().from(designTable).where(eq(designTable.id, d.id));

    const bytes = designSize({ ...empty, trackerState: row.trackerState, referenceImage: null }) - 2;

    expect(row.trackerState).not.toBeNull();
    expect(bytes).toBeGreaterThan(150);
    expect(bytes).toBeLessThan(1024);
  });

  it("ADR 0009 Reference image: the stored document, with the longest numbers its ranges allow, is under 1 KiB", () => {
    const key = `users/${"u".repeat(64)}/${crypto.randomUUID()}.webp`;
    // 17 significant digits, the most a number prints with.
    const stored = { key, x: -9999.12345678901, y: 9999.12345678901, scale: 0.12345678901234, opacity: 0.12345678901234, locked: false };

    expect(designSize({ ...empty, trackerState: null, referenceImage: stored }) - 2).toBeLessThan(1024);
  });
});

describe("duplicate", () => {
  async function bigDesign(u: U, colourways: number, maxDesignBytes?: number) {
    const wide = await newBead(u, { name: WIDE_NAME });
    const d = await newBig(u);
    await designService(db, u.id, maxDesignBytes ? { maxDesignBytes } : {}).save(d.id, bigBody(d, wide.id, colourways));
    return d;
  }

  it("ADR 0009 cap: a Design over the cap (an old row) is not copied, since the copy is a new row that may not be over it", async () => {
    const old = await bigDesign(alice, 10, 2_000_000);

    await expect(alice.inv.designs.duplicate(old.id, "Copy")).rejects.toMatchObject({ code: "too_large" });

    expect((await alice.inv.designs.list({})).total).toBe(1);
  });

  it("ADR 0009 cap: near miss, a Design under the cap is copied, with its Colourways", async () => {
    const small = await bigDesign(alice, 4);

    const copy = await alice.inv.designs.duplicate(small.id, "Copy");

    expect((await alice.inv.designs.get(copy.id))!.colorways).toHaveLength(3);
  });

  it("ADR 0009 cap: the copy of a Design is measured without its Progress, which a copy does not take", async () => {
    // 2 x 1 design: size 48 (see "the cap at its boundary"); a Progress of 20 bytes makes the source 68.
    const tiny = await designService(db, alice.id, { maxDesignBytes: 48 }).create(
      designCreateSchema.parse({ name: "Tiny", stitch: "loom", bead: "round-11", cols: 2, rows: 1 }),
    );
    await db
      .update(designTable)
      .set({ trackerState: { padding: "xxxxxxxxxx" } })
      .where(eq(designTable.id, tiny.id));

    const copy = await designService(db, alice.id, { maxDesignBytes: 48 }).duplicate(tiny.id, "Copy");

    expect(copy.trackerState).toBeNull();
  });

  it("ADR 0009 cap: another user's Design is not found, not measured", async () => {
    const mine = await bigDesign(alice, 10, 2_000_000);

    await expect(bob.inv.designs.duplicate(mine.id, "Copy")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("importDesign", () => {
  /** A Design file whose 62 colours are all `beadColour` (a Bead of the user's, by brand and code) or all custom. */
  function fileOf(kind: "bead" | "custom") {
    return {
      format: "cimelia-design",
      version: 1,
      name: "Imported",
      stitch: "loom",
      bead: "round-11",
      cols: 4,
      rows: 3,
      grid: "01.01.01.01.",
      mask: null,
      palette: Array.from({ length: 62 }, (_, i) =>
        kind === "bead"
          ? { kind, symbol: SYMBOLS[i], hex: "#123456", label: "From the file", brand: "TOHO", code: "TR-1" }
          : { kind, symbol: SYMBOLS[i], hex: "#123456", label: "From the file" },
      ),
      wrist: null,
      ease: null,
      clasp: null,
      cord: null,
      collection: null,
    };
  }
  // 62 colours that each copy a 600-byte name are about 43 000 bytes in the Palette: over a cap of 30 000.
  const SMALL_CAP = { maxDesignBytes: 30_000 };

  it("ADR 0009 cap: a file whose colours match a Bead with a wide name is refused as too_large and writes nothing", async () => {
    await newBead(alice, { name: WIDE_NAME, brand: "TOHO", manufacturerCode: "TR-1" });

    await expect(designService(db, alice.id, SMALL_CAP).importDesign(fileOf("bead"))).rejects.toMatchObject({
      code: "too_large",
      field: "design",
    });

    expect((await alice.inv.designs.list({})).total).toBe(0);
  });

  it("ADR 0009 cap: near miss, the same file with no Bead of the user's to match is imported, its colours custom", async () => {
    await newBead(bob, { name: WIDE_NAME, brand: "TOHO", manufacturerCode: "TR-1" });

    const { id, unmatched } = await designService(db, alice.id, SMALL_CAP).importDesign(fileOf("bead"));

    expect(unmatched).toHaveLength(62);
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({ kind: "custom", label: "From the file" });
  });

  it("ADR 0009 cap: at the real cap, a file of 62 colours is imported (one Palette cannot reach it)", async () => {
    await newBead(alice, { name: WIDE_NAME, brand: "TOHO", manufacturerCode: "TR-1" });

    await expect(alice.inv.designs.importDesign(fileOf("bead"))).resolves.toMatchObject({ unmatched: [] });
  });
});

// JSON writes a control character or a lone surrogate as six bytes, so a Bead name, code or brand carrying them would
// make a Palette entry six times larger. They are dropped, not refused, like the label of a Custom colour.
describe("control characters and lone surrogates in a Bead's name, code and brand", () => {
  const CONTROLS = "\u0000\u0001\t\n\u001f\u007f\u009f";

  it("ADR 0009 Bead text: create drops them from the name, the code and the brand", async () => {
    const b = await alice.inv.beads.create({
      name: `${CONTROLS}Co\ud800balt${CONTROLS}`,
      brand: `TO${CONTROLS}HO`,
      manufacturerCode: `TR-\u001f48\udfff`,
    });

    expect([b.name, b.brand, b.manufacturerCode]).toEqual(["Cobalt", "TOHO", "TR-48"]);
  });

  it("ADR 0009 Bead text: near miss, a surrogate pair, a joiner and a Polish letter are text, and stay", async () => {
    const b = await alice.inv.beads.create({ name: "Różowy 🌹 👩‍🎨", brand: "Świat", manufacturerCode: "Ż-🌹" });

    expect([b.name, b.brand, b.manufacturerCode]).toEqual(["Różowy 🌹 👩‍🎨", "Świat", "Ż-🌹"]);
  });

  it("ADR 0009 Bead text: update drops them too", async () => {
    const b = await newBead(alice);

    const updated = await alice.inv.beads.update(b.id, { name: "Jade\u0001", brand: "\u0000MIYUKI", manufacturerCode: "DB\u007f-10" });

    expect([updated.name, updated.brand, updated.manufacturerCode]).toEqual(["Jade", "MIYUKI", "DB-10"]);
  });

  it("ADR 0009 Bead text: a name that is nothing but controls is invalid, a brand or code that is is empty", async () => {
    await expect(alice.inv.beads.create({ name: "\u0001\ud800 " })).rejects.toMatchObject({ code: "invalid" });

    const b = await alice.inv.beads.create({ name: "Plain", brand: "\u0001", manufacturerCode: "\u0002 " });
    expect([b.brand, b.manufacturerCode]).toEqual([null, null]);
  });

  it("ADR 0009 Bead text: brand + code matching compares the stripped text (duplicate check and lookup)", async () => {
    await alice.inv.beads.create({ name: "Cobalt", brand: "TOHO", manufacturerCode: "TR-48" });

    await expect(alice.inv.beads.create({ name: "Again", brand: "TO\u0001HO", manufacturerCode: "tr-\u000048" })).rejects.toMatchObject({
      code: "duplicate",
    });
    expect((await alice.inv.beads.findByCode("TR-\u000148", "TO\u0000HO"))?.name).toBe("Cobalt");
    // Near misses: another code, another brand.
    expect(await alice.inv.beads.findByCode("TR-480", "TOHO")).toBeNull();
    expect(await alice.inv.beads.findByCode("TR-48", "MIYUKI")).toBeNull();
  });

  it("ADR 0009 Bead text: another user's Bead is not found by that lookup", async () => {
    await bob.inv.beads.create({ name: "Cobalt", brand: "TOHO", manufacturerCode: "TR-48" });

    expect(await alice.inv.beads.findByCode("TR-\u000148", "TOHO")).toBeNull();
  });

  it("ADR 0009 Bead text: a new Bead links the unlinked Item with the same brand + code once stripped", async () => {
    const stock = await alice.inv.items.create({ name: "Stock", brand: "TOHO", manufacturerCode: "TR-48", unit: "g", quantity: 5 });

    const b = await alice.inv.beads.create({ name: "Cobalt", brand: "TO\u0001HO", manufacturerCode: "TR-\u000148" });

    expect((await alice.inv.items.get(stock.id))!.beadId).toBe(b.id);
  });

  it("ADR 0009 Bead text: a new Item links the Bead with the same brand + code once stripped, and not one with another code", async () => {
    const b = await alice.inv.beads.create({ name: "Cobalt", brand: "TOHO", manufacturerCode: "TR-48" });

    const other = await alice.inv.items.create({ name: "Other", brand: "TOHO", manufacturerCode: "TR-480", unit: "g", quantity: 1 });
    const linked = await alice.inv.items.create({
      name: "Stock",
      brand: "TO\u0001HO",
      manufacturerCode: "TR-\u000048",
      unit: "g",
      quantity: 5,
    });

    expect(linked.beadId).toBe(b.id);
    expect(other.beadId).toBeNull();
  });

  it("ADR 0009 Bead text: a Palette entry copies the name and code from a stored Bead with them stripped (rows from before)", async () => {
    const id = crypto.randomUUID();
    await db
      .insert(beadTable)
      .values({ id, userId: alice.id, name: "Co\u0001balt\u007f", manufacturerCode: "TR-\u000048", colorHex: "#1a2b3c" });
    const d = await newBig(alice);

    await alice.inv.designs.save(d.id, {
      revision: d.revision,
      cols: 2,
      rows: 1,
      grid: "00",
      mask: null,
      palette: lettered(bead(id)),
      colorwayName: null,
      colorways: [{ name: "Other", palette: [bead(id)] }],
    } as never);

    const [row] = await db.select().from(designTable).where(eq(designTable.id, d.id));
    expect(row.palette[0]).toMatchObject({ label: "Cobalt", code: "TR-48" });
    expect(row.colorways![0].palette[0]).toMatchObject({ label: "Cobalt", code: "TR-48" });
    expect(JSON.stringify(row.palette)).not.toMatch(/\\u00/);
  });

  it("ADR 0009 Bead text: an imported colour that matches such a Bead takes its stripped text", async () => {
    await db.insert(beadTable).values({
      id: crypto.randomUUID(),
      userId: alice.id,
      name: "Co\u0001balt",
      brand: "TO\u0002HO",
      manufacturerCode: "TR-\u00011",
      colorHex: "#1a2b3c",
    });
    const colour = (code: string) => ({ kind: "bead", symbol: "A", hex: "#123456", label: "From the file", brand: "TOHO", code });
    const file = (code: string) => ({
      format: "cimelia-design",
      version: 1,
      name: "Imported",
      stitch: "loom",
      bead: "round-11",
      cols: 2,
      rows: 1,
      grid: "00",
      mask: null,
      palette: [colour(code)],
      wrist: null,
      ease: null,
      clasp: null,
      cord: null,
      collection: null,
    });

    const { id } = await alice.inv.designs.importDesign(file("TR-1"));
    const [row] = await db.select().from(designTable).where(eq(designTable.id, id));
    expect(row.palette[0]).toMatchObject({ kind: "bead", label: "Cobalt", code: "TR-1" });

    // The file's own brand and code are stripped before matching, so a file written from an unstripped Bead still matches.
    const second = await alice.inv.designs.importDesign(file("TR-\u00011"));
    expect((await alice.inv.designs.get(second.id))!.palette[0]).toMatchObject({ kind: "bead", code: "TR-1" });
    // Near miss: another code is not matched.
    expect((await alice.inv.designs.importDesign(file("TR-10"))).unmatched).toHaveLength(1);
  });
});

describe("rows already over the cap (no backfill, never grow)", () => {
  /** The big design with `colourways` Colourways of the wide-named Bead, written by a service whose cap is not the real one. */
  async function oldRow(colourways: number) {
    const wide = await newBead(alice, { name: WIDE_NAME });
    const d = await newBig(alice);
    const { revision } = await designService(db, alice.id, { maxDesignBytes: 2_000_000 }).save(d.id, bigBody(d, wide.id, colourways));
    return { id: d.id, beadId: wide.id, revision };
  }

  it("ADR 0009 grandfathering: an old Design over the cap is saved again as it is, so it can be edited", async () => {
    const old = await oldRow(10);
    const [stored] = await db.select().from(designTable).where(eq(designTable.id, old.id));
    expect(designSize(stored)).toBeGreaterThan(MAX_DESIGN_BYTES);

    const next = await alice.inv.designs.save(old.id, bigBody(old, old.beadId, 10));

    expect(next.revision).not.toBe(old.revision);
  });

  it("ADR 0009 grandfathering: an old Design over the cap can shrink, and then it is under the cap and held to it", async () => {
    const old = await oldRow(10);

    const shrunk = await alice.inv.designs.save(old.id, bigBody(old, old.beadId, 9));
    const [row] = await db.select().from(designTable).where(eq(designTable.id, old.id));
    expect(designSize(row)).toBeGreaterThan(MAX_DESIGN_BYTES);

    const once = await alice.inv.designs.save(old.id, bigBody({ revision: shrunk.revision }, old.beadId, 4));
    const [small] = await db.select().from(designTable).where(eq(designTable.id, old.id));
    expect(designSize(small)).toBeLessThan(MAX_DESIGN_BYTES);

    // Under the cap now: growing back past it is refused, not excused by the size it once had.
    await expect(alice.inv.designs.save(old.id, bigBody({ revision: once.revision }, old.beadId, 10))).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("ADR 0009 grandfathering: an old Design over the cap cannot grow, and the refusal changes nothing", async () => {
    const old = await oldRow(9);
    const [before] = await db.select().from(designTable).where(eq(designTable.id, old.id));
    expect(designSize(before)).toBeGreaterThan(MAX_DESIGN_BYTES);

    await expect(alice.inv.designs.save(old.id, bigBody(old, old.beadId, 10))).rejects.toMatchObject({ code: "too_large" });

    const [after] = await db.select().from(designTable).where(eq(designTable.id, old.id));
    expect(after.revision).toBe(old.revision);
    expect(designSize(after)).toBe(designSize(before));
  });
});

// A Progress save is never refused, so Progress can push a Design over the cap. What a save may then add to the Palette is
// measured from the columns the save writes (grid, mask, Palette, Colourways, preview), never from Progress or the
// Reference image: otherwise a resize (which clears Progress) turns the Progress bytes into room, and a loop of
// "save Progress, resize with a larger Palette" raises a Design's size step by step.
describe("Progress never becomes Palette room (the grandfather allowance does not ratchet)", () => {
  const tiny = designCreateSchema.parse({ name: "Tiny", stitch: "loom", bead: "round-11", cols: 2, rows: 1 });
  const rowOf = async (id: string) => (await db.select().from(designTable).where(eq(designTable.id, id)))[0];
  /** A save of the Tiny design as 1 x 2 or 2 x 1 (same size in bytes), with `labels` custom colours. */
  const resize = (d: { revision: string }, shape: "1x2" | "2x1", labels: string[]) =>
    ({
      revision: d.revision,
      cols: shape === "1x2" ? 1 : 2,
      rows: shape === "1x2" ? 2 : 1,
      grid: "..",
      mask: null,
      palette: lettered(...labels.map((label) => ({ kind: "custom", hex: "#ff0000", label }))),
      colorwayName: null,
      colorways: null,
    }) as never;
  const FULL_PROGRESS = { line: 0, bead: 1, done: "A", rotate: 270, flip: "v", autoTurn: true, view: "split" } as const;

  it("ADR 0009 grandfathering: a Design at the cap whose Progress was saved cannot trade that Progress for Palette entries in a resize", async () => {
    // The cap is the size of the empty Design, so any Progress puts it over.
    const cap = designSize(await designService(db, alice.id).create(tiny));
    const svc = designService(db, alice.id, { maxDesignBytes: cap });
    const d = await svc.create(tiny);

    await svc.saveTracker(d.id, FULL_PROGRESS);
    const withProgress = designSize(await rowOf(d.id));
    expect(withProgress).toBeGreaterThan(cap);

    // The Palette grows by one entry, which is no more than the Progress it replaces.
    await expect(svc.save(d.id, resize(d, "1x2", ["x"]))).rejects.toMatchObject({ code: "too_large", field: "design" });
    expect((await rowOf(d.id)).revision).toBe(d.revision);
  });

  it("ADR 0009 grandfathering: near miss, the same resize with a Palette that does not grow is saved, and clears the Progress", async () => {
    const cap = designSize(await designService(db, alice.id).create(tiny));
    const svc = designService(db, alice.id, { maxDesignBytes: cap });
    const d = await svc.create(tiny);
    await svc.saveTracker(d.id, FULL_PROGRESS);

    await expect(svc.save(d.id, resize(d, "1x2", []))).resolves.toBeTruthy();

    const row = await rowOf(d.id);
    expect(row.trackerState).toBeNull();
    expect(designSize(row)).toBe(cap);
  });

  it("ADR 0009 grandfathering: a Progress save is never refused, over the cap or not, and a save that keeps the size keeps the Progress", async () => {
    const cap = designSize(await designService(db, alice.id).create(tiny));
    const svc = designService(db, alice.id, { maxDesignBytes: cap });
    const d = await svc.create(tiny);

    await svc.saveTracker(d.id, FULL_PROGRESS);
    await expect(svc.saveTracker(d.id, { ...FULL_PROGRESS, bead: 0 })).resolves.toBeTruthy();
    await expect(svc.save(d.id, resize(d, "2x1", []))).resolves.toBeTruthy();
    expect((await rowOf(d.id)).trackerState).not.toBeNull();
  });

  it("ADR 0009 grandfathering: looped, the Design never ends larger than the cap through resizes", async () => {
    const cap = designSize(await designService(db, alice.id).create(tiny));
    const svc = designService(db, alice.id, { maxDesignBytes: cap });
    const d = await svc.create(tiny);
    let revision = d.revision;

    for (const [round, shape] of (["1x2", "2x1", "1x2", "2x1"] as const).entries()) {
      await svc.saveTracker(d.id, { ...FULL_PROGRESS, bead: round % 2 });
      await expect(svc.save(d.id, resize({ revision }, shape, ["x"]))).rejects.toMatchObject({ code: "too_large" });
      revision = (await svc.save(d.id, resize({ revision }, shape, []))).revision;
      expect(designSize(await rowOf(d.id))).toBe(cap);
    }
  });
});

// Beads stored before the Bead schemas dropped control characters still hold them, and nothing is backfilled (ADR 0009).
// A lookup finds such a Bead by its text as stored or without the control characters, so neither an old file nor a new
// one loses it, and a save of the old Bead that changes neither brand nor code is not a duplicate of its stripped twin.
describe("Beads stored with control characters (no backfill)", () => {
  const OLD_CODE = "11\u0001";
  const oldBead = async (u: U, extra: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID();
    await db.insert(beadTable).values({
      id,
      userId: u.id,
      name: "Old",
      brand: "TOHO",
      manufacturerCode: OLD_CODE,
      colorHex: "#1a2b3c",
      ...extra,
    });
    return id;
  };

  it("ADR 0009 Bead text: findByCode finds a stored code with control characters by its raw text and by its stripped text", async () => {
    const id = await oldBead(alice);

    expect((await alice.inv.beads.findByCode(OLD_CODE, "TOHO"))?.id).toBe(id);
    expect((await alice.inv.beads.findByCode("11", "TOHO"))?.id).toBe(id);
    expect((await alice.inv.beads.findByCode("11"))?.id).toBe(id);
    // Near misses: another code, another brand, a code that only starts like it.
    expect(await alice.inv.beads.findByCode("12", "TOHO")).toBeNull();
    expect(await alice.inv.beads.findByCode("11\u0001", "MIYUKI")).toBeNull();
    expect(await alice.inv.beads.findByCode("110", "TOHO")).toBeNull();
    expect(await alice.inv.beads.findByCode("1", "TOHO")).toBeNull();
  });

  it("ADR 0009 Bead text: findByCode finds a stored brand with control characters, and another user's Bead is never found", async () => {
    const id = await oldBead(alice, { brand: "TO\u0002HO" });
    await oldBead(bob);

    expect((await alice.inv.beads.findByCode("11", "TOHO"))?.id).toBe(id);
    expect((await alice.inv.beads.findByCode(OLD_CODE, "TO\u0002HO"))?.id).toBe(id);
    expect(await bob.inv.beads.findByCode("11", "MIYUKI")).toBeNull();
    expect((await bob.inv.beads.findByCode("11", "TOHO"))?.id).not.toBe(id);
  });

  it("ADR 0009 Bead text: a new Bead 11 is a duplicate of the old one, and a twin made before is no duplicate when the old Bead is renamed", async () => {
    const id = await oldBead(alice);
    await expect(alice.inv.beads.create({ name: "New", brand: "TOHO", manufacturerCode: "11" })).rejects.toMatchObject({
      code: "duplicate",
    });
    // The twin of an older lookup, which compared the stripped input with the stored text and found nothing.
    await oldBead(alice, { name: "Twin", manufacturerCode: "11" });

    const renamed = await alice.inv.beads.update(id, { name: "Old, renamed" });

    expect(renamed).toMatchObject({ id, name: "Old, renamed", manufacturerCode: OLD_CODE });
    // Near miss: moving the old Bead onto the code of another Bead still is a duplicate. (Its own code once stripped is
    // no move: the edit form posts exactly that, see the test below.)
    await oldBead(alice, { name: "Other", manufacturerCode: "12" });
    await expect(alice.inv.beads.update(id, { manufacturerCode: "12" })).rejects.toMatchObject({ code: "duplicate" });
  });

  it("ADR 0009 Bead text: an edit form that posts the stripped brand and code back with a new name is no move, whatever twin exists", async () => {
    const id = await oldBead(alice, { brand: "TO\u0002HO" });
    await oldBead(alice, { name: "Twin", brand: "TOHO", manufacturerCode: "11" });
    await oldBead(alice, { name: "Other", brand: "TOHO", manufacturerCode: "12" });

    // The form posts brand and code every time, and the schema strips them; the stored text stays as stored.
    const renamed = await alice.inv.beads.update(id, { name: "Old, renamed", brand: "TO\u0002HO", manufacturerCode: OLD_CODE });
    expect(renamed).toMatchObject({ id, name: "Old, renamed", brand: "TO\u0002HO", manufacturerCode: OLD_CODE });

    // Near misses: a code or a brand that really differs is a move onto the twin or onto the other Bead.
    await expect(alice.inv.beads.update(id, { brand: "TOHO", manufacturerCode: "12" })).rejects.toMatchObject({ code: "duplicate" });
    const [stored] = await db.select().from(beadTable).where(eq(beadTable.id, id));
    expect([stored.brand, stored.manufacturerCode]).toEqual(["TO\u0002HO", OLD_CODE]);
  });

  it("ADR 0009 Bead text: a new Item with the old code, as stored, links the old Bead", async () => {
    const id = await oldBead(alice);

    const raw = await alice.inv.items.create({ name: "Raw", brand: "TOHO", manufacturerCode: OLD_CODE, unit: "g", quantity: 1 });
    expect(raw.beadId).toBe(id);
    // Near miss: another code links nothing.
    const none = await alice.inv.items.create({ name: "None", brand: "TOHO", manufacturerCode: "13", unit: "g", quantity: 1 });
    expect(none.beadId).toBeNull();
  });

  it("ADR 0009 Bead text: a Design file written from the old Bead finds it again, and so does one with the stripped text", async () => {
    const id = await oldBead(alice);
    const d = await newBig(alice);
    await alice.inv.designs.save(d.id, {
      revision: d.revision,
      cols: 2,
      rows: 1,
      grid: "00",
      mask: null,
      palette: lettered(bead(id)),
      colorwayName: null,
      colorways: null,
    } as never);
    const file = await alice.inv.designs.exportDesign(d.id);

    // The export holds the code as stored; it goes through JSON like a file does.
    const written = JSON.parse(JSON.stringify(file));
    expect(written.palette[0]).toMatchObject({ kind: "bead", brand: "TOHO", code: OLD_CODE });
    const again = await alice.inv.designs.importDesign(written);
    expect(again.unmatched).toEqual([]);
    expect((await alice.inv.designs.get(again.id))!.palette[0]).toMatchObject({ kind: "bead", bead: { id }, code: "11" });

    const stripped = { ...written, palette: [{ ...written.palette[0], code: "11" }] };
    expect((await alice.inv.designs.importDesign(stripped)).unmatched).toEqual([]);
    // Near misses: another code, and another user's Bead of the same text.
    const other = { ...written, palette: [{ ...written.palette[0], code: "12" }] };
    expect((await alice.inv.designs.importDesign(other)).unmatched).toHaveLength(1);
    expect((await bob.inv.designs.importDesign(written)).unmatched).toHaveLength(1);
  });
});

// The Design file import route: a small file whose colour matches a Bead with a very long name (a row stored before the
// name had a limit that a Palette entry copies) makes a Design over the real cap, which the one-Palette limit of the
// schemas cannot do alone.
describe("the import route answers 413 for a Design over the cap", () => {
  const file = (code: string) => ({
    format: "cimelia-design",
    version: 1,
    name: "Imported",
    stitch: "loom",
    bead: "round-11",
    cols: 2,
    rows: 1,
    grid: "00",
    mask: null,
    palette: [{ kind: "bead", symbol: "A", hex: "#123456", label: "From the file", brand: "TOHO", code }],
    wrist: null,
    ease: null,
    clasp: null,
    cord: null,
    collection: null,
  });
  const post = async (userId: string, body: unknown) => {
    const context = new RouterContextProvider();
    context.set(sessionContext, { user: { id: userId }, session: {} } as never);
    const { action } = await import("~/routes/design-import");
    return (await action({
      request: new Request("http://localhost/designs/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      params: {},
      context,
    } as never)) as Response;
  };
  const hugeBead = (u: U) =>
    db.insert(beadTable).values({
      id: crypto.randomUUID(),
      userId: u.id,
      name: "x".repeat(MAX_DESIGN_BYTES + 1000),
      brand: "TOHO",
      manufacturerCode: "TR-1",
      colorHex: "#1a2b3c",
    });

  it('ADR 0009 413: a file whose colour copies a Bead that makes the Design over the cap is answered 413 with field "design", and no Design is made', async () => {
    await hugeBead(alice);

    const res = await post(alice.id, file("TR-1"));

    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large", field: "design" });
    expect((await alice.inv.designs.list({})).total).toBe(0);
  }, 30_000);

  it("ADR 0009 413: near misses, a colour that matches no Bead of the user's is imported (200), and another user's huge Bead is not matched", async () => {
    await hugeBead(bob);

    expect((await post(alice.id, file("TR-1"))).status).toBe(200);
    expect((await post(alice.id, file("TR-2"))).status).toBe(200);
  }, 30_000);
});
