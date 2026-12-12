/**
 * Stamps (issue #253, parent #247): a named motif saved per user for one Stitch and Drop count. D1 integration in
 * workerd through `inventory(db, userId).stamps`.
 */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { designSaveSchema } from "~/lib/schemas";
import { USER_CAPS } from "~/lib/user-caps";
import { bead, stamp, user } from "~/server/db/schema";
import { inventory } from "~/server/inventory";
import { db, makeBead, makeUser as fixtureUser } from "./design-materials-fixtures";

const makeUser = () => fixtureUser("stamps");

const custom = (hex: string, label = hex) => ({ kind: "custom" as const, hex, label });

/** A 2 × 2 loom motif cut at the top left: both colours used, one cell empty. */
const motif = (over: Record<string, unknown> = {}) => ({
  name: "Leaf",
  stitch: "loom" as const,
  drop: 1,
  col: 0,
  row: 0,
  cols: 2,
  rows: 2,
  designRows: 50,
  fringeRows: 0,
  cells: "01.0",
  colors: [custom("#ff0000", "Red"), custom("#00ff00", "Green")],
  ...over,
});

const loomMatch = { stitch: "loom" as const, drop: 1 };

describe("saving and listing Stamps", () => {
  it("keeps the name, stitch, drop, size, cells, colours and timestamps", async () => {
    const alice = await makeUser();
    const saved = await alice.inv.stamps.create(motif());

    expect(saved).toMatchObject({
      name: "Leaf",
      stitch: "loom",
      drop: 1,
      cols: 2,
      rows: 2,
      cells: "01.0",
      colors: [
        { kind: "custom", hex: "#ff0000", label: "Red" },
        { kind: "custom", hex: "#00ff00", label: "Green" },
      ],
    });
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect(saved.updatedAt).toBeInstanceOf(Date);
    expect(await alice.inv.stamps.list(loomMatch)).toEqual([saved]);
  });
});

describe("which Stamps a Design may use, and whose they are", () => {
  it("lists only the Stamps with the asked Stitch and Drop count, newest first", async () => {
    const alice = await makeUser();
    const peyote = (drop: number, name: string) => motif({ name, stitch: "peyote", drop });
    await alice.inv.stamps.create(motif({ name: "loom" }));
    await alice.inv.stamps.create(peyote(1, "one"));
    await alice.inv.stamps.create(peyote(2, "two, older"));
    await new Promise((done) => setTimeout(done, 5));
    await alice.inv.stamps.create(peyote(2, "two, newer"));
    await alice.inv.stamps.create(motif({ name: "brick", stitch: "brick", drop: 2 }));

    const names = (await alice.inv.stamps.list({ stitch: "peyote", drop: 2 })).map((s) => s.name);
    expect(names).toEqual(["two, newer", "two, older"]);
  });

  it("never shows, renames or deletes another user's Stamp", async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const hers = await alice.inv.stamps.create(motif());

    expect(await bob.inv.stamps.list(loomMatch)).toEqual([]);
    await expect(bob.inv.stamps.rename(hers.id, { name: "Mine" })).rejects.toMatchObject({ code: "not_found" });
    await expect(bob.inv.stamps.remove(hers.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await alice.inv.stamps.list(loomMatch)).toEqual([hers]);
  });

  it("renames and deletes the user's own", async () => {
    const alice = await makeUser();
    const saved = await alice.inv.stamps.create(motif());

    expect(await alice.inv.stamps.rename(saved.id, { name: "  Fern " })).toMatchObject({ id: saved.id, name: "Fern", cells: "01.0" });
    expect((await alice.inv.stamps.list(loomMatch)).map((s) => s.name)).toEqual(["Fern"]);
    await alice.inv.stamps.remove(saved.id);
    expect(await alice.inv.stamps.list(loomMatch)).toEqual([]);
  });
});

describe("Stamp names", () => {
  it("strips control characters and trims, and lets two Stamps share a name", async () => {
    const alice = await makeUser();
    const one = await alice.inv.stamps.create(motif({ name: " Le\u0000af\n\u009f " }));
    const two = await alice.inv.stamps.create(motif({ name: "Leaf" }));
    expect([one.name, two.name]).toEqual(["Leaf", "Leaf"]);
  });

  it("takes 1 to 60 characters after stripping, on create and on rename", async () => {
    const alice = await makeUser();
    const refused = { code: "invalid", field: "name" };
    const saved = await alice.inv.stamps.create(motif({ name: "n".repeat(60) }));
    await alice.inv.stamps.create(motif({ name: "n" }));
    // Control characters do not count towards the 60.
    await expect(alice.inv.stamps.rename(saved.id, { name: `\u0001${"m".repeat(60)}` })).resolves.toBeTruthy();

    for (const name of ["", "   ", "\u0001\u0002", "n".repeat(61)]) {
      await expect(alice.inv.stamps.create(motif({ name }))).rejects.toMatchObject(refused);
      await expect(alice.inv.stamps.rename(saved.id, { name })).rejects.toMatchObject(refused);
    }
    expect(await alice.inv.stamps.list(loomMatch)).toHaveLength(2);
  });
});

describe("cells stored from a stagger boundary", () => {
  // The spec's table (#247): brick even rows and multiples of Drop count columns, peyote any row and multiples of
  // 2 × Drop count columns, loom and stringing anything. One bead cut at (col, row); the padding is empty cells on the
  // left and top, up to the last boundary at or before the cut.
  it.each([
    ["loom", 1, 3, 3, 1, 1, "0"],
    ["brick", 1, 3, 2, 1, 1, "0"],
    ["brick", 1, 3, 3, 1, 2, ".0"],
    ["brick", 2, 3, 4, 2, 1, ".0"],
    ["brick", 3, 5, 7, 3, 2, ".....0"],
    ["peyote", 1, 2, 7, 1, 1, "0"],
    ["peyote", 1, 3, 7, 2, 1, ".0"],
    ["peyote", 2, 6, 1, 3, 1, "..0"],
    ["peyote", 3, 11, 1, 6, 1, ".....0"],
  ] as const)("%s drop %i cut at column %i, row %i is stored %i × %i", async (stitch, drop, col, row, cols, rows, cells) => {
    const alice = await makeUser();
    const saved = await alice.inv.stamps.create(
      motif({ stitch, drop, col, row, cols: 1, rows: 1, cells: "0", colors: [custom("#000000")] }),
    );
    expect(saved).toMatchObject({ cols, rows, cells });
  });

  it("pads every row of the cut alike", async () => {
    const alice = await makeUser();
    const saved = await alice.inv.stamps.create(motif({ stitch: "peyote", col: 1, row: 4 }));
    expect(saved).toMatchObject({ cols: 3, rows: 2, cells: ".01..0" });
  });

  it("takes a cut in the far corner of the largest Design", async () => {
    const alice = await makeUser();
    const saved = await alice.inv.stamps.create(
      motif({ stitch: "brick", drop: 3, col: 149, row: 199, designRows: 200, cols: 1, rows: 1, cells: "0", colors: [custom("#000000")] }),
    );
    expect(saved).toMatchObject({ cols: 3, rows: 2, cells: ".....0" });
  });
});

describe("body rows and Fringe rows", () => {
  // A brick Design of 10 rows, the last 4 Fringe: rows 0 to 5 are body, 6 to 9 Fringe.
  const brick = (over: Record<string, unknown>) => motif({ stitch: "brick", designRows: 10, fringeRows: 4, ...over });

  it.each([
    ["the top of the body", 0, false],
    ["the last two body rows", 4, false],
    ["the first two Fringe rows", 6, true],
    ["the last two Fringe rows", 8, true],
  ])("records the region of a cut from %s", async (_, row, fromFringe) => {
    const alice = await makeUser();
    const saved = await alice.inv.stamps.create(brick({ row }));
    expect(saved.fromFringe).toBe(fromFringe);
    expect(await alice.inv.stamps.list({ stitch: "brick", drop: 1 })).toEqual([saved]);
  });

  it("refuses a cut that spans both", async () => {
    const alice = await makeUser();
    for (const over of [{ row: 5 }, { row: 0, rows: 10, cols: 1, cells: "0".repeat(10), colors: [custom("#000000")] }]) {
      await expect(alice.inv.stamps.create(brick(over))).rejects.toMatchObject({ code: "invalid", field: "rows" });
    }
    expect(await alice.inv.stamps.list({ stitch: "brick", drop: 1 })).toEqual([]);
  });

  it("counts a Design with no Fringe as all body", async () => {
    const alice = await makeUser();
    expect((await alice.inv.stamps.create(motif())).fromFringe).toBe(false);
    expect((await alice.inv.stamps.create(motif({ stitch: "brick", row: 48 }))).fromFringe).toBe(false);
  });

  // Fringe rows hang straight, so an odd one is no other boundary than an even one; the columns keep the brick step.
  it("pads a Fringe cut in columns but not in rows", async () => {
    const alice = await makeUser();
    const one = { col: 3, row: 7, cols: 1, rows: 1, cells: "0", colors: [custom("#000000")] };
    expect(await alice.inv.stamps.create(brick({ ...one, drop: 2 }))).toMatchObject({ cols: 2, rows: 1, cells: ".0" });
  });
});

describe("what a Stamp refuses", () => {
  it.each<[string, Record<string, unknown>]>([
    ["a Drop count above 1 on loom", { drop: 2 }],
    ["a Drop count above 1 on stringing", { stitch: "stringing", drop: 2 }],
    ["a Drop count above 3", { stitch: "peyote", drop: 4 }],
    ["an unknown Stitch", { stitch: "herringbone" }],
    ["cells shorter than cols × rows", { cells: "01." }],
    ["cells longer than cols × rows", { cells: "01.01" }],
    ["a cell outside the alphabet", { cells: "01!0" }],
    ["a cell of a colour that is not there", { cells: "0120" }],
    ["a colour no cell uses", { cells: "00.0" }],
    ["no bead at all", { cells: "....", colors: [] }],
    ["a cut past the widest Design", { col: 149 }],
    ["a cut past the last row of its Design", { row: 49 }],
    ["a Design longer than the longest", { designRows: 1001 }],
    ["a cut in a Design of more cells than one has", { col: 148, designRows: 201 }],
    ["no Design length", { designRows: undefined }],
    ["no Fringe length", { fringeRows: undefined }],
    ["Fringe on a Stitch that has none", { fringeRows: 4 }],
    ["Fringe that leaves no body row", { stitch: "brick", fringeRows: 50 }],
    ["a cut before the grid", { col: -1 }],
    ["a second column on stringing", { stitch: "stringing" }],
    ["a hex that is not a colour", { colors: [custom("red", "Red"), custom("#00ff00", "Green")] }],
    ["a custom colour with no label", { colors: [custom("#ff0000", " "), custom("#00ff00", "Green")] }],
  ])("%s", async (_, over) => {
    const alice = await makeUser();
    await expect(alice.inv.stamps.create(motif(over) as never)).rejects.toMatchObject({ code: "invalid" });
    expect(await alice.inv.stamps.list(loomMatch)).toEqual([]);
  });
});

describe("the colours of a Stamp", () => {
  const ofBead = (beadId: string) => ({ kind: "bead" as const, beadId });
  const oneBead = (beadId: string) => motif({ cols: 1, rows: 1, cells: "0", colors: [ofBead(beadId)] });

  async function cobalt(u: Awaited<ReturnType<typeof makeUser>>) {
    const { bead: b } = await makeBead(u, { code: "TR-08-8" });
    return u.inv.beads.update(b.id, { colorHex: "#1a2b9c", name: "Cobalt" });
  }

  it("keeps brand, code and hex of the Bead beside its id", async () => {
    const alice = await makeUser();
    const b = await cobalt(alice);
    const saved = await alice.inv.stamps.create(oneBead(b.id));
    expect(saved.colors).toEqual([{ kind: "bead", beadId: b.id, hex: "#1a2b9c", brand: "TOHO", code: "TR-08-8", label: "Cobalt" }]);
  });

  it("takes them from the Bead row, not from the caller", async () => {
    const alice = await makeUser();
    const b = await cobalt(alice);
    const forged = { ...ofBead(b.id), hex: "#ffffff", brand: "Forged", code: "X", label: "Forged" };
    const saved = await alice.inv.stamps.create(motif({ cols: 1, rows: 1, cells: "0", colors: [forged] }));
    expect(saved.colors[0]).toMatchObject({ hex: "#1a2b9c", brand: "TOHO", label: "Cobalt" });
  });

  it("refuses another user's Bead, and one that is not there", async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const hers = await cobalt(alice);
    for (const id of [hers.id, "no-such-bead"]) {
      await expect(bob.inv.stamps.create(oneBead(id))).rejects.toMatchObject({ code: "invalid", field: "colors" });
    }
    expect(await bob.inv.stamps.list(loomMatch)).toEqual([]);
  });

  it("lists a Bead's colour as it is now", async () => {
    const alice = await makeUser();
    const b = await cobalt(alice);
    await alice.inv.stamps.create(oneBead(b.id));
    await alice.inv.beads.update(b.id, { colorHex: "#000080", name: "Navy" });
    const [listed] = await alice.inv.stamps.list(loomMatch);
    expect(listed.colors[0]).toMatchObject({ kind: "bead", beadId: b.id, hex: "#000080", label: "Navy" });
  });

  it("never blocks deleting a Bead, whose colour then comes back as a custom colour", async () => {
    const alice = await makeUser();
    const b = await cobalt(alice);
    await alice.inv.stamps.create(oneBead(b.id));

    await alice.inv.beads.remove(b.id);

    const [listed] = await alice.inv.stamps.list(loomMatch);
    expect(listed.colors).toEqual([{ kind: "custom", hex: "#1a2b9c", label: "Cobalt" }]);
  });

  it("gives a deleted Bead's custom colour a label a Design save takes", async () => {
    const alice = await makeUser();
    const b = await alice.inv.beads.create({ name: `${"n".repeat(79)}\u{1f48e}${"n".repeat(50)}` });
    await alice.inv.stamps.create(oneBead(b.id));
    await alice.inv.beads.remove(b.id);

    const [{ colors }] = await alice.inv.stamps.list(loomMatch);
    const palette = colors.map((c) => ({ ...c, symbol: "A" }));
    expect(designSaveSchema.safeParse({ revision: "r", cols: 1, rows: 1, grid: "0", mask: null, palette }).error).toBeUndefined();
    // Cut at the longest a label may be, without leaving half of the emoji.
    expect(colors[0].label).toBe("n".repeat(79));
  });

  // D1 binds at most 100 values in a statement: two Stamps of 62 Beads name more than that.
  it("lists Stamps that name more Beads than one query binds", async () => {
    const alice = await makeUser();
    const ids = Array.from({ length: 124 }, () => crypto.randomUUID());
    for (let i = 0; i < ids.length; i += 10) {
      await db.insert(bead).values(ids.slice(i, i + 10).map((id) => ({ id, userId: alice.id, name: id, colorHex: "#123456" })));
    }
    for (const half of [ids.slice(0, 62), ids.slice(62)]) {
      await alice.inv.stamps.create(motif({ cols: 62, rows: 1, cells: GRID_ALPHABET, colors: half.map(ofBead) }));
    }
    const listed = await alice.inv.stamps.list(loomMatch);
    expect(listed.flatMap((x) => x.colors).filter((c) => c.kind === "bead")).toHaveLength(124);
  });

  // The most one list can name: 100 Stamps have room for 6 200 colours, and a catalog holds 5 000 Beads.
  it("reads every Bead of the largest list, 5 000 of them", async () => {
    const alice = await makeUser();
    const ids = Array.from({ length: USER_CAPS.beads }, () => crypto.randomUUID());
    for (let i = 0; i < ids.length; i += 10) {
      await db.insert(bead).values(ids.slice(i, i + 10).map((id) => ({ id, userId: alice.id, name: id, colorHex: "#123456" })));
    }
    // Saved with another hex, so a colour that reads "#123456" came from its Bead.
    const stale = (beadId: string) => ({ kind: "bead" as const, beadId, hex: "#000000", brand: null, code: null, label: "old" });
    const rows = Array.from({ length: USER_CAPS.stamps }, (_, i) => ({
      userId: alice.id,
      name: "x",
      stitch: "loom" as const,
      drop: 1,
      cols: 50,
      rows: 1,
      cells: GRID_ALPHABET.slice(0, 50),
      fromFringe: false,
      colors: ids.slice(i * 50, (i + 1) * 50).map(stale),
    }));
    for (let i = 0; i < rows.length; i += 9) await db.insert(stamp).values(rows.slice(i, i + 9));

    const listed = (await alice.inv.stamps.list(loomMatch)).flatMap((x) => x.colors);
    expect(listed).toHaveLength(5_000);
    expect(listed.filter((c) => c.kind === "bead" && c.hex === "#123456")).toHaveLength(5_000);
  });
});

describe("the cap of 100 Stamps a user", () => {
  const refused = { code: "limit", field: "stamps", message: "You can have at most 100 stamps. Delete one to save another." };

  /** `n` Stamps straight into the table, to fill a user without 100 saves. */
  async function fill(userId: string, n: number) {
    const row = {
      userId,
      name: "x",
      stitch: "loom" as const,
      drop: 1,
      cols: 1,
      rows: 1,
      cells: "0",
      fromFringe: false,
      colors: [custom("#000000")],
    };
    for (let i = 0; i < n; i += 9) await db.insert(stamp).values(Array.from({ length: Math.min(9, n - i) }, () => row));
  }
  const stampCount = async (userId: string) => (await db.select().from(stamp).where(eq(stamp.userId, userId))).length;

  it("is 100", () => {
    expect(USER_CAPS.stamps).toBe(100);
  });

  it("takes the 100th and refuses the 101st, on any Stitch, without touching another user", async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    await fill(alice.id, 99);
    await alice.inv.stamps.create(motif({ stitch: "brick" }));
    await expect(alice.inv.stamps.create(motif({ stitch: "peyote" }))).rejects.toMatchObject(refused);
    expect(await stampCount(alice.id)).toBe(100);
    await expect(bob.inv.stamps.create(motif())).resolves.toBeTruthy();
  });

  it("cannot be passed by saves running at once", async () => {
    const alice = await makeUser();
    await fill(alice.id, 97);
    const saves = await Promise.allSettled(Array.from({ length: 12 }, () => alice.inv.stamps.create(motif())));
    expect(saves.filter((x) => x.status === "fulfilled")).toHaveLength(3);
    for (const x of saves) if (x.status === "rejected") expect(x.reason).toMatchObject(refused);
    expect(await stampCount(alice.id)).toBe(100);
  });

  it("still lets a full user rename and delete, and save again under it", async () => {
    const alice = await makeUser();
    await fill(alice.id, 100);
    const [one] = await alice.inv.stamps.list(loomMatch);
    await expect(alice.inv.stamps.rename(one.id, { name: "Renamed" })).resolves.toBeTruthy();
    await alice.inv.stamps.remove(one.id);
    await expect(alice.inv.stamps.create(motif())).resolves.toBeTruthy();
  });

  it("is what a smaller cap of the inventory holds saves to", async () => {
    const alice = await makeUser();
    const capped = inventory(db, alice.id, { caps: { stamps: 1 } });
    await capped.stamps.create(motif());
    await expect(capped.stamps.create(motif())).rejects.toMatchObject({ code: "limit", field: "stamps" });
  });

  it("goes with the account", async () => {
    const alice = await makeUser();
    await alice.inv.stamps.create(motif());
    await db.delete(user).where(eq(user.id, alice.id));
    expect(await stampCount(alice.id)).toBe(0);
  });
});

// Issue #255: placing a Stamp needs its colours' Beads, to put them on a Palette.
describe("one Stamp with the Beads of its colours", () => {
  const twoBeads = (ids: string[]) => motif({ colors: ids.map((beadId) => ({ kind: "bead" as const, beadId })) });

  it("decision 5: comes with each Bead still there, a deleted one's colour as a custom colour", async () => {
    const alice = await makeUser();
    const { bead: kept } = await makeBead(alice, { code: "TR-08-8" });
    const gone = await alice.inv.beads.create({ name: "Gone", colorHex: "#445566" });
    const saved = await alice.inv.stamps.create(twoBeads([kept.id, gone.id]));
    await alice.inv.beads.remove(gone.id);

    const { stamp: got, beads } = await alice.inv.stamps.get(saved.id);
    expect(got.colors).toEqual([saved.colors[0], { kind: "custom", hex: "#445566", label: "Gone" }]);
    expect(beads.map((b) => b.id)).toEqual([kept.id]);
  });

  it("is not found for another user, nor when it is gone", async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    const hers = await alice.inv.stamps.create(motif());

    await expect(bob.inv.stamps.get(hers.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(alice.inv.stamps.get("no-such-stamp")).rejects.toMatchObject({ code: "not_found" });
    expect((await alice.inv.stamps.get(hers.id)).stamp).toEqual(hers);
  });
});
