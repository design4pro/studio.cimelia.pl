/**
 * Design service (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.1, §3.9, §3.11; §6 "test/designs.test.ts";
 * acceptance A1, A7, A8, A9, A11, A14, A35). D1 integration. Every test that reads or writes user data has a
 * second user who must not see or change the first user's rows.
 *
 * Errors: the service parses the save body with designSaveSchema (§3.9 step 1), so a shape error may come back
 * as a ZodError; the route maps both to 400. Tests that only need "refused" accept either; the bead-ownership
 * tests (A8) require InventoryError("invalid", field "palette").
 */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { SYMBOLS } from "~/lib/beading/palette";
import { beadUpdateSchema, designCreateSchema, designFilterSchema, designSettingsSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { designService, MAX_DESIGNS_PER_USER, type DesignDeps } from "~/server/inventory/designs";

const db = createDb(env.DB);

/** Generic Round 11/0 geometry (research §1.1): D 2.1 mm, H 1.43 mm. Literals, not recomputed. */
const D11 = 2.1;
const H11 = 1.43;

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}
async function expectCode(p: Promise<unknown>, code: string, field?: string) {
  const e = await errorOf(p);
  expect(e).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe(code);
  if (field) expect((e as InventoryError).field).toBe(field);
}
/** Refused as bad input: InventoryError("invalid") or the schema's ZodError. */
async function expectRefused(p: Promise<unknown>) {
  const e = await errorOf(p);
  const ok = (e instanceof InventoryError && e.code === "invalid") || e instanceof ZodError;
  expect(ok, `got ${String(e)}`).toBe(true);
}

const loomInput = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({ name: "Loom cuff", stitch: "loom", bead: "round-11", cols: 10, rows: 50, claspMm: "10", ...extra });
const stringInput = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({
    name: "Strand",
    stitch: "stringing",
    bead: "round-11",
    cols: 1,
    rows: 20,
    cord: "wire",
    claspMm: "10",
    ...extra,
  });

const custom = (symbol: string, hex = "#ff0000", label = "red") => ({ kind: "custom" as const, symbol, hex, label });
const beadRef = (beadId: string, symbol: string) => ({ kind: "bead" as const, beadId, symbol });

/** A save body based on the design's current revision. */
function body(
  d: { revision: string; cols: number; rows: number },
  over: { grid?: string; palette?: unknown[]; mask?: string | null; cols?: number; rows?: number; revision?: string } = {},
) {
  const cols = over.cols ?? d.cols;
  const rows = over.rows ?? d.rows;
  return {
    revision: over.revision ?? d.revision,
    cols,
    rows,
    grid: over.grid ?? ".".repeat(cols * rows),
    mask: over.mask ?? null,
    palette: over.palette ?? [],
  } as never;
}
/** Grid string: the given prefix, then empty cells up to `cells`. */
const gridStr = (prefix: string, cells: number) => prefix + ".".repeat(cells - prefix.length);

const newBead = (u: U, extra: Record<string, unknown> = {}) =>
  u.inv.beads.create({
    name: "Toho Round 11/0 Cobalt",
    sizeLabel: "11/0",
    colorHex: "#1a2b3c",
    manufacturerCode: `TR-${crypto.randomUUID().slice(0, 8)}`,
    ...extra,
  });

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("migration 0002 (A1)", () => {
  it("only creates the design table (user_id FK on delete cascade) and its two indexes", () => {
    const migration = env.TEST_MIGRATIONS.find((m) => m.queries.some((q) => /CREATE TABLE [`"]?design[`"]?\s*\(/i.test(q)));
    expect(migration, "a migration creates the design table").toBeTruthy();
    const sql = migration!.queries.join("\n");
    expect(sql).toMatch(/FOREIGN KEY \([`"]?user_id[`"]?\) REFERENCES [`"]?user[`"]?\([`"]?id[`"]?\)[^\n]*ON DELETE cascade/i);
    expect(sql).toMatch(/design_user_updated_idx/);
    expect(sql).toMatch(/design_user_collection_idx/);
    expect(sql).toMatch(/[`"]?beadwork_length_mm[`"]? real NOT NULL/i);
    expect(sql).not.toMatch(/DROP TABLE/i);
    expect(sql).not.toMatch(/__new_/);
    expect(sql).not.toMatch(/INSERT/i);
    for (const q of migration!.queries) {
      const statement = q.replace(/^\s*--[^\n]*$/gm, "").trim();
      if (!statement) continue;
      expect(statement).toMatch(/^(CREATE TABLE [`"]?design[`"]?|CREATE INDEX [`"]?design_)/i);
    }
  });
});

describe("create", () => {
  it("stores an empty grid of the right length, an empty palette and a revision", async () => {
    const d = await alice.inv.designs.create(loomInput());
    expect(d).toMatchObject({ name: "Loom cuff", stitch: "loom", beadSize: "11/0", beadShape: "round", cols: 10, rows: 50, mask: null });
    expect(d.grid).toBe(".".repeat(500));
    expect(d.palette).toEqual([]);
    expect(typeof d.revision).toBe("string");
    expect(d.revision.length).toBeGreaterThan(0);
    const doc = await alice.inv.designs.get(d.id);
    expect(doc?.palette).toEqual([]);
    expect(doc?.grid).toBe(".".repeat(500));
  });

  it("a cylinder bead key stores bead_shape cylinder", async () => {
    const d = await alice.inv.designs.create(loomInput({ bead: "cyl-11" }));
    expect(d).toMatchObject({ beadSize: "11/0", beadShape: "cylinder" });
  });

  it("two creates get different revisions and ids", async () => {
    const a = await alice.inv.designs.create(loomInput());
    const b = await alice.inv.designs.create(loomInput());
    expect(a.id).not.toBe(b.id);
    expect(a.revision).not.toBe(b.revision);
  });

  it("the service refuses stringing with cols != 1, 30 001+ cells, an unknown bead key and an unknown stitch, even without the schema", async () => {
    const raw = (extra: Record<string, unknown>) =>
      ({ name: "x", stitch: "loom", bead: "round-11", cols: 10, rows: 10, ...extra }) as never;
    await expectRefused(alice.inv.designs.create(raw({ stitch: "stringing", cols: 2 })));
    await expectRefused(alice.inv.designs.create(raw({ cols: 150, rows: 201 })));
    await expectRefused(alice.inv.designs.create(raw({ bead: "round-12" })));
    // Phase 3a (§3.7) accepts peyote and brick, so the stitch refusal uses a stitch that is not one of the four.
    await expectRefused(alice.inv.designs.create(raw({ stitch: "kite" })));
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
  });

  it("near miss: exactly 30 000 cells is accepted", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 150, rows: 200 }));
    expect(d.grid).toHaveLength(30_000);
  });

  it("the schema refuses the same inputs", () => {
    expect(designCreateSchema.safeParse({ name: "x", stitch: "stringing", bead: "round-11", cols: 2, rows: 10 }).success).toBe(false);
    expect(designCreateSchema.safeParse({ name: "x", stitch: "loom", bead: "round-11", cols: 150, rows: 201 }).success).toBe(false);
    expect(designCreateSchema.safeParse({ name: "x", stitch: "loom", bead: "round-12", cols: 1, rows: 1 }).success).toBe(false);
  });
});

describe("create with a grid and a palette (spec #60, ticket #67)", () => {
  const total = async (u: U) => (await u.inv.designs.list(designFilterSchema.parse({}))).total;

  it("decision 8: stores them in one request, with the Bead's own colour, code and name", async () => {
    const bead = await newBead(alice, { name: "Cobalt", colorHex: "#1a2b3c", manufacturerCode: "TR-48" });

    const made = await alice.inv.designs.create(
      loomInput({ cols: 3, rows: 2, grid: "01..10", palette: [beadRef(bead.id, "A"), custom("B", "#ff0000", "red")] }),
    );

    const doc = await alice.inv.designs.get(made.id);
    expect(doc).toMatchObject({ name: "Loom cuff", stitch: "loom", beadSize: "11/0", beadShape: "round", cols: 3, rows: 2 });
    expect(doc?.grid).toBe("01..10");
    expect(doc?.palette).toMatchObject([
      { kind: "bead", beadId: bead.id, symbol: "A", hex: "#1a2b3c", code: "TR-48", label: "Cobalt" },
      { kind: "custom", symbol: "B", hex: "#ff0000", label: "red" },
    ]);
    // The list card's preview shows the pattern, not an empty grid.
    const [card] = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs;
    expect(card.preview).toMatchObject({ cells: "01..10", colors: ["#1a2b3c", "#ff0000"] });
  });

  const pattern = (palette: unknown[], grid = "0.....") => ({
    name: "x",
    stitch: "loom",
    bead: "round-11",
    cols: 3,
    rows: 2,
    grid,
    palette,
  });
  const create = (u: U, input: object) => u.inv.designs.create(input as never);

  it("decision 8: another user's Bead is refused, as is one that does not exist, and no design is left", async () => {
    const bobs = await newBead(bob);
    const mine = await newBead(alice);

    await expectCode(create(alice, pattern([beadRef(bobs.id, "A")])), "invalid", "palette");
    await expectCode(create(alice, pattern([beadRef(mine.id, "A"), beadRef(bobs.id, "B")])), "invalid", "palette");
    await expectCode(create(alice, pattern([beadRef(crypto.randomUUID(), "A")])), "invalid", "palette");

    expect(await total(alice)).toBe(0);
    expect(await total(bob)).toBe(0);
  });

  it("decision 8: a Bead that goes between the check and the write takes the new design with it", async () => {
    const bobs = await newBead(bob);
    // The friendly check is fooled, so only the check in the database can refuse.
    const getMany: DesignDeps["getMany"] = async () => [bobs];
    const designs = designService(db, alice.id, { getMany });

    await expectCode(designs.create(pattern([beadRef(bobs.id, "A")]) as never), "invalid", "palette");

    expect(await total(alice)).toBe(0);
  });

  it("spec #105: a create takes one Bead in two Palette entries, as a save does", async () => {
    const bead = await newBead(alice);

    const made = await create(alice, pattern([beadRef(bead.id, "A"), beadRef(bead.id, "B")], "01...."));

    expect((await alice.inv.designs.get(made.id))!.palette).toMatchObject([
      { beadId: bead.id, symbol: "A" },
      { beadId: bead.id, symbol: "B" },
    ]);
  });

  it("decision 8: validates the grid and the palette like a save, and leaves no design behind", async () => {
    const bead = await newBead(alice);
    const sixtyThree = Array.from({ length: 63 }, (_, i) => custom(SYMBOLS[i % 62]));
    const refused = [
      pattern([custom("A")], "0...."), // one cell short
      pattern([custom("A")], "0......"), // one cell over
      pattern([custom("A")], "1....."), // one past the palette
      pattern([custom("A")], "?....."), // outside the grid alphabet
      pattern([], "0....."),
      pattern([custom("I")]), // not one of the chart symbols
      pattern([custom("A"), custom("A")]),
      pattern([beadRef(bead.id, "A"), beadRef(bead.id, "A")]),
      pattern(sixtyThree),
      { ...pattern([custom("A")]), palette: "not json" },
      { ...pattern([custom("A")], ".".repeat(150 * 201)), cols: 150, rows: 201 }, // over 30 000 cells
    ];
    for (const input of refused) await expectRefused(create(alice, input));
    expect(await total(alice)).toBe(0);
  });

  it("decision 8: near miss: the largest pattern, 30 000 cells in 62 colours, is accepted", async () => {
    const beads = await Promise.all(Array.from({ length: 62 }, () => newBead(alice)));
    const palette = beads.map((b, i) => beadRef(b.id, SYMBOLS[i]));
    const grid = "z".repeat(30_000); // index 61, the last colour

    const made = await create(alice, { ...pattern(palette, grid), cols: 150, rows: 200 });

    expect(made.grid).toBe(grid);
    expect(made.palette).toHaveLength(62);
  });

  it("decision 8: the cap of designs holds for a pattern too", async () => {
    await seedDesigns(alice.id, MAX_DESIGNS_PER_USER);

    await expectCode(create(alice, pattern([custom("A")])), "limit");
    expect(await total(alice)).toBe(MAX_DESIGNS_PER_USER);
  });
});

describe("list", () => {
  const all = (extra: Record<string, unknown> = {}) => designFilterSchema.parse(extra);

  it("newest first by updated_at", async () => {
    const a = await alice.inv.designs.create(loomInput({ name: "A" }));
    await sleep(5);
    const b = await alice.inv.designs.create(loomInput({ name: "B" }));
    expect((await alice.inv.designs.list(all())).designs.map((d) => d.id)).toEqual([b.id, a.id]);
    await sleep(5);
    await alice.inv.designs.updateSettings(a.id, designSettingsSchema.parse({ name: "A2" }));
    expect((await alice.inv.designs.list(all())).designs.map((d) => d.id)).toEqual([a.id, b.id]);
  });

  it("q matches name and collection; '%' and '_' are literal (near misses)", async () => {
    await alice.inv.designs.create(loomInput({ name: "Sale 100%" }));
    await alice.inv.designs.create(loomInput({ name: "Sale 1000" }));
    await alice.inv.designs.create(loomInput({ name: "a_b" }));
    await alice.inv.designs.create(loomInput({ name: "axb" }));
    await alice.inv.designs.create(loomInput({ name: "Plain", collection: "Summer" }));
    const names = async (q: string) => (await alice.inv.designs.list(all({ q }))).designs.map((d) => d.name).sort();
    expect(await names("100%")).toEqual(["Sale 100%"]);
    expect(await names("a_b")).toEqual(["a_b"]);
    expect(await names("Summer")).toEqual(["Plain"]);
    expect(await names("Sale")).toEqual(["Sale 100%", "Sale 1000"]);
  });

  it("paging: total counts every match, limit and offset pick the page", async () => {
    for (const n of ["1", "2", "3"]) await alice.inv.designs.create(loomInput({ name: n }));
    const p1 = await alice.inv.designs.list(all({ limit: 2, offset: 0 }));
    expect(p1.total).toBe(3);
    expect(p1.designs).toHaveLength(2);
    const p2 = await alice.inv.designs.list(all({ limit: 2, offset: 2 }));
    expect(p2.total).toBe(3);
    expect(p2.designs).toHaveLength(1);
  });

  it("only the user's designs", async () => {
    await alice.inv.designs.create(loomInput({ name: "Alice's" }));
    const bobList = await bob.inv.designs.list(all());
    expect(bobList.total).toBe(0);
    expect(bobList.designs).toEqual([]);
    expect((await bob.inv.designs.list(all({ q: "Alice" }))).total).toBe(0);
  });

  it("summaries have preview and finishedLengthMm, and no grid", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 3, rows: 2 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "000...", palette: [custom("A", "#FF0000")] }));
    const [s] = (await alice.inv.designs.list(all())).designs;
    expect(s).not.toHaveProperty("grid");
    expect(s.preview).toEqual({ cols: 3, rows: 2, cells: "000...", colors: ["#ff0000"] });
    expect(typeof s.finishedLengthMm).toBe("number");
    expect(s).toMatchObject({ id: d.id, name: d.name, stitch: "loom", beadSize: "11/0", beadShape: "round", cols: 3, rows: 2 });
  });
});

describe("finishedLengthMm (A35)", () => {
  const summary = async (id: string) => (await alice.inv.designs.list(designFilterSchema.parse({}))).designs.find((d) => d.id === id)!;

  it("a new loom design: rows x D + clasp", async () => {
    const d = await alice.inv.designs.create(loomInput({ rows: 50, claspMm: "10" }));
    expect((await summary(d.id)).finishedLengthMm).toBeCloseTo(50 * D11 + 10, 6);
  });

  it("a new stringing design: just the clasp", async () => {
    const d = await alice.inv.designs.create(stringInput({ claspMm: "10" }));
    expect((await summary(d.id)).finishedLengthMm).toBeCloseTo(10, 6);
  });

  it("after a save that paints stringing beads it grows by their lengths (a bead's own H, else the design's H)", async () => {
    const b = await newBead(alice, { lengthMm: 3 });
    const d = await alice.inv.designs.create(stringInput({ claspMm: "10" }));
    await alice.inv.designs.save(d.id, body(d, { grid: gridStr("001", 20), palette: [custom("A"), beadRef(b.id, "B")] }));
    expect((await summary(d.id)).finishedLengthMm).toBeCloseTo(10 + 2 * H11 + 3, 6);
  });

  it("updateSettings changing the clasp changes it by the same amount, with no save and no new revision", async () => {
    const d = await alice.inv.designs.create(loomInput({ rows: 50, claspMm: "10" }));
    const before = (await summary(d.id)).finishedLengthMm;
    const updated = await alice.inv.designs.updateSettings(d.id, designSettingsSchema.parse({ claspMm: "25" }));
    expect(updated.revision).toBe(d.revision);
    expect((await summary(d.id)).finishedLengthMm).toBeCloseTo(before + 15, 6);
  });

  it("a null clasp counts as 0", async () => {
    const d = await alice.inv.designs.create(loomInput({ rows: 50, claspMm: "10" }));
    await alice.inv.designs.updateSettings(d.id, designSettingsSchema.parse({ claspMm: "" }));
    expect((await alice.inv.designs.get(d.id))?.claspMm).toBeNull();
    expect((await summary(d.id)).finishedLengthMm).toBeCloseTo(50 * D11, 6);
  });
});

describe("get", () => {
  it("bead entries show the bead's current name and colour after the bead is edited", async () => {
    const b = await newBead(alice, { name: "Cobalt", colorHex: "#1a2b3c" });
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id, "A")] }));
    await alice.inv.beads.update(b.id, beadUpdateSchema.parse({ name: "Cobalt 2", colorHex: "#445566" }));
    const doc = await alice.inv.designs.get(d.id);
    const entry = doc!.palette[0];
    expect(entry.kind).toBe("bead");
    expect(entry.bead).toMatchObject({ id: b.id, name: "Cobalt 2", colorHex: "#445566", archived: false });
  });

  it("an archived bead shows archived: true and keeps working", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id, "A")] }));
    await alice.inv.beads.setArchived(b.id, true);
    const doc = await alice.inv.designs.get(d.id);
    expect(doc!.palette[0].bead?.archived).toBe(true);
    expect(doc!.grid).toBe("0.");
  });

  it("a custom entry has bead null", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A")] }));
    expect((await alice.inv.designs.get(d.id))!.palette[0]).toMatchObject({
      kind: "custom",
      symbol: "A",
      hex: "#ff0000",
      label: "red",
      bead: null,
    });
  });

  it("an unknown id gives null", async () => {
    expect(await alice.inv.designs.get("no-such-design")).toBeNull();
  });
});

describe("save", () => {
  it("stores grid and palette and returns a new revision; the old revision then gets conflict", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput({ cols: 3, rows: 2 }));
    const r = await alice.inv.designs.save(d.id, body(d, { grid: "01....", palette: [custom("A"), beadRef(b.id, "B")] }));
    expect(r.revision).not.toBe(d.revision);
    expect(r.updatedAt).toBeInstanceOf(Date);
    const doc = await alice.inv.designs.get(d.id);
    expect(doc).toMatchObject({ grid: "01....", revision: r.revision });
    expect(doc!.palette.map((p) => [p.kind, p.symbol])).toEqual([
      ["custom", "A"],
      ["bead", "B"],
    ]);
    expect(await alice.inv.designs.revision(d.id)).toBe(r.revision);

    await expectCode(alice.inv.designs.save(d.id, body(d, { grid: "1.....", palette: [custom("A"), beadRef(b.id, "B")] })), "conflict");
    expect((await alice.inv.designs.get(d.id))!.grid).toBe("01....");
  });

  it("a save on the new revision works", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    const r1 = await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A")] }));
    const r2 = await alice.inv.designs.save(d.id, body({ ...d, revision: r1.revision }, { grid: "00", palette: [custom("A")] }));
    expect(r2.revision).not.toBe(r1.revision);
    expect((await alice.inv.designs.get(d.id))!.grid).toBe("00");
  });

  it("A14: bead entry copies come from the bead row even when the input carries other hex/code/label", async () => {
    const b = await newBead(alice, { name: "Real name", colorHex: "#abcdef", manufacturerCode: "TR-11-REAL" });
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(
      d.id,
      body(d, { grid: "0.", palette: [{ kind: "bead", beadId: b.id, symbol: "A", hex: "#000000", code: "HACK", label: "hacked" }] }),
    );
    const entry = (await alice.inv.designs.get(d.id))!.palette[0];
    expect(entry).toMatchObject({ kind: "bead", beadId: b.id, symbol: "A", hex: "#abcdef", code: "TR-11-REAL", label: "Real name" });
  });

  it("A14: a bead with no colour gets NO_COLOR_HEX", async () => {
    const b = await newBead(alice, { colorHex: null });
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id, "A")] }));
    expect((await alice.inv.designs.get(d.id))!.palette[0].hex).toBe("#9ca3af");
  });

  it("A14: extra keys (userId, preview, id) are ignored", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    const fakePreview = { cols: 1, rows: 1, cells: "z", colors: ["#123456"] };
    await alice.inv.designs.save(d.id, {
      ...(body(d, { grid: "00", palette: [custom("A")] }) as object),
      userId: bob.id,
      id: "hijacked",
      preview: fakePreview,
      beadworkLengthMm: 9999,
    } as never);
    expect(await bob.inv.designs.get(d.id)).toBeNull();
    expect((await bob.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
    expect(await alice.inv.designs.get("hijacked")).toBeNull();
    const [s] = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs;
    expect(s.id).toBe(d.id);
    expect(s.preview).toEqual({ cols: 2, rows: 1, cells: "00", colors: ["#ff0000"] });
    expect(s.finishedLengthMm).toBeLessThan(9999);
  });

  it("spec #105: one Bead in two Palette entries is saved, each entry with its own symbol", async () => {
    const b = await newBead(alice, { name: "Cobalt", colorHex: "#1a2b3c" });
    const d = await alice.inv.designs.create(loomInput({ cols: 3, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "01.", palette: [beadRef(b.id, "A"), beadRef(b.id, "B")] }));
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.grid).toBe("01.");
    expect(doc.palette).toMatchObject([
      { kind: "bead", beadId: b.id, symbol: "A", hex: "#1a2b3c", label: "Cobalt" },
      { kind: "bead", beadId: b.id, symbol: "B", hex: "#1a2b3c", label: "Cobalt" },
    ]);
    // The bead delete dialog still counts the design once.
    expect(await alice.inv.beads.usage(b.id)).toEqual({ count: 1, names: ["Loom cuff"] });
  });

  describe("refuses, and changes nothing", () => {
    async function expectUnchanged(d: { id: string; revision: string }) {
      const doc = await alice.inv.designs.get(d.id);
      expect(doc!.revision).toBe(d.revision);
      expect(doc!.palette).toEqual([]);
    }

    it("A8: another user's bead id -> invalid (field palette)", async () => {
      const bobsBead = await newBead(bob);
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectCode(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(bobsBead.id, "A")] })), "invalid", "palette");
      await expectUnchanged(d);
    });

    it("A8: an unknown bead id -> invalid (field palette)", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectCode(
        alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef("no-such-bead", "A")] })),
        "invalid",
        "palette",
      );
      await expectUnchanged(d);
    });

    it("A8 near miss: an id that is only a prefix of an owned bead's id -> invalid", async () => {
      const b = await newBead(alice);
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectCode(
        alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id.slice(0, 8), "A")] })),
        "invalid",
        "palette",
      );
      await expectUnchanged(d);
    });

    it("a duplicate symbol on two entries of one Bead", async () => {
      const b = await newBead(alice);
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [beadRef(b.id, "A"), beadRef(b.id, "A")] })));
      await expectUnchanged(d);
    });

    it("a duplicate symbol", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [custom("A"), custom("A", "#00ff00")] })));
      await expectUnchanged(d);
    });

    it("a symbol outside SYMBOLS ('I', 'O', 'l', 'o')", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      for (const s of ["I", "O", "l", "o", "AA", ""])
        await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom(s)] })));
      await expectUnchanged(d);
    });

    it("a grid index >= palette length; a grid of the wrong length; a character outside the alphabet", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [custom("A")] })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0", palette: [custom("A")] })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0..", palette: [custom("A")] })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0-", palette: [custom("A")] })));
      await expectUnchanged(d);
    });

    it("a custom hex that is not #rrggbb, and a label over 80 characters", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      for (const hex of ["red", "#fff", "#ff00001", "url(x)"])
        await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A", hex)] })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A", "#ff0000", "x".repeat(81))] })));
      await expectUnchanged(d);
    });

    // Replaces the 2a test "changed cols/rows": plan rev 4 §3.15.4 allows a resize on save. What stays refused is a
    // new size whose grid or mask does not match it (2b resize tests are in "2b save: resize").
    it("2b: a new size whose grid has the old length", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 2 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 3, rows: 2, grid: "...." })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 2, rows: 3, grid: "...." })));
      await expectUnchanged(d);
    });

    it("2a: a non-null mask", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { mask: "10" })));
      await expectUnchanged(d);
    });
  });

  it("near miss: symbols 'A' and 'a' together are allowed (symbols compare exactly)", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [custom("A"), custom("a", "#00ff00")] }));
    expect((await alice.inv.designs.get(d.id))!.palette.map((p) => p.symbol)).toEqual(["A", "a"]);
  });

  it("near miss: an explicit mask of null is accepted in 2a", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await expect(alice.inv.designs.save(d.id, body(d, { mask: null }))).resolves.toBeTruthy();
  });

  it("A9: two saves at once with the same base revision: one fulfilled, one conflict; the stored grid is the winner's", async () => {
    for (let round = 0; round < 5; round++) {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      const grids = ["0.", ".0"];
      const results = await Promise.allSettled(
        grids.map((grid) => alice.inv.designs.save(d.id, body(d, { grid, palette: [custom("A")] }))),
      );
      const won = results.findIndex((r) => r.status === "fulfilled");
      const lost = results.findIndex((r) => r.status === "rejected");
      expect(won, `round ${round}`).toBeGreaterThanOrEqual(0);
      expect(lost, `round ${round}`).toBeGreaterThanOrEqual(0);
      const reason = (results[lost] as PromiseRejectedResult).reason;
      expect(reason).toBeInstanceOf(InventoryError);
      expect((reason as InventoryError).code).toBe("conflict");
      const doc = await alice.inv.designs.get(d.id);
      expect(doc!.grid).toBe(grids[won]);
      expect(doc!.revision).toBe((results[won] as PromiseFulfilledResult<{ revision: string }>).value.revision);
    }
  });

  it("A11: a save that adds a bead and a delete of that bead at once never leave a palette naming a deleted bead (20 runs)", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    for (let run = 0; run < 20; run++) {
      const b = await newBead(alice);
      const base = (await alice.inv.designs.revision(d.id))!;
      await Promise.allSettled([
        alice.inv.designs.save(d.id, body({ ...d, revision: base }, { grid: "0.", palette: [beadRef(b.id, "A")] })),
        alice.inv.beads.remove(b.id),
      ]);
      const exists = (await alice.inv.beads.get(b.id)) !== null;
      const named = (await alice.inv.designs.get(d.id))!.palette.some((p) => p.kind === "bead" && p.beadId === b.id);
      expect({ run, exists, named }).toEqual({ run, exists: named, named });
      // Reset the palette so the next run's delete is not blocked by this bead.
      if (named) {
        const rev = (await alice.inv.designs.revision(d.id))!;
        await alice.inv.designs.save(d.id, body({ ...d, revision: rev }));
      }
    }
  });

  it("unknown design id -> not_found", async () => {
    await expectCode(alice.inv.designs.save("no-such-design", body({ revision: "x", cols: 1, rows: 1 })), "not_found");
  });
});

describe("revision", () => {
  it("returns the current revision, null for an unknown id", async () => {
    const d = await alice.inv.designs.create(loomInput());
    expect(await alice.inv.designs.revision(d.id)).toBe(d.revision);
    expect(await alice.inv.designs.revision("no-such-design")).toBeNull();
  });
});

describe("updateSettings", () => {
  it("changes the fields and does not change revision or grid", async () => {
    const d = await alice.inv.designs.create(stringInput());
    await alice.inv.designs.save(d.id, body(d, { grid: gridStr("0", 20), palette: [custom("A")] }));
    const before = (await alice.inv.designs.get(d.id))!;
    const u = await alice.inv.designs.updateSettings(
      d.id,
      designSettingsSchema.parse({ name: "Renamed", collection: "Summer", wristCm: "16,5", easeCm: "1", claspMm: "5", cord: "elastic" }),
    );
    expect(u).toMatchObject({ name: "Renamed", collection: "Summer", wristCm: 16.5, easeCm: 1, claspMm: 5, cord: "elastic" });
    const after = (await alice.inv.designs.get(d.id))!;
    expect(after.revision).toBe(before.revision);
    expect(after.grid).toBe(before.grid);
    expect(after.palette).toEqual(before.palette);
  });

  it("an update with no fields returns the row (no set({}) crash)", async () => {
    const d = await alice.inv.designs.create(loomInput({ name: "Same" }));
    const u = await alice.inv.designs.updateSettings(d.id, designSettingsSchema.parse({}));
    expect(u).toMatchObject({ id: d.id, name: "Same", revision: d.revision });
  });

  it("does not take server-owned fields", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.updateSettings(d.id, { name: "x", grid: "00", revision: "mine", userId: bob.id, cols: 9 } as never);
    const after = (await alice.inv.designs.get(d.id))!;
    expect(after).toMatchObject({ grid: "..", revision: d.revision, cols: 2, userId: alice.id });
  });

  it("unknown id -> not_found", async () => {
    await expectCode(alice.inv.designs.updateSettings("no-such-design", designSettingsSchema.parse({ name: "x" })), "not_found");
  });
});

describe("duplicate", () => {
  it("new id and revision, same grid and palette, the given name", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1, collection: "Summer" }));
    await alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [custom("A"), beadRef(b.id, "B")] }));
    const src = (await alice.inv.designs.get(d.id))!;
    const copy = await alice.inv.designs.duplicate(d.id, "Loom cuff (copy)");
    expect(copy.id).not.toBe(d.id);
    expect(copy.revision).not.toBe(src.revision);
    expect(copy).toMatchObject({ name: "Loom cuff (copy)", grid: "01", cols: 2, rows: 1, collection: "Summer", userId: alice.id });
    const copyDoc = (await alice.inv.designs.get(copy.id))!;
    expect(copyDoc.palette.map(({ bead: _b, ...p }) => p)).toEqual(src.palette.map(({ bead: _b, ...p }) => p));
    // The source is unchanged.
    expect((await alice.inv.designs.get(d.id))!.revision).toBe(src.revision);
  });
});

describe("remove", () => {
  it("deletes the design", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await alice.inv.designs.remove(d.id);
    expect(await alice.inv.designs.get(d.id)).toBeNull();
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
  });

  it("unknown id -> not_found", async () => {
    await expectCode(alice.inv.designs.remove("no-such-design"), "not_found");
  });
});

describe("cross-user isolation (A7)", () => {
  it("Bob cannot get, save, revision, updateSettings, duplicate or remove Alice's design", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1, name: "Alice's" }));
    await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A")] }));
    const rev = (await alice.inv.designs.revision(d.id))!;

    expect(await bob.inv.designs.get(d.id)).toBeNull();
    expect(await bob.inv.designs.revision(d.id)).toBeNull();
    await expectCode(bob.inv.designs.save(d.id, body({ ...d, revision: rev }, { grid: "00", palette: [custom("A")] })), "not_found");
    await expectCode(bob.inv.designs.updateSettings(d.id, designSettingsSchema.parse({ name: "hacked" })), "not_found");
    await expectCode(bob.inv.designs.duplicate(d.id, "stolen"), "not_found");
    await expectCode(bob.inv.designs.remove(d.id), "not_found");

    const after = (await alice.inv.designs.get(d.id))!;
    expect(after).toMatchObject({ name: "Alice's", grid: "0.", revision: rev });
    expect((await bob.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(1);
  });

  it("Bob's list never shows Alice's designs, even with a matching q", async () => {
    await alice.inv.designs.create(loomInput({ name: "Shared name" }));
    const mine = await bob.inv.designs.create(loomInput({ name: "Shared name" }));
    const list = await bob.inv.designs.list(designFilterSchema.parse({ q: "Shared" }));
    expect(list.total).toBe(1);
    expect(list.designs.map((d) => d.id)).toEqual([mine.id]);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 2a security fixes (security-auditor findings; implementer brief items 1 and 2).

/**
 * Seeds `n` designs for `userId` with one INSERT … SELECT over a recursive CTE (2 bound parameters), so the
 * limit tests stay fast. The rows are minimal but valid: a 1 × 1 empty loom grid, empty palette.
 */
async function seedDesigns(userId: string, n: number) {
  if (n <= 0) return;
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
const totalOf = async (u: U) => (await u.inv.designs.list(designFilterSchema.parse({}))).total;

describe("save: the SQL bead-ownership clause, reached through the getMany seam", () => {
  // The friendly check (step 2) would catch both cases first with the real getMany. The stub makes it pass,
  // so the refusal can only come from `not exists (… json_each … b.user_id = userId …)` in the UPDATE (step 4).
  // Seam: designService(db, userId, deps) with deps.getMany (implementer brief item 1, like beadService's deps).
  const withGetMany = (userId: string, getMany: DesignDeps["getMany"]) => designService(db, userId, { getMany });

  it("(a) getMany returns another user's bead -> invalid (field palette); revision and palette unchanged", async () => {
    const bobsBead = await newBead(bob);
    const [bobsRow] = await bob.inv.beads.getMany([bobsBead.id]);
    expect(bobsRow?.id).toBe(bobsBead.id);
    let calls = 0;
    const svc = withGetMany(alice.id, async () => {
      calls++;
      return [bobsRow!];
    });
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await expectCode(svc.save(d.id, body(d, { grid: "0.", palette: [beadRef(bobsBead.id, "A")] })), "invalid", "palette");
    expect(calls, "the stubbed getMany must be used by save").toBeGreaterThan(0);
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.revision).toBe(d.revision);
    expect(doc.palette).toEqual([]);
    expect(doc.grid).toBe("..");
  });

  it("(b) the bead is deleted after the lookup -> invalid (field palette); revision and palette unchanged", async () => {
    const b = await newBead(alice);
    let calls = 0;
    const svc = withGetMany(alice.id, async (ids) => {
      calls++;
      const rows = await alice.inv.beads.getMany(ids);
      await alice.inv.beads.remove(b.id); // gone between the lookup and the write
      return rows;
    });
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await expectCode(svc.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id, "A")] })), "invalid", "palette");
    expect(calls, "the stubbed getMany must be used by save").toBeGreaterThan(0);
    expect(await alice.inv.beads.get(b.id)).toBeNull();
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.revision).toBe(d.revision);
    expect(doc.palette).toEqual([]);
  });

  it("near miss: the same stubbed service saves the user's own existing bead", async () => {
    const b = await newBead(alice);
    const svc = withGetMany(alice.id, (ids) => alice.inv.beads.getMany(ids));
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    const r = await svc.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id, "A")] }));
    expect(r.revision).not.toBe(d.revision);
    expect((await alice.inv.designs.get(d.id))!.palette[0]).toMatchObject({ kind: "bead", beadId: b.id });
  });
});

describe("design limit per user", () => {
  it("MAX_DESIGNS_PER_USER is 500", () => {
    expect(MAX_DESIGNS_PER_USER).toBe(500);
  });

  it("with 499 designs create succeeds (500); the next create and duplicate give limit and add no row", async () => {
    await seedDesigns(alice.id, 499);
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    expect(await totalOf(alice)).toBe(500);
    await expectCode(alice.inv.designs.create(loomInput({ name: "One too many" })), "limit");
    await expectCode(alice.inv.designs.duplicate(d.id, "Copy too many"), "limit");
    expect(await totalOf(alice)).toBe(500);
    const names = (await alice.inv.designs.list(designFilterSchema.parse({ q: "too many" }))).total;
    expect(names).toBe(0);
  });

  it("near miss: with 499 designs duplicate succeeds (500)", async () => {
    await seedDesigns(alice.id, 498);
    const d = await alice.inv.designs.create(loomInput());
    expect(await totalOf(alice)).toBe(499);
    const copy = await alice.inv.designs.duplicate(d.id, "Copy 500");
    expect(copy.userId).toBe(alice.id);
    expect(await totalOf(alice)).toBe(500);
  });

  it("near miss: another user's designs don't count; Bob at 500 is refused, Alice at 499 is not", async () => {
    await seedDesigns(bob.id, 500);
    await seedDesigns(alice.id, 499);
    expect(await totalOf(bob)).toBe(500);
    await expectCode(bob.inv.designs.create(loomInput()), "limit");
    const d = await alice.inv.designs.create(loomInput());
    expect(d.userId).toBe(alice.id);
    expect(await totalOf(alice)).toBe(500);
    expect(await totalOf(bob)).toBe(500);
  });
});

// =============================================================================================
// Phase 2b (plan rev 4, §3.15.1, §3.15.4; §6 2b "test/designs.test.ts"; acceptance B6, B11, B14, B16, A35).
// =============================================================================================

describe("2b save: resize", () => {
  it("a new size within the limits stores cols, rows, the grid and the mask", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 2 }));
    // 4 × 3 = 12 cells; cells 0 and 7 locked -> "BC" (cell i is bit i % 6 of character floor(i / 6)).
    await alice.inv.designs.save(d.id, body(d, { cols: 4, rows: 3, grid: gridStr("0", 12), palette: [custom("A")], mask: "BC" }));
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc).toMatchObject({ cols: 4, rows: 3, grid: gridStr("0", 12), mask: "BC" });
    const [s] = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs;
    expect(s).toMatchObject({ cols: 4, rows: 3 });
    expect(s.preview).toMatchObject({ cols: 4, rows: 3 });
  });

  it("exactly at the limits (150 × 200 = 30 000 cells) is accepted", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 10, rows: 10 }));
    await alice.inv.designs.save(d.id, body(d, { cols: 150, rows: 200 }));
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ cols: 150, rows: 200 });
  });

  it("near misses over the limits are refused and change nothing: 151 columns, 1 001 rows, 150 × 201 cells", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 2 }));
    await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 151, rows: 1 })));
    await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 1, rows: 1001 })));
    await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 150, rows: 201 })));
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ cols: 2, rows: 2, revision: d.revision });
  });

  it("resize length bug: after adding 10 rows the finished length is the new size's, not the old one (A35)", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 10, rows: 50, claspMm: "10" }));
    await alice.inv.designs.save(d.id, body(d, { cols: 10, rows: 60 }));
    const fresh = await alice.inv.designs.create(loomInput({ cols: 10, rows: 60, claspMm: "10" }));
    const all = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs;
    const resized = all.find((s) => s.id === d.id)!.finishedLengthMm;
    expect(resized).toBeCloseTo(all.find((s) => s.id === fresh.id)!.finishedLengthMm, 6);
    expect(resized).toBeCloseTo(60 * D11 + 10, 6);
    // Near miss: not the old 50-row length.
    expect(resized).not.toBeCloseTo(50 * D11 + 10, 3);
  });

  it("stringing: a save with cols 2 -> invalid (field cols), nothing changes", async () => {
    const d = await alice.inv.designs.create(stringInput());
    await expectCode(alice.inv.designs.save(d.id, body(d, { cols: 2, rows: 10 })), "invalid", "cols");
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ cols: 1, rows: 20, revision: d.revision });
  });

  it("near miss: stringing with more beads and cols 1 is accepted", async () => {
    const d = await alice.inv.designs.create(stringInput());
    await alice.inv.designs.save(d.id, body(d, { cols: 1, rows: 25 }));
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "stringing", cols: 1, rows: 25 });
  });

  it("stitch, bead size and bead shape never change on save, even if the body carries them", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 2 }));
    await alice.inv.designs.save(d.id, {
      ...(body(d, { cols: 3, rows: 2 }) as object),
      stitch: "stringing",
      beadSize: "8/0",
      beadShape: "cylinder",
    } as never);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "loom", beadSize: "11/0", beadShape: "round", cols: 3 });
  });
});

describe("2b save: mask (F1, B14)", () => {
  it("a full mask of 30 000 cells (5 000 characters) is stored as sent", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 150, rows: 200 }));
    const mask = "_".repeat(5000);
    await alice.inv.designs.save(d.id, body(d, { mask }));
    expect((await alice.inv.designs.get(d.id))!.mask).toBe(mask);
  });

  it("an all-zero mask is stored as null", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 3, rows: 4 }));
    await alice.inv.designs.save(d.id, body(d, { mask: "AA" }));
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.mask).toBeNull();
    expect(doc.revision).not.toBe(d.revision);
  });

  it("a saved mask is replaced by the next save (and cleared by null)", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 3, rows: 4 }));
    const r1 = await alice.inv.designs.save(d.id, body(d, { mask: "BA" }));
    expect((await alice.inv.designs.get(d.id))!.mask).toBe("BA");
    await alice.inv.designs.save(d.id, body({ ...d, revision: r1.revision }, { mask: null }));
    expect((await alice.inv.designs.get(d.id))!.mask).toBeNull();
  });

  describe("refused, and nothing changes", () => {
    // 7 cells (7 × 1): 2 characters; the second character may only use bit 0 (cell 6).
    const seven = () => alice.inv.designs.create(loomInput({ cols: 7, rows: 1 }));
    const cases: [string, string][] = [
      ["one character short", "B"],
      ["one character long", "BAA"],
      ["'+' (standard base64, outside base64url)", "B+"],
      ["'/' (standard base64)", "/A"],
      ["'=' padding", "B="],
      ["a space", "B "],
      ["a bit set after the last cell", "AC"],
      ["the 2a format, one '0'/'1' per cell", "1000000"],
    ];
    for (const [name, mask] of cases) {
      it(name, async () => {
        const d = await seven();
        await expectRefused(alice.inv.designs.save(d.id, body(d, { mask })));
        const doc = (await alice.inv.designs.get(d.id))!;
        expect(doc.revision).toBe(d.revision);
        expect(doc.mask).toBeNull();
      });
    }

    it("near miss: the same 7 cells with only cell 6 locked ('AB') is accepted", async () => {
      const d = await seven();
      await alice.inv.designs.save(d.id, body(d, { mask: "AB" }));
      expect((await alice.inv.designs.get(d.id))!.mask).toBe("AB");
    });

    it("a mask whose length fits the old size but not the new one is refused", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 6, rows: 1 })); // 1 character
      await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 7, rows: 1, mask: "B" }))); // 7 cells need 2
      expect((await alice.inv.designs.get(d.id))!.cols).toBe(6);
    });
  });
});

/** Writes a palette straight into the design row, as if a bead had gone missing behind the service's back. */
async function forcePalette(designId: string, palette: unknown[]) {
  await env.DB.prepare("update design set palette = ?1 where id = ?2").bind(JSON.stringify(palette), designId).run();
}
/** Every bead id named by any of the user's designs that has no bead row of that user. */
async function danglingBeads(u: U) {
  const { designs } = await u.inv.designs.list(designFilterSchema.parse({ limit: 100 }));
  const out: string[] = [];
  for (const s of designs) {
    const doc = (await u.inv.designs.get(s.id))!;
    for (const p of doc.palette) if (p.kind === "bead" && !(await u.inv.beads.get(p.beadId))) out.push(`${s.id}:${p.beadId}`);
  }
  return out;
}

describe("2b duplicate (F4, B16)", () => {
  it("a copy has the source's grid, mask, palette and size", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput({ cols: 4, rows: 3 }));
    await alice.inv.designs.save(
      d.id,
      body(d, { cols: 5, rows: 3, grid: gridStr("01", 15), palette: [custom("A"), beadRef(b.id, "B")], mask: "BCA" }),
    );
    const src = (await alice.inv.designs.get(d.id))!;
    const copy = await alice.inv.designs.duplicate(d.id, "Copy");
    expect(copy).toMatchObject({ name: "Copy", cols: 5, rows: 3, grid: src.grid, mask: "BCA", userId: alice.id });
    expect(copy.id).not.toBe(d.id);
    expect(copy.revision).not.toBe(src.revision);
    const copyDoc = (await alice.inv.designs.get(copy.id))!;
    expect(copyDoc.palette.map(({ bead: _b, ...p }) => p)).toEqual(src.palette.map(({ bead: _b, ...p }) => p));
    expect(copyDoc.beadworkLengthMm).toBeCloseTo(src.beadworkLengthMm, 6);
  });

  it("a source whose palette names a deleted bead -> invalid (field palette), and no copy is written", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await forcePalette(d.id, [{ kind: "bead", beadId: "ghost-bead", symbol: "A", hex: "#000000", code: null, label: "Ghost" }]);
    const before = (await alice.inv.designs.list(designFilterSchema.parse({}))).total;
    await expectCode(alice.inv.designs.duplicate(d.id, "Copy"), "invalid", "palette");
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(before);
  });

  it("a source whose palette names another user's bead -> invalid (field palette), no copy", async () => {
    const bobsBead = await newBead(bob);
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await forcePalette(d.id, [{ kind: "bead", beadId: bobsBead.id, symbol: "A", hex: "#000000", code: null, label: "Bob's" }]);
    await expectCode(alice.inv.designs.duplicate(d.id, "Copy"), "invalid", "palette");
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(1);
  });

  it("near miss: custom colours only, and an existing own bead, duplicate fine", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [custom("A"), beadRef(b.id, "B")] }));
    await expect(alice.inv.designs.duplicate(d.id, "Copy")).resolves.toMatchObject({ grid: "01" });
  });

  it("another user's design -> not_found, and Bob gets no row", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await expectCode(bob.inv.designs.duplicate(d.id, "Stolen"), "not_found");
    expect((await bob.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(1);
  });

  it("race: a save that drops bead X, a delete of X and a duplicate, at once (20 runs) never leave a design naming a deleted bead", async () => {
    const outcomes = new Set<string>();
    for (let run = 0; run < 20; run++) {
      const x = await newBead(alice);
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1, name: `Race ${run}` }));
      const withX = await alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(x.id, "A")] }));
      const results = await Promise.allSettled([
        alice.inv.designs.save(d.id, body({ ...d, revision: withX.revision }, { grid: "..", palette: [] })),
        alice.inv.beads.remove(x.id),
        alice.inv.designs.duplicate(d.id, `Race ${run} copy`),
      ]);
      outcomes.add(results.map((r) => r.status[0]).join(""));
      expect(await danglingBeads(alice), `run ${run}`).toEqual([]);
    }
    // Not an assertion on timing; the set is in the failure message if a later change breaks the rule.
    expect(outcomes.size).toBeGreaterThan(0);
  }, 60_000);
});

describe("2b collections and the collection filter (B11, R21)", () => {
  it("collections(): only the user's, each name once, 'Lato' and 'lato' are two entries, no null", async () => {
    for (const collection of ["Lato", "lato", "Lato", "Zima"]) await alice.inv.designs.create(loomInput({ collection }));
    await alice.inv.designs.create(loomInput());
    await bob.inv.designs.create(loomInput({ collection: "Bob only" }));
    expect([...(await alice.inv.designs.collections())].sort()).toEqual(["Lato", "Zima", "lato"].sort());
    expect(await bob.inv.designs.collections()).toEqual(["Bob only"]);
  });

  it("list({ collection: 'Lato' }) is exact: no 'lato' (near miss), no 'Lato 2', no 'Lat'", async () => {
    const want = await alice.inv.designs.create(loomInput({ name: "in Lato", collection: "Lato" }));
    for (const collection of ["lato", "Lato 2", "Lat", "LATO"])
      await alice.inv.designs.create(loomInput({ name: `in ${collection}`, collection }));
    const r = await alice.inv.designs.list(designFilterSchema.parse({ collection: "Lato" }));
    expect(r.designs.map((d) => d.id)).toEqual([want.id]);
    expect(r.total).toBe(1);
  });

  it("another user's collection name shows none of their designs", async () => {
    await bob.inv.designs.create(loomInput({ collection: "Bob only" }));
    const r = await alice.inv.designs.list(designFilterSchema.parse({ collection: "Bob only" }));
    expect(r.total).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Phase 3a: peyote and brick (plan docs/plans/beadbrush-parity-phase-3a.md §3.7, §6 "test/designs.test.ts", G14, G15).

/** Generic Cylinder 11/0 geometry (plan §3.6 example): D 1.6 mm, H 1.3 mm. Literals, not recomputed. */
const D_CYL11 = 1.6;
const H_CYL11 = 1.3;

describe("3a: peyote and brick designs (G14)", () => {
  const stitchInput = (stitch: "peyote" | "brick", extra: Record<string, unknown> = {}) =>
    designCreateSchema.parse({ name: `${stitch} cuff`, stitch, bead: "cyl-11", cols: 10, rows: 10, claspMm: "10", ...extra });
  const raw = (extra: Record<string, unknown>) => ({ name: "x", stitch: "peyote", bead: "cyl-11", cols: 10, rows: 10, ...extra }) as never;

  it("creates a peyote design and reads it back with stitch peyote (get and list; P6: no migration)", async () => {
    const d = await alice.inv.designs.create(stitchInput("peyote"));
    expect(d).toMatchObject({ stitch: "peyote", beadSize: "11/0", beadShape: "cylinder", cols: 10, rows: 10 });
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "peyote", cols: 10, rows: 10, grid: ".".repeat(100) });
    const [s] = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs;
    expect(s).toMatchObject({ id: d.id, stitch: "peyote" });
  });

  it("creates a brick design and reads it back with stitch brick", async () => {
    const d = await alice.inv.designs.create(stitchInput("brick"));
    expect(d).toMatchObject({ stitch: "brick", cols: 10, rows: 10 });
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "brick" });
  });

  it("a refused create lists every failing field in `fields`, `field` is the first", async () => {
    const e = await errorOf(alice.inv.designs.create(raw({ name: "", stitch: "peyote", cols: 1 })));
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).field).toBe("name");
    expect(Object.keys((e as InventoryError).fields ?? {}).sort()).toEqual(["cols", "name"]);
  });

  it("create with cols 1 -> invalid, field cols, for peyote and brick (service without the schema); nothing is stored", async () => {
    for (const stitch of ["peyote", "brick"]) {
      await expectCode(alice.inv.designs.create(raw({ stitch, cols: 1 })), "invalid", "cols");
    }
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
  });

  it("the schema refuses cols 1 for peyote and brick on the cols path; near miss: cols 2 passes", () => {
    for (const stitch of ["peyote", "brick"]) {
      const r = designCreateSchema.safeParse({ name: "x", stitch, bead: "cyl-11", cols: 1, rows: 10 });
      expect(r.success, stitch).toBe(false);
      expect(r.error!.issues.map((i) => i.path.join("."))).toContain("cols");
      expect(designCreateSchema.safeParse({ name: "x", stitch, bead: "cyl-11", cols: 2, rows: 10 }).success, `${stitch} cols 2`).toBe(true);
    }
  });

  it("near miss: loom keeps cols 1 (minCols is per stitch)", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 1, rows: 5 }));
    expect(d).toMatchObject({ stitch: "loom", cols: 1 });
  });

  it('an unknown stitch ("kite") is refused by the schema and by the service; near miss "Peyote" (case) too', async () => {
    for (const stitch of ["kite", "Peyote", "peyote "]) {
      expect(designCreateSchema.safeParse({ name: "x", stitch, bead: "cyl-11", cols: 10, rows: 10 }).success, stitch).toBe(false);
      await expectRefused(alice.inv.designs.create(raw({ stitch })));
    }
    expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
  });

  it("save with cols 1 -> invalid, field cols, for peyote and brick; nothing changes", async () => {
    for (const stitch of ["peyote", "brick"] as const) {
      const d = await alice.inv.designs.create(stitchInput(stitch, { cols: 4, rows: 3 }));
      await expectCode(alice.inv.designs.save(d.id, body(d, { cols: 1, rows: 3 })), "invalid", "cols");
      expect(await alice.inv.designs.get(d.id), stitch).toMatchObject({ cols: 4, rows: 3, revision: d.revision });
    }
  });

  it("near miss: save with cols 2 on peyote and brick is accepted", async () => {
    for (const stitch of ["peyote", "brick"] as const) {
      const d = await alice.inv.designs.create(stitchInput(stitch, { cols: 4, rows: 3 }));
      await alice.inv.designs.save(d.id, body(d, { cols: 2, rows: 3 }));
      expect(await alice.inv.designs.get(d.id), stitch).toMatchObject({ stitch, cols: 2, rows: 3 });
    }
  });

  it("save of a 10 × 10 peyote (cylinder 11/0) stores beadworkLengthMm = rows·D + D/2 = 16.8", async () => {
    const d = await alice.inv.designs.create(stitchInput("peyote"));
    await alice.inv.designs.save(d.id, body(d, { grid: gridStr("00", 100), palette: [custom("A")] }));
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.beadworkLengthMm).toBeCloseTo(16.8, 6);
    expect(doc.beadworkLengthMm).toBeCloseTo(10 * D_CYL11 + D_CYL11 / 2, 6);
    // Near miss: not the loom length rows·D = 16.
    expect(doc.beadworkLengthMm).not.toBeCloseTo(10 * D_CYL11, 3);
    const [s] = (await alice.inv.designs.list(designFilterSchema.parse({}))).designs;
    expect(s.finishedLengthMm).toBeCloseTo(16.8 + 10, 6);
  });

  it("save of a 10 × 10 brick (cylinder 11/0) stores beadworkLengthMm = rows·H = 13", async () => {
    const d = await alice.inv.designs.create(stitchInput("brick"));
    await alice.inv.designs.save(d.id, body(d, { grid: gridStr("00", 100), palette: [custom("A")] }));
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.beadworkLengthMm).toBeCloseTo(13, 6);
    expect(doc.beadworkLengthMm).toBeCloseTo(10 * H_CYL11, 6);
    expect(doc.beadworkLengthMm).not.toBeCloseTo(10 * D_CYL11, 3);
  });

  it("a new peyote design already stores the peyote length (create uses the real stitch too)", async () => {
    const d = await alice.inv.designs.create(stitchInput("peyote"));
    expect(d.beadworkLengthMm).toBeCloseTo(16.8, 6);
  });

  it("a save never changes the stitch: a peyote body carrying stitch loom stays peyote", async () => {
    const d = await alice.inv.designs.create(stitchInput("peyote", { cols: 4, rows: 3 }));
    await alice.inv.designs.save(d.id, { ...(body(d) as object), stitch: "loom" } as never);
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "peyote" });
  });

  it("duplicate keeps the stitch (peyote and brick), grid and stored length", async () => {
    for (const stitch of ["peyote", "brick"] as const) {
      const d = await alice.inv.designs.create(stitchInput(stitch, { cols: 4, rows: 3 }));
      await alice.inv.designs.save(d.id, body(d, { grid: gridStr("0", 12), palette: [custom("A")] }));
      const src = (await alice.inv.designs.get(d.id))!;
      const copy = await alice.inv.designs.duplicate(d.id, `${stitch} copy`);
      expect(copy, stitch).toMatchObject({ stitch, cols: 4, rows: 3, grid: src.grid, userId: alice.id });
      expect(copy.beadworkLengthMm).toBeCloseTo(src.beadworkLengthMm, 6);
    }
  });

  it("user B cannot get, save, duplicate or remove user A's peyote design; A's design is unchanged", async () => {
    const d = await alice.inv.designs.create(stitchInput("peyote", { cols: 4, rows: 3 }));
    await alice.inv.designs.save(d.id, body(d, { grid: gridStr("0", 12), palette: [custom("A")] }));
    const rev = (await alice.inv.designs.revision(d.id))!;

    expect(await bob.inv.designs.get(d.id)).toBeNull();
    await expectCode(
      bob.inv.designs.save(d.id, body({ ...d, revision: rev }, { grid: gridStr("00", 12), palette: [custom("A")] })),
      "not_found",
    );
    // Also with a size that the peyote rules would refuse: not_found, not a field error that confirms the row exists.
    await expectCode(bob.inv.designs.save(d.id, body({ ...d, revision: rev }, { cols: 1, rows: 3 })), "not_found");
    await expectCode(bob.inv.designs.duplicate(d.id, "stolen"), "not_found");
    await expectCode(bob.inv.designs.remove(d.id), "not_found");

    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "peyote", grid: gridStr("0", 12), revision: rev });
    expect((await bob.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
  });
});

describe("3a: loom and stringing stored lengths unchanged (G15)", () => {
  it("loom 10 × 10 round 11/0 still stores rows·D = 21 after a save; stringing still stores the beads' lengths", async () => {
    const l = await alice.inv.designs.create(loomInput({ cols: 10, rows: 10 }));
    await alice.inv.designs.save(l.id, body(l, { grid: gridStr("0", 100), palette: [custom("A")] }));
    expect((await alice.inv.designs.get(l.id))!.beadworkLengthMm).toBeCloseTo(10 * D11, 6);
    const s = await alice.inv.designs.create(stringInput({ rows: 4 }));
    await alice.inv.designs.save(s.id, body(s, { grid: "00..", palette: [custom("A")] }));
    expect((await alice.inv.designs.get(s.id))!.beadworkLengthMm).toBeCloseTo(2 * H11, 6);
  });
});

// Phase 3a size limits for peyote and brick (security audit gap; plan §3.1–§3.2, §6). The limits are literals
// taken from app/lib/beading/grid.ts on 2026-12-04: MAX_COLS 150, MAX_ROWS 1000, MAX_CELLS 30 000. 150 × 1000
// is over the cell limit, so "full size" is checked on each axis at the cell limit: 150 × 200 and 30 × 1000.
describe("3a: peyote and brick at the full size limit", () => {
  const raw = (stitch: string, cols: number, rows: number) => ({ name: "limit", stitch, bead: "cyl-11", cols, rows }) as never;

  for (const stitch of ["peyote", "brick"] as const) {
    it(`${stitch}: create at max cols (150 × 200 = 30 000 cells) and at max rows (30 × 1000) succeeds and stores stitch ${stitch}`, async () => {
      for (const [cols, rows] of [
        [150, 200],
        [30, 1000],
      ]) {
        const d = await alice.inv.designs.create(raw(stitch, cols, rows));
        expect(d).toMatchObject({ stitch, cols, rows });
        expect(d.grid).toHaveLength(cols * rows);
        const back = await alice.inv.designs.get(d.id);
        expect(back).toMatchObject({ stitch, cols, rows });
        expect(back!.grid).toHaveLength(30_000);
      }
      const { designs, total } = await alice.inv.designs.list(designFilterSchema.parse({}));
      expect(total).toBe(2);
      expect(designs.every((s) => s.stitch === stitch)).toBe(true);
    });

    it(`${stitch}: one more col or row is refused by the schema and by the service; nothing is stored`, async () => {
      const over: [number, number, string][] = [
        [151, 1, "cols over MAX_COLS"],
        [151, 198, "cols over MAX_COLS, under the cell limit"],
        [2, 1001, "rows over MAX_ROWS"],
        [150, 201, "one more row at max cols (30 150 cells)"],
        [31, 1000, "one more col at max rows (31 000 cells)"],
      ];
      for (const [cols, rows, why] of over) {
        expect(designCreateSchema.safeParse({ name: "limit", stitch, bead: "cyl-11", cols, rows }).success, why).toBe(false);
        await expectRefused(alice.inv.designs.create(raw(stitch, cols, rows)));
      }
      expect((await alice.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
    });
  }

  it("userId isolation: bob does not see, read or change alice's max-size peyote design", async () => {
    const d = await alice.inv.designs.create(raw("peyote", 150, 200));
    expect((await bob.inv.designs.list(designFilterSchema.parse({}))).total).toBe(0);
    expect(await bob.inv.designs.get(d.id)).toBeNull();
    await expectCode(bob.inv.designs.save(d.id, body(d, { grid: "0" + ".".repeat(29_999), palette: [custom("A")] })), "not_found");
    await expectCode(bob.inv.designs.remove(d.id), "not_found");
    expect(await alice.inv.designs.get(d.id)).toMatchObject({ stitch: "peyote", cols: 150, rows: 200, revision: d.revision });
  });
});
