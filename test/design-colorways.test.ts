/**
 * Colourways on the Design (spec #105, ticket #108, ADR 0008): storage, save, read and duplicate. Seam 1 of the spec:
 * the design service through `inventory(db, userId)` on D1. `A7` and the like are the rows of the spec's "Decisions
 * accepted automatically" table.
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead as beadTable, user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { designService, type DesignDeps } from "~/server/inventory/designs";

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

/** A bead or custom entry as a save names it for a Colourway that is not current: no symbol. */
const bead = (beadId: string) => ({ kind: "bead" as const, beadId });
const custom = (hex: string, label: string) => ({ kind: "custom" as const, hex, label });
/** The same entries with symbols, as the Current colourway's Palette is sent. */
const lettered = (...entries: object[]) => entries.map((entry, i) => ({ ...entry, symbol: SYMBOLS[i] }));

/** A save body of a 2 x 1 design whose Current colourway is red and blue, based on the revision `d` was read with. */
const body = (d: { revision: string }, over: Record<string, unknown> = {}) =>
  ({
    revision: d.revision,
    cols: 2,
    rows: 1,
    grid: "01",
    mask: null,
    palette: lettered(custom("#ff0000", "red"), custom("#0000ff", "blue")),
    ...over,
  }) as never;

const newDesign = (u: U, extra: Record<string, unknown> = {}) =>
  u.inv.designs.create(designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 2, rows: 1, ...extra }));

describe("storage", () => {
  it("spec #105 storage: a design from before Colourways reads as one unnamed Colourway", async () => {
    const d = await newDesign(alice);

    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.colorwayName).toBeNull();
    expect(doc.colorways).toBeNull();
  });

  it("spec #105 storage: the migration only adds two nullable columns to design, with no backfill", () => {
    const migration = env.TEST_MIGRATIONS.find((m) => m.queries.some((q) => /\bcolorways\b/i.test(q)));
    expect(migration, "a migration adds the colorways column").toBeTruthy();
    const statements = migration!.queries.map((q) => q.replace(/^\s*--[^\n]*$/gm, "").trim()).filter(Boolean);

    expect(statements.sort()).toEqual(["ALTER TABLE `design` ADD `colorway_name` text", "ALTER TABLE `design` ADD `colorways` text"]);
  });
});

describe("save and read back", () => {
  it("spec #105 save (A2): each Colourway keeps its name and Palette, with the current entry's symbol at the same place", async () => {
    const cobalt = await newBead(alice, { name: "Cobalt", colorHex: "#1a2b3c", manufacturerCode: "TR-48" });
    const jade = await newBead(alice, { name: "Jade", colorHex: "#00a86b", manufacturerCode: "TR-55" });
    await alice.inv.beads.addToStock(jade.id, { name: "Jade", quantity: 7, unit: "g" } as never);
    const d = await newDesign(alice);
    const palette = [
      { ...bead(cobalt.id), symbol: "Q" },
      { ...custom("#0000ff", "blue"), symbol: "7" },
    ];

    await alice.inv.designs.save(
      d.id,
      body(d, {
        palette,
        colorwayName: "  Sea  ",
        colorways: [{ name: "Earth", palette: [custom("#aa5500", "rust"), bead(jade.id)] }],
      }),
    );
    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.colorwayName).toBe("Sea");
    expect(doc.palette).toMatchObject([
      { beadId: cobalt.id, symbol: "Q" },
      { label: "blue", symbol: "7" },
    ]);
    expect(doc.colorways).toEqual([
      {
        name: "Earth",
        palette: [
          { kind: "custom", symbol: "Q", hex: "#aa5500", label: "rust", bead: null },
          {
            kind: "bead",
            beadId: jade.id,
            symbol: "7",
            hex: "#00a86b",
            code: "TR-55",
            label: "Jade",
            bead: expect.objectContaining({ id: jade.id, stock: expect.objectContaining({ quantity: 7, unit: "g" }) }),
          },
        ],
      },
    ]);
  });
});

/** A Colourway for the two-entry Palette of `body`. */
const other = (name: string | null) => ({ name, palette: [custom("#111111", "one"), custom("#222222", "two")] });
/** `n` of them, each with a name of its own. */
const others = (n: number) => Array.from({ length: n }, (_, i) => other(`Colourway ${i + 1}`));

/** The save is refused as `invalid` on `field`, and nothing of the design changed. */
async function expectNotSaved(d: { id: string; revision: string }, over: Record<string, unknown>, field: string) {
  await expect(alice.inv.designs.save(d.id, body(d, over))).rejects.toMatchObject({ code: "invalid", field });
  expect(await alice.inv.designs.get(d.id)).toMatchObject({ revision: d.revision, palette: [], colorwayName: null, colorways: null });
}
/** A new design saved with `over`, as it is read back. */
async function saved(over: Record<string, unknown>) {
  const d = await newDesign(alice);
  await alice.inv.designs.save(d.id, body(d, over));
  return (await alice.inv.designs.get(d.id))!;
}

describe("save: what it refuses (A7)", () => {
  it("spec #105 save: a Colourway Palette one entry short or one entry long of the current one", async () => {
    const d = await newDesign(alice);
    const short = [{ name: "Short", palette: [custom("#111111", "one")] }];
    const long = [{ name: "Long", palette: [custom("#111111", "one"), custom("#222222", "two"), custom("#333333", "three")] }];

    await expectNotSaved(d, { colorwayName: "Sea", colorways: short }, "colorways");
    await expectNotSaved(d, { colorwayName: "Sea", colorways: long }, "colorways");
  });

  it("A7: an eleventh Colourway; ten, the current one included, are saved", async () => {
    const d = await newDesign(alice);
    await expectNotSaved(d, { colorwayName: "Sea", colorways: others(10) }, "colorways");

    expect((await saved({ colorwayName: "Sea", colorways: others(9) })).colorways).toHaveLength(9);
  });

  it("spec #105 names: a name already used in another case, Polish capitals folded", async () => {
    const d = await newDesign(alice);

    await expectNotSaved(d, { colorwayName: "Złoty żar", colorways: [other("ZŁOTY ŻAR")] }, "colorways");
    await expectNotSaved(d, { colorwayName: "Sea", colorways: [other("Łąka"), other(" łąka ")] }, "colorways");
  });

  it("spec #105 names: near miss, names that differ in a Polish letter are two names", async () => {
    const doc = await saved({ colorwayName: "Zloty zar", colorways: [other("Złoty żar"), other("Zloty zar 2")] });

    expect(doc.colorways!.map((c) => c.name)).toEqual(["Złoty żar", "Zloty zar 2"]);
  });

  it("A7: a name of 0 or 41 characters after trimming", async () => {
    const d = await newDesign(alice);
    for (const name of ["", "   ", "x".repeat(41), ` ${"x".repeat(41)} `]) {
      await expectNotSaved(d, { colorwayName: name, colorways: null }, "colorwayName");
      await expectNotSaved(d, { colorwayName: "Sea", colorways: [other(name)] }, "colorways");
    }
  });

  it("A7: near miss, names of 1 and of 40 characters after trimming are saved", async () => {
    const doc = await saved({ colorwayName: ` ${"x".repeat(40)} `, colorways: [other(" y ")] });

    expect(doc.colorwayName).toBe("x".repeat(40));
    expect(doc.colorways![0].name).toBe("y");
  });

  it("spec #105 names: a second unnamed Colourway", async () => {
    const d = await newDesign(alice);

    await expectNotSaved(d, { colorwayName: null, colorways: [other(null)] }, "colorways");
    await expectNotSaved(d, { colorwayName: "Sea", colorways: [other(null), other(null)] }, "colorways");
  });

  it("spec #105 names: near miss, one unnamed Colourway may be the current one or another", async () => {
    expect((await saved({ colorwayName: null, colorways: [other("Earth")] })).colorwayName).toBeNull();
    expect((await saved({ colorwayName: "Earth", colorways: [other(null)] })).colorways![0].name).toBeNull();
  });
});

/** A Colourway whose second entry is `beadId`. */
const withBead = (name: string, beadId: string) => ({ name, palette: [custom("#111111", "one"), bead(beadId)] });

describe("save: every Colourway names only the user's own Beads", () => {
  const refused = { code: "invalid", field: "palette" };
  const untouched = (revision: string) => ({ revision, palette: [], colorways: null });

  it("spec #105 save: another user's Bead, or one that does not exist, in any Colourway is refused", async () => {
    const bobs = await newBead(bob);
    const mine = await newBead(alice);
    const d = await newDesign(alice);
    const save = (colorways: unknown[]) => alice.inv.designs.save(d.id, body(d, { colorwayName: "Sea", colorways }));

    await expect(save([withBead("Earth", bobs.id)])).rejects.toMatchObject(refused);
    await expect(save([withBead("Mine", mine.id), withBead("Earth", bobs.id)])).rejects.toMatchObject(refused);
    await expect(save([withBead("Gone", crypto.randomUUID())])).rejects.toMatchObject(refused);

    expect(await alice.inv.designs.get(d.id)).toMatchObject(untouched(d.revision));
  });

  // The friendly check is fooled through the `getMany` seam, so only the check inside the UPDATE can refuse.
  const fooled = (getMany: DesignDeps["getMany"]) => designService(db, alice.id, { getMany });

  it("spec #105 save: the check inside the update refuses another user's Bead in a Colourway", async () => {
    const bobs = await newBead(bob);
    const [bobsRow] = await bob.inv.beads.getMany([bobs.id]);
    const d = await newDesign(alice);

    const save = fooled(async () => [bobsRow]).save(d.id, body(d, { colorwayName: "Sea", colorways: [withBead("Earth", bobs.id)] }));

    await expect(save).rejects.toMatchObject(refused);
    expect(await alice.inv.designs.get(d.id)).toMatchObject(untouched(d.revision));
  });

  it("spec #105 save: the check inside the update refuses a Colourway Bead deleted after the lookup", async () => {
    const mine = await newBead(alice);
    const d = await newDesign(alice);
    const deleting = fooled(async (ids) => {
      const rows = await alice.inv.beads.getMany(ids);
      await db.delete(beadTable).where(eq(beadTable.id, mine.id));
      return rows;
    });

    const save = deleting.save(d.id, body(d, { colorwayName: "Sea", colorways: [withBead("Earth", mine.id)] }));

    await expect(save).rejects.toMatchObject(refused);
    expect(await alice.inv.designs.get(d.id)).toMatchObject(untouched(d.revision));
  });

  it("spec #105 save: near miss, the check inside the update passes the user's own Bead in a Colourway", async () => {
    const mine = await newBead(alice);
    const d = await newDesign(alice);

    await fooled((ids) => alice.inv.beads.getMany(ids)).save(
      d.id,
      body(d, { colorwayName: "Sea", colorways: [withBead("Earth", mine.id)] }),
    );

    expect((await alice.inv.designs.get(d.id))!.colorways![0].palette[1]).toMatchObject({ kind: "bead", beadId: mine.id });
  });
});

describe("save: switch and delete", () => {
  const sea = [custom("#0000ff", "blue"), custom("#00ffff", "cyan")];
  const earth = [custom("#aa5500", "rust"), custom("#556b2f", "olive")];

  /** A design saved with Sea current and Earth the other Colourway. */
  async function twoColorways() {
    const d = await newDesign(alice);
    const { revision } = await alice.inv.designs.save(
      d.id,
      body(d, { palette: lettered(...sea), colorwayName: "Sea", colorways: [{ name: "Earth", palette: earth }] }),
    );
    return { id: d.id, revision };
  }

  it("A1: a switch is a save that swaps the current Colourway with another", async () => {
    const d = await twoColorways();

    await alice.inv.designs.save(
      d.id,
      body(d, { palette: lettered(...earth), colorwayName: "Earth", colorways: [{ name: "Sea", palette: sea }] }),
    );
    const doc = (await alice.inv.designs.get(d.id))!;

    expect(doc.colorwayName).toBe("Earth");
    expect(doc.palette.map((p) => p.label)).toEqual(["rust", "olive"]);
    expect(doc.colorways!.map((c) => [c.name, c.palette.map((p) => `${p.symbol} ${p.label}`)])).toEqual([["Sea", ["A blue", "B cyan"]]]);
    // The list preview is the Current colourway's (A6).
    const [listed] = (await alice.inv.designs.list({})).designs;
    expect(listed.preview.colors).toContain("#aa5500");
    expect(listed.preview.colors).not.toContain("#0000ff");
  });

  it("spec #105 storage: with no other Colourway left the column is null, never an empty list", async () => {
    for (const colorways of [null, []]) {
      const d = await twoColorways();

      await alice.inv.designs.save(d.id, body(d, { colorwayName: "Sea", colorways }));

      expect(await alice.inv.designs.get(d.id)).toMatchObject({ colorwayName: "Sea", colorways: null });
      const stored = await env.DB.prepare("select typeof(colorways) as type from design where id = ?").bind(d.id).first();
      expect(stored).toEqual({ type: "null" });
    }
  });

  it("spec #105 save: a body that says nothing of Colourways is refused for a design that has others, which stay", async () => {
    const d = await twoColorways();

    // The same two places, and one place less: neither may touch a Palette the others are tied to.
    for (const over of [{}, { grid: "0.", palette: lettered(custom("#ff0000", "red")) }]) {
      await expect(alice.inv.designs.save(d.id, body(d, over))).rejects.toMatchObject({ code: "conflict" });
    }

    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc).toMatchObject({ revision: d.revision, colorwayName: "Sea" });
    expect(doc.palette.map((p) => p.label)).toEqual(["blue", "cyan"]);
    expect(doc.colorways![0].palette.map((p) => p.label)).toEqual(["rust", "olive"]);
  });

  it("spec #105 save: a body that says nothing of Colourways saves a design with one, and keeps its name", async () => {
    const d = await newDesign(alice);
    const { revision } = await alice.inv.designs.save(d.id, body(d, { colorwayName: "Sea", colorways: null }));

    await alice.inv.designs.save(d.id, body({ revision }, { grid: "0.", palette: lettered(custom("#ff0000", "red")) }));

    expect(await alice.inv.designs.get(d.id)).toMatchObject({ grid: "0.", colorwayName: "Sea", colorways: null });
  });

  it("spec #105 save: one of the two Colourway fields without the other is refused", async () => {
    const d = await newDesign(alice);

    await expectNotSaved(d, { colorwayName: "Sea" }, "colorways");
    await expectNotSaved(d, { colorways: [other("Earth")] }, "colorways");
  });
});

describe("another user's design (A1, userId)", () => {
  it("spec #105: is not found by get, save and duplicate, and keeps its Colourways", async () => {
    const d = await newDesign(alice);
    const { revision } = await alice.inv.designs.save(d.id, body(d, { colorwayName: "Sea", colorways: [other("Earth")] }));

    expect(await bob.inv.designs.get(d.id)).toBeNull();
    const steal = bob.inv.designs.save(d.id, body({ revision }, { colorwayName: "Bob", colorways: null }));
    await expect(steal).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.inv.designs.duplicate(d.id, "Stolen")).rejects.toMatchObject({ code: "not_found" });

    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc).toMatchObject({ revision, colorwayName: "Sea" });
    expect(doc.colorways!.map((c) => c.name)).toEqual(["Earth"]);
    expect((await bob.inv.designs.list({})).total).toBe(0);
  });
});

describe("duplicate (A6)", () => {
  it("A6: copies every Colourway and the current name", async () => {
    const mine = await newBead(alice);
    const d = await newDesign(alice);
    await alice.inv.designs.save(d.id, body(d, { colorwayName: "Sea", colorways: [withBead("Earth", mine.id), other(null)] }));
    const source = (await alice.inv.designs.get(d.id))!;

    const copy = await alice.inv.designs.duplicate(d.id, "Copy");
    const doc = (await alice.inv.designs.get(copy.id))!;

    expect(doc.colorwayName).toBe("Sea");
    expect(doc.palette).toEqual(source.palette);
    expect(doc.colorways).toEqual(source.colorways);
    expect(doc.colorways!.map((c) => c.name)).toEqual(["Earth", null]);
  });

  it("spec #105 save: refuses a source whose Colourway names a Bead that is gone, and adds no design", async () => {
    const mine = await newBead(alice);
    const d = await newDesign(alice);
    await alice.inv.designs.save(d.id, body(d, { colorwayName: "Sea", colorways: [withBead("Earth", mine.id)] }));
    // Straight from the table: a delete through the service refuses a Bead in use (ticket #111).
    await db.delete(beadTable).where(eq(beadTable.id, mine.id));

    await expect(alice.inv.designs.duplicate(d.id, "Copy")).rejects.toMatchObject({ code: "invalid", field: "palette" });

    expect((await alice.inv.designs.list({})).total).toBe(1);
  });
});

describe("more distinct Beads than D1 binds in one query (story 49)", () => {
  /** `n` Beads of `u`, written ten at a time: a service create each is slow at this count. */
  async function manyBeads(u: U, n: number) {
    const ids = Array.from({ length: n }, () => crypto.randomUUID());
    for (let i = 0; i < n; i += 10) {
      const rows = ids.slice(i, i + 10).map((id, j) => ({ id, userId: u.id, name: `Bead ${i + j}`, colorHex: "#1a2b3c" }));
      await db.insert(beadTable).values(rows);
    }
    return ids;
  }

  it("story 49: ten Colourways naming 620 Beads are saved, read, summed, duplicated and deleted", async () => {
    // Local D1 refuses the 101st bound parameter, like D1 (test/d1-probes.test.ts, R4).
    const ids = await manyBeads(alice, 620);
    const sets = Array.from({ length: 10 }, (_, c) => ids.slice(c * 62, (c + 1) * 62));
    for (const id of sets[0]) await alice.inv.beads.addToStock(id, { quantity: 5 });
    const d = await newDesign(alice, { cols: 62 });
    const beadIds = (palette: object[]) => palette.map((p) => (p as { bead: { id: string } | null }).bead?.id);

    await alice.inv.designs.save(
      d.id,
      body(d, {
        cols: 62,
        grid: GRID_ALPHABET.slice(0, 62),
        palette: lettered(...sets[0].map(bead)),
        colorwayName: "Set 1",
        colorways: sets.slice(1).map((set, i) => ({ name: `Set ${i + 2}`, palette: set.map(bead) })),
      }),
    );
    const doc = (await alice.inv.designs.get(d.id))!;
    expect([doc.palette, ...doc.colorways!.map((c) => c.palette)].map(beadIds)).toEqual(sets);

    const materials = await alice.inv.designs.materials(d.id);
    expect(materials.rows.map((r) => [r.beadId, r.stock])).toEqual(sets[0].map((id) => [id, 5]));

    const copy = await alice.inv.designs.duplicate(d.id, "Copy");
    const copied = (await alice.inv.designs.get(copy.id))!;
    expect([copied.palette, ...copied.colorways!.map((c) => c.palette)].map(beadIds)).toEqual(sets);

    await alice.inv.designs.remove(d.id);
    await alice.inv.designs.remove(copy.id);
    expect((await alice.inv.designs.list({})).total).toBe(0);
  }, 30_000);
});

// JSON writes a control character or a lone surrogate as six bytes, so a full Design could pass the save cap with them.
// The save drops them instead of refusing, so a Design stored with one still saves.
describe("control characters and lone surrogates", () => {
  const CONTROLS = "\u0000\u0001\t\n\u001f\u007f\u009f";

  it("spec #105 story 49: they are dropped from a Custom colour's label, in every Colourway, before its length is checked", async () => {
    const d = await newDesign(alice);
    const full = "a".repeat(80);

    await alice.inv.designs.save(
      d.id,
      body(d, {
        palette: lettered(custom("#ff0000", `${CONTROLS} r\ud800ed ${CONTROLS}`), custom("#0000ff", `${full}${CONTROLS}`)),
        colorwayName: "Blue",
        // Near miss: a surrogate pair and a zero width joiner are parts of the label, not controls.
        colorways: [{ name: "Earth", palette: [custom("#00ff00", "🌹 👩‍🎨"), custom("#123456", "ol\udfffive")] }],
      }),
    );

    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.palette.map((p) => p.label)).toEqual(["red", full]);
    expect(doc.colorways![0].palette.map((p) => p.label)).toEqual(["🌹 👩‍🎨", "olive"]);
  });

  it("spec #105 story 49: they are dropped from every Colourway name before its length is checked", async () => {
    const d = await newDesign(alice);
    const full = "n".repeat(40);
    const palette = [custom("#00ff00", "green"), custom("#123456", "ink")];

    await alice.inv.designs.save(
      d.id,
      body(d, { colorwayName: `Bl\u0001ue${CONTROLS}`, colorways: [{ name: `${CONTROLS}${full}\ud800`, palette }] }),
    );

    const doc = (await alice.inv.designs.get(d.id))!;
    expect([doc.colorwayName, doc.colorways![0].name]).toEqual(["Blue", full]);
  });

  it("spec #105 names: a name that is empty after stripping, or then taken, is invalid and nothing is written", async () => {
    const d = await newDesign(alice);
    const palette = [custom("#00ff00", "green"), custom("#123456", "ink")];
    const save = (colorwayName: string, name: string) =>
      alice.inv.designs.save(d.id, body(d, { colorwayName, colorways: [{ name, palette }] }));

    await expect(save(`${CONTROLS}\udfff`, "Earth")).rejects.toMatchObject({ code: "invalid" });
    await expect(save("Blue", "\u0001 \u0002")).rejects.toMatchObject({ code: "invalid" });
    await expect(save("Blue", "BL\u0001UE")).rejects.toMatchObject({ code: "invalid" });

    expect((await alice.inv.designs.get(d.id))!.colorways).toBeNull();
  });
});
