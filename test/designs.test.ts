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
import { beadInputSchema, beadUpdateSchema, designCreateSchema, designFilterSchema, designSettingsSchema } from "~/lib/schemas";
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
  await db.insert(user).values({ id, name: id, email: `${id}@example.com` }).onConflictDoNothing();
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
  designCreateSchema.parse({ name: "Strand", stitch: "stringing", bead: "round-11", cols: 1, rows: 20, cord: "wire", claspMm: "10", ...extra });

const custom = (symbol: string, hex = "#ff0000", label = "red") => ({ kind: "custom" as const, symbol, hex, label });
const beadRef = (beadId: string, symbol: string) => ({ kind: "bead" as const, beadId, symbol });

/** A save body based on the design's current revision. */
function body(d: { revision: string; cols: number; rows: number }, over: { grid?: string; palette?: unknown[]; mask?: string | null; cols?: number; rows?: number; revision?: string } = {}) {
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
  u.inv.beads.create(beadInputSchema.parse({ name: "Toho Round 11/0 Cobalt", sizeLabel: "11/0", colorHex: "#1a2b3c", manufacturerCode: `TR-${crypto.randomUUID().slice(0, 8)}`, ...extra }));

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

  it("the service refuses stringing with cols != 1, 30 001+ cells and an unknown bead key, even without the schema", async () => {
    const raw = (extra: Record<string, unknown>) => ({ name: "x", stitch: "loom", bead: "round-11", cols: 10, rows: 10, ...extra }) as never;
    await expectRefused(alice.inv.designs.create(raw({ stitch: "stringing", cols: 2 })));
    await expectRefused(alice.inv.designs.create(raw({ cols: 150, rows: 201 })));
    await expectRefused(alice.inv.designs.create(raw({ bead: "round-12" })));
    await expectRefused(alice.inv.designs.create(raw({ stitch: "peyote" })));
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
    const b = await newBead(alice, { lengthMm: "3" });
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
    expect((await alice.inv.designs.get(d.id))!.palette[0]).toMatchObject({ kind: "custom", symbol: "A", hex: "#ff0000", label: "red", bead: null });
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

    await expectCode(alice.inv.designs.save(d.id, body(d, { grid: "1....." , palette: [custom("A"), beadRef(b.id, "B")] })), "conflict");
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
    const b = await newBead(alice, { colorHex: "" });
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
      await expectCode(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef("no-such-bead", "A")] })), "invalid", "palette");
      await expectUnchanged(d);
    });

    it("A8 near miss: an id that is only a prefix of an owned bead's id -> invalid", async () => {
      const b = await newBead(alice);
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectCode(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [beadRef(b.id.slice(0, 8), "A")] })), "invalid", "palette");
      await expectUnchanged(d);
    });

    it("a duplicate beadId", async () => {
      const b = await newBead(alice);
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [beadRef(b.id, "A"), beadRef(b.id, "B")] })));
      await expectUnchanged(d);
    });

    it("a duplicate symbol", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "01", palette: [custom("A"), custom("A", "#00ff00")] })));
      await expectUnchanged(d);
    });

    it("a symbol outside SYMBOLS ('I', 'O', 'l', 'o')", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
      for (const s of ["I", "O", "l", "o", "AA", ""]) await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom(s)] })));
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
      for (const hex of ["red", "#fff", "#ff00001", "url(x)"]) await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A", hex)] })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { grid: "0.", palette: [custom("A", "#ff0000", "x".repeat(81))] })));
      await expectUnchanged(d);
    });

    it("2a: changed cols/rows", async () => {
      const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 2 }));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 4, rows: 1, grid: "...." })));
      await expectRefused(alice.inv.designs.save(d.id, body(d, { cols: 1, rows: 4, grid: "...." })));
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
      const results = await Promise.allSettled(grids.map((grid) => alice.inv.designs.save(d.id, body(d, { grid, palette: [custom("A")] }))));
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
