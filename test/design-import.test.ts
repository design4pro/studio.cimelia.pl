/**
 * `designs.importDesign` (spec #42, ticket #47; ADR 0011): a Design file becomes a new Design of the signed-in user.
 * D1 integration in workerd. Seam A of the spec. The pure file module has its own tests (test/design-file.test.ts);
 * what is proved here is the service's part: the brand + code match against the user's own Beads, the refusals,
 * the cap, and the row that is written. Every test that reads user data has a second user who must not be seen.
 */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { SYMBOLS } from "~/lib/beading/palette";
import { toDesignFile, type DesignFile } from "~/lib/beading/design-file";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { bead, design } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";
import { MAX_DESIGNS_PER_USER } from "~/server/inventory/designs";
import { makeBead, makeUser, type U } from "./design-materials-fixtures";

const db = createDb(env.DB);

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}
async function expectCode(p: Promise<unknown>, code: string) {
  const e = await errorOf(p);
  expect(e).toBeInstanceOf(InventoryError);
  expect((e as InventoryError).code).toBe(code);
  return e as InventoryError;
}

type Entry = DesignFile["palette"][number];
const custom = (symbol: string, hex = "#c0392b", label = "Red"): Entry => ({ kind: "custom", symbol, hex, label });
const beadColour = (symbol: string, brand: string | undefined, code: string | undefined, hex = "#123456", label = "File label"): Entry => ({
  kind: "bead",
  symbol,
  hex,
  label,
  ...(brand !== undefined ? { brand } : {}),
  ...(code !== undefined ? { code } : {}),
});

/** A valid 4 × 3 loom file; every key can be overridden. The grid uses colours 0 and 1. */
function file(over: Partial<DesignFile> = {}): DesignFile {
  return {
    format: "cimelia-design",
    version: 3,
    name: "Imported cuff",
    stitch: "loom",
    bead: "round-11",
    cols: 4,
    rows: 3,
    drop: 1,
    fringeRows: 0,
    grid: "01.01.01.01.",
    mask: null,
    palette: [custom("A"), custom("B", "#2980b9", "Blue")],
    wrist: 16.5,
    ease: 1.5,
    clasp: 12,
    cord: null,
    ending: "square",
    warpShown: false,
    warpHex: null,
    collection: "Summer",
    ...over,
  };
}

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("imp-alice");
  bob = await makeUser("imp-bob");
});

describe("importDesign: a new Design from a file", () => {
  it("creates a Design with the file's pattern and settings, a new id and revision, and no Progress or Deduction", async () => {
    const { id, unmatched } = await alice.inv.designs.importDesign(file());
    expect(unmatched).toEqual([]);
    const d = await alice.inv.designs.get(id);
    expect(d).toMatchObject({
      id,
      name: "Imported cuff",
      stitch: "loom",
      beadSize: "11/0",
      beadShape: "round",
      cols: 4,
      rows: 3,
      grid: "01.01.01.01.",
      mask: null,
      wristCm: 16.5,
      easeCm: 1.5,
      claspMm: 12,
      cord: null,
      collection: "Summer",
      trackerState: null,
    });
    expect(d!.palette.map((p) => [p.kind, p.symbol, p.hex, p.label])).toEqual([
      ["custom", "A", "#c0392b", "Red"],
      ["custom", "B", "#2980b9", "Blue"],
    ]);
    expect(await alice.inv.designs.isDeducted(id)).toBe(false);
    expect(await alice.inv.designs.revision(id)).toEqual(expect.any(String));
  });

  it("the new Design is listed with a preview and a finished length", async () => {
    const { id } = await alice.inv.designs.importDesign(file());
    const listed = (await alice.inv.designs.list({ limit: 24, offset: 0 })).designs.find((x) => x.id === id)!;
    expect(listed.preview).toBeTruthy();
    // 3 rows of 11/0 round beads (2.1 mm) + the 12 mm clasp: the length is worked out, not copied from the file.
    expect(listed.finishedLengthMm).toBeCloseTo(3 * 2.1 + 12, 5);
  });

  it("two imports of one file make two Designs with different ids and revisions (never overwrites)", async () => {
    const a = await alice.inv.designs.importDesign(file());
    const b = await alice.inv.designs.importDesign(file());
    expect(a.id).not.toBe(b.id);
    expect(await alice.inv.designs.revision(a.id)).not.toBe(await alice.inv.designs.revision(b.id));
  });

  it("decision Q5: keeps the name when the user already has a Design with that name", async () => {
    await alice.inv.designs.create(designCreateSchema.parse({ name: "Imported cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3 }));
    const { id } = await alice.inv.designs.importDesign(file());
    expect((await alice.inv.designs.get(id))!.name).toBe("Imported cuff");
  });

  it("imports a peyote file with its locked cells (mask) and a stringing file with its cord", async () => {
    const mask = "BA";
    const peyote = await alice.inv.designs.importDesign(file({ stitch: "peyote", bead: "cyl-11", cols: 4, rows: 3, mask, cord: null }));
    const p = (await alice.inv.designs.get(peyote.id))!;
    expect(p).toMatchObject({ stitch: "peyote", beadSize: "11/0", beadShape: "cylinder", mask: "BA" });
    const stringing = await alice.inv.designs.importDesign(
      file({ stitch: "stringing", bead: "round-8", cols: 1, rows: 3, grid: "0..", cord: "elastic", wrist: 16, clasp: 0 }),
    );
    expect(await alice.inv.designs.get(stringing.id)).toMatchObject({ stitch: "stringing", cols: 1, rows: 3, cord: "elastic" });
  });
});

describe("importDesign: matching colours to the user's own Beads (decisions Q2, Q14, Q15, Q18)", () => {
  it("a colour that names a Bead of the user links to it and takes its hex, code and label from the Bead row", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    await alice.inv.beads.update(bead.id, { colorHex: "#aa00aa" });
    const { id, unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "TR-08", "#123456", "Name in the file"), custom("B")] }),
    );
    expect(unmatched).toEqual([]);
    const d = (await alice.inv.designs.get(id))!;
    expect(d.palette[0]).toMatchObject({ kind: "bead", beadId: bead.id, symbol: "A", hex: "#aa00aa", code: "TR-08", label: "Bead TR-08" });
    expect(d.palette[1]).toMatchObject({ kind: "custom", symbol: "B" });
  });

  it("near miss: the brand's case differs (TOHO vs toho) and it still matches", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    const { id, unmatched } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", "toho", "TR-08"), custom("B")] }));
    expect(unmatched).toEqual([]);
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({ kind: "bead", beadId: bead.id });
  });

  it("near miss: a code with spaces around it matches (the file's code is trimmed)", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    // The file's own text is not trimmed here on purpose: readDesignFile trims it, the match sees "TR-08".
    const { id } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", " TOHO ", "  TR-08  "), custom("B")] }));
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({ kind: "bead", beadId: bead.id });
  });

  it("near miss: a different code is a custom colour with the file's hex and label, and it comes back in `unmatched`", async () => {
    await makeBead(alice, { code: "TR-08" });
    const { id, unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "TR-09", "#abcdef", "Pale blue"), custom("B")] }),
    );
    expect(unmatched).toEqual([{ symbol: "A", label: "Pale blue", hex: "#abcdef", brand: "TOHO", code: "TR-09" }]);
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({
      kind: "custom",
      symbol: "A",
      hex: "#abcdef",
      label: "Pale blue",
    });
  });

  it("near miss: the code matches but the brand is another one (Miyuki vs TOHO) is custom, no guessing across brands", async () => {
    await makeBead(alice, { code: "TR-08" });
    const { unmatched } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", "Miyuki", "TR-08"), custom("B")] }));
    expect(unmatched).toHaveLength(1);
  });

  it("decision Q14 (user decided 2026-12-06): a code that differs only in case matches, as the brand and the item and bead lookups do", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    const { id, unmatched } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", "TOHO", "tr-08"), custom("B")] }));
    expect(unmatched).toEqual([]);
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({ kind: "bead", beadId: bead.id, code: "TR-08" });
  });

  it("decision Q14: a brand and code written with Polish capitals match the same text (SQL lower folds ASCII only, on both sides)", async () => {
    const { bead } = await makeBead(alice, { code: "ŁÓDŹ-1", brand: "ŻÓŁW" });
    const { unmatched, id } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", "ŻÓŁW", "ŁÓDŹ-1"), custom("B")] }));
    expect(unmatched).toEqual([]);
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({ beadId: bead.id });
  });

  it("near miss: a code that differs by more than case (TR-08 vs TR-80, TR-8) is still custom", async () => {
    await makeBead(alice, { code: "TR-08" });
    const { unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "tr-80"), beadColour("B", "TOHO", "TR-8")] }),
    );
    expect(unmatched.map((u) => u.symbol)).toEqual(["A", "B"]);
  });

  it("decision Q14: two Beads that differ only in case (made outside the service, which refuses it): brand written the same way wins, then code written the same way, then the lowest id", async () => {
    // `beads.create` refuses a second bead whose brand + code match case-insensitively, so the rows go in directly.
    const row = (id: string, brand: string, code: string) => ({
      id,
      userId: alice.id,
      name: `${brand} ${code}`,
      brand,
      manufacturerCode: code,
    });
    await db.insert(bead).values([row("b-2", "TOHO", "TR-08"), row("b-1", "toho", "TR-08"), row("b-3", "TOHO", "tr-08")]);
    const pick = async (brand: string, code: string) => {
      const { id } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", brand, code), custom("B")] }));
      return ((await alice.inv.designs.get(id))!.palette[0] as { beadId: string }).beadId;
    };
    expect(await pick("toho", "TR-08")).toBe("b-1");
    expect(await pick("TOHO", "TR-08")).toBe("b-2");
    expect(await pick("TOHO", "tr-08")).toBe("b-3");
    // Neither brand nor code is written the same way as a row's: the lowest id.
    expect(await pick("Toho", "Tr-08")).toBe("b-1");
  });

  it("spec #105 story 49: control characters and lone surrogates are dropped from a colour's label before it is shortened", async () => {
    const { id } = await alice.inv.designs.importDesign(
      file({ palette: [custom("A", "#c0392b", "R\u0001e\ud800d\u009f"), custom("B", "#2980b9", `\u0000${"x".repeat(200)}\udfff`)] }),
    );

    expect((await alice.inv.designs.get(id))!.palette.map((p) => p.label)).toEqual(["Red", "x".repeat(80)]);
    await expectCode(alice.inv.designs.importDesign(file({ palette: [custom("A", "#c0392b", "\u0001\u0002"), custom("B")] })), "invalid");
  });

  it("near miss: a colour with no brand is custom, even when a Bead has that code", async () => {
    await makeBead(alice, { code: "TR-08" });
    const { id, unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", undefined, "TR-08", "#abcdef", "No brand"), custom("B")] }),
    );
    expect(unmatched).toEqual([{ symbol: "A", label: "No brand", hex: "#abcdef", brand: null, code: "TR-08" }]);
    expect((await alice.inv.designs.get(id))!.palette[0].kind).toBe("custom");
  });

  it("near miss: a brand but no code is custom", async () => {
    await makeBead(alice, { code: "TR-08" });
    const { unmatched } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", "TOHO", undefined), custom("B")] }));
    expect(unmatched).toEqual([{ symbol: "A", label: "File label", hex: "#123456", brand: "TOHO", code: null }]);
  });

  it("an archived Bead matches (decision Q15)", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    await alice.inv.beads.setArchived(bead.id, true);
    const { id, unmatched } = await alice.inv.designs.importDesign(file({ palette: [beadColour("A", "TOHO", "TR-08"), custom("B")] }));
    expect(unmatched).toEqual([]);
    expect((await alice.inv.designs.get(id))!.palette[0]).toMatchObject({ kind: "bead", beadId: bead.id });
  });

  it("a colour of kind custom stays custom and is not listed as unmatched, even when it carries nothing to match", async () => {
    const { unmatched } = await alice.inv.designs.importDesign(file());
    expect(unmatched).toEqual([]);
  });

  it("spec #105 story 43 (ADR 0011): two colours that resolve to one Bead are both that Bead, and the export imports again", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    const { id, unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "TR-08"), beadColour("B", "toho", " TR-08 ")] }),
    );
    const both = [
      { kind: "bead", beadId: bead.id, symbol: "A" },
      { kind: "bead", beadId: bead.id, symbol: "B" },
    ];
    expect(unmatched).toEqual([]);
    expect((await alice.inv.designs.get(id))!.palette).toMatchObject(both);

    const exported = await alice.inv.designs.exportDesign(id);
    expect(exported).toMatchObject({ version: 3, grid: "01.01.01.01." });
    expect(exported.palette).toMatchObject([
      { kind: "bead", symbol: "A", brand: "TOHO", code: "TR-08" },
      { kind: "bead", symbol: "B", brand: "TOHO", code: "TR-08" },
    ]);
    const again = await alice.inv.designs.importDesign(JSON.parse(JSON.stringify(exported)));
    expect(again.unmatched).toEqual([]);
    expect((await alice.inv.designs.get(again.id))!.palette).toMatchObject(both);
  });

  it("near miss: two colours that name two different Beads are fine", async () => {
    await makeBead(alice, { code: "TR-08" });
    await makeBead(alice, { code: "TR-09" });
    const { unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "TR-08"), beadColour("B", "TOHO", "TR-09")] }),
    );
    expect(unmatched).toEqual([]);
  });

  it("near miss: two colours with the same code and no Bead are both custom, not a clash", async () => {
    const { unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "NOPE"), beadColour("B", "TOHO", "NOPE")] }),
    );
    expect(unmatched.map((u) => u.symbol)).toEqual(["A", "B"]);
  });

  it("a full palette of 62 colours matches in one go (under D1's bound-parameter limit)", async () => {
    const palette = SYMBOLS.slice(0, 62).map((s, i) => beadColour(s, "TOHO", `C-${i}`));
    for (let i = 0; i < 62; i += 1) await makeBead(alice, { code: `C-${i}` });
    const { id, unmatched } = await alice.inv.designs.importDesign(file({ palette }));
    expect(palette).toHaveLength(62);
    expect(unmatched).toEqual([]);
    expect((await alice.inv.designs.get(id))!.palette.every((p) => p.kind === "bead")).toBe(true);
  });
});

describe("importDesign: the user's own data only (decision Q2, userId scoping)", () => {
  it("user B's import matches B's own Beads, never A's, even when A's Bead has the same brand and code", async () => {
    const a = await makeBead(alice, { code: "TR-08" });
    const b = await makeBead(bob, { code: "TR-08" });
    const { id } = await bob.inv.designs.importDesign(file({ palette: [beadColour("A", "TOHO", "TR-08"), custom("B")] }));
    const d = (await bob.inv.designs.get(id))!;
    expect(d.palette[0]).toMatchObject({ kind: "bead", beadId: b.bead.id });
    expect(d.palette[0]).not.toMatchObject({ beadId: a.bead.id });
  });

  it("user B, who has no such Bead, gets a custom colour: A's Bead is never read", async () => {
    await makeBead(alice, { code: "TR-08" });
    const { id, unmatched } = await bob.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "TR-08", "#abcdef", "From the file"), custom("B")] }),
    );
    expect(unmatched).toEqual([{ symbol: "A", label: "From the file", hex: "#abcdef", brand: "TOHO", code: "TR-08" }]);
    expect((await bob.inv.designs.get(id))!.palette[0]).toMatchObject({ kind: "custom", hex: "#abcdef", label: "From the file" });
  });

  it("bead ids in a file are never read: a file that names A's bead ids links to none of A's Beads", async () => {
    const a = await makeBead(alice, { code: "TR-08" });
    // The file carries A's bead id on the palette entry (a hand-made file). It is not a key of the format, so it is dropped.
    const hostile = file({ palette: [{ ...beadColour("A", "TOHO", "NO-SUCH"), beadId: a.bead.id } as Entry, custom("B")] });
    const { id } = await bob.inv.designs.importDesign(hostile);
    const stored = (await bob.inv.designs.get(id))!;
    expect(JSON.stringify(stored)).not.toContain(a.bead.id);
    expect(stored.palette[0].kind).toBe("custom");
    // Alice's own copy of the story: the same hostile file in A's account links by brand + code only, to NO-SUCH: custom.
    const own = await alice.inv.designs.importDesign(hostile);
    expect((await alice.inv.designs.get(own.id))!.palette[0].kind).toBe("custom");
  });

  it("the new Design belongs to the importer only", async () => {
    const { id } = await alice.inv.designs.importDesign(file());
    expect(await bob.inv.designs.get(id)).toBeNull();
    expect((await bob.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });

  it("round trip across accounts: A's exported file imported by B matches B's Beads and keeps the pattern", async () => {
    const a = await makeBead(alice, { code: "TR-08" });
    const b = await makeBead(bob, { code: "TR-08" });
    const source = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3 }),
    );
    await alice.inv.designs.save(source.id, {
      revision: source.revision,
      cols: 4,
      rows: 3,
      grid: "01.01.01.01.",
      mask: null,
      palette: [
        { kind: "bead", beadId: a.bead.id, symbol: "A" },
        { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
      ],
    });
    const exported = await exportOf(alice, source.id);
    const { id } = await bob.inv.designs.importDesign(exported);
    const d = (await bob.inv.designs.get(id))!;
    expect(d.grid).toBe("01.01.01.01.");
    expect(d.palette[0]).toMatchObject({ kind: "bead", beadId: b.bead.id, symbol: "A" });
  });
});

/** A design file from the pure module, the way `exportDesign` will build it: the user's own row and Beads. */
async function exportOf(u: U, designId: string): Promise<DesignFile> {
  const row = (await u.inv.designs.get(designId))!;
  const ids = row.palette.flatMap((p) => (p.kind === "bead" ? [p.beadId] : []));
  const beads = new Map(
    (await u.inv.beads.getMany(ids)).map((b) => [b.id, { brand: b.brand, manufacturerCode: b.manufacturerCode }] as const),
  );
  return toDesignFile({ ...row, palette: row.palette.map(({ bead: _bead, ...entry }) => entry) }, beads);
}

describe("importDesign: round trip in one account", () => {
  it("export then import gives the same grid, mask, palette symbols and size settings under a new id and revision", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    const source = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Cuff", stitch: "peyote", bead: "cyl-11", cols: 4, rows: 6, wristCm: "17", claspMm: "9" }),
    );
    await alice.inv.designs.save(source.id, {
      revision: source.revision,
      cols: 4,
      rows: 6,
      grid: "01.01.01.01.01.01.01.01.01.01.01.01.".slice(0, 24),
      mask: "BAAA",
      palette: [
        { kind: "bead", beadId: bead.id, symbol: "H" },
        { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
      ],
    });
    const before = (await alice.inv.designs.get(source.id))!;
    const { id, unmatched } = await alice.inv.designs.importDesign(await exportOf(alice, source.id));
    expect(unmatched).toEqual([]);
    const after = (await alice.inv.designs.get(id))!;
    expect(id).not.toBe(source.id);
    expect(after.revision).not.toBe(before.revision);
    expect({
      stitch: after.stitch,
      beadSize: after.beadSize,
      beadShape: after.beadShape,
      cols: after.cols,
      rows: after.rows,
      grid: after.grid,
      mask: after.mask,
      wristCm: after.wristCm,
      easeCm: after.easeCm,
      claspMm: after.claspMm,
      cord: after.cord,
      collection: after.collection,
      symbols: after.palette.map((p) => p.symbol),
      beads: after.palette.map((p) => (p.kind === "bead" ? p.beadId : null)),
    }).toEqual({
      stitch: before.stitch,
      beadSize: before.beadSize,
      beadShape: before.beadShape,
      cols: before.cols,
      rows: before.rows,
      grid: before.grid,
      mask: before.mask,
      wristCm: before.wristCm,
      easeCm: before.easeCm,
      claspMm: before.claspMm,
      cord: before.cord,
      collection: before.collection,
      symbols: ["H", "B"],
      beads: [bead.id, null],
    });
  });

  it("decision Q9/ADR 0003: a copy never copies the Progress or the Deduction of the source", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08", item: { quantity: 100 } });
    const source = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3 }),
    );
    await alice.inv.designs.save(source.id, {
      revision: source.revision,
      cols: 4,
      rows: 3,
      grid: "000000000000",
      mask: null,
      palette: [{ kind: "bead", beadId: bead.id, symbol: "A" }],
    });
    await alice.inv.designs.saveTracker(source.id, { corner: "top-left", line: 1, bead: 1 });
    await alice.inv.designs.deductStock(source.id);
    const { id } = await alice.inv.designs.importDesign(await exportOf(alice, source.id));
    expect(await alice.inv.designs.tracker(id)).toBeNull();
    expect(await alice.inv.designs.isDeducted(id)).toBe(false);
  });
});

describe("importDesign: refusals (decisions Q3, Q4, Q16, Q23)", () => {
  const refused = async (json: unknown) => (await expectCode(alice.inv.designs.importDesign(json), "invalid")).message;
  const nothingWritten = async () => expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);

  it("another format is invalid, with the file module's message", async () => {
    expect(await refused({ ...file(), format: "beadtool" })).toMatch(/format must be "cimelia-design"/);
    await nothingWritten();
  });

  it("decision 48: version 4 is invalid, with the file module's message that names the version field", async () => {
    expect(await refused({ ...file(), version: 4 })).toMatch(/^version: .*version 4.*versions 1 to 3/i);
    await nothingWritten();
  });

  it("decision 47: a drop on loom, a column count that is no multiple of the Drop count, and Fringe on peyote or with no body row are invalid, naming the field, and write nothing", async () => {
    expect(await refused(file({ drop: 2 }))).toMatch(/^drop: Only peyote and brick have a Drop count above 1/);
    expect(await refused(file({ stitch: "peyote", cols: 5, rows: 3, drop: 2, grid: ".".repeat(15) }))).toMatch(
      /^cols: Columns must be a multiple of 2/,
    );
    expect(await refused(file({ stitch: "peyote", fringeRows: 1 }))).toMatch(/^fringeRows: Only a brick design has Fringe/);
    expect(await refused(file({ stitch: "brick", fringeRows: 3 }))).toMatch(/^fringeRows: Fringe leaves no body row/);
    await nothingWritten();
  });

  it("duplicate symbols are invalid", async () => {
    expect(await refused(file({ palette: [custom("A"), custom("A", "#000000", "Black")] }))).toMatch(
      /palette\.1\.symbol: This symbol is already used/,
    );
    await nothingWritten();
  });

  it("a broken grid is invalid (a grid one cell short)", async () => {
    expect(await refused(file({ grid: "01.01.01.01" }))).toMatch(/grid: Grid length must be cols × rows/);
    await nothingWritten();
  });

  it("something that is not an object is invalid", async () => {
    expect(await refused("hello")).toMatch(/JSON object/);
    expect(await refused(null)).toMatch(/JSON object/);
    expect(await refused([file()])).toMatch(/JSON object/);
  });

  it("the invalid error names the field `file`", async () => {
    const e = await expectCode(alice.inv.designs.importDesign({ ...file(), version: 4 }), "invalid");
    expect(e.field).toBe("file");
  });
});

describe("importDesign: the cap of designs (decision Q23)", () => {
  async function fill(n: number) {
    // Direct rows: 500 service creates would be slow. The shape is the minimum a design row needs.
    const base = (await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Base", stitch: "loom", bead: "round-11", cols: 2, rows: 2 }),
    ))!;
    const rows = Array.from({ length: n - 1 }, (_, i) => ({
      ...base,
      id: crypto.randomUUID(),
      name: `Filler ${i}`,
      revision: crypto.randomUUID(),
    }));
    for (let i = 0; i < rows.length; i += 3) await db.insert(design).values(rows.slice(i, i + 3));
  }

  it("with 500 designs the import is refused as `limit`, the same as New design, and writes nothing", async () => {
    await fill(MAX_DESIGNS_PER_USER);
    expect((await alice.inv.designs.list({ limit: 1, offset: 0 })).total).toBe(MAX_DESIGNS_PER_USER);
    const e = await expectCode(alice.inv.designs.importDesign(file()), "limit");
    expect(e.message).toBe(`You can have at most ${MAX_DESIGNS_PER_USER} designs`);
    expect((await alice.inv.designs.list({ limit: 1, offset: 0 })).total).toBe(MAX_DESIGNS_PER_USER);
  });

  it("near miss: with 499 designs the import still works", async () => {
    await fill(MAX_DESIGNS_PER_USER - 1);
    await alice.inv.designs.importDesign(file());
    expect((await alice.inv.designs.list({ limit: 1, offset: 0 })).total).toBe(MAX_DESIGNS_PER_USER);
  });

  it("another user's 500 designs do not count against this user", async () => {
    await fill(MAX_DESIGNS_PER_USER);
    await bob.inv.designs.importDesign(file());
  });
});

describe("importDesign: labels", () => {
  it("shortens a custom colour's label to 80 characters, and keeps a short one as it is", async () => {
    const long = "ł".repeat(150);
    const { id } = await alice.inv.designs.importDesign(file({ palette: [custom("A", "#c0392b", long), custom("B", "#2980b9", "Blue")] }));
    const d = (await alice.inv.designs.get(id))!;
    expect(d.palette[0].label).toBe("ł".repeat(80));
    expect(d.palette[1].label).toBe("Blue");
  });

  it("shortens the label of an unmatched bead colour too, and lists the shortened label", async () => {
    const long = "x".repeat(120);
    const { unmatched } = await alice.inv.designs.importDesign(
      file({ palette: [beadColour("A", "TOHO", "NOPE", "#abcdef", long), custom("B")] }),
    );
    expect(unmatched[0].label).toBe("x".repeat(80));
  });
});

describe("importDesign: a Bead removed while the import runs", () => {
  it("leaves no Design that names a Bead that is gone", async () => {
    const { bead } = await makeBead(alice, { code: "TR-08" });
    const service = inventory(db, alice.id);
    // The Bead is matched, then deleted before the Design is written: the lookup the import makes is the moment.
    const { designService } = await import("~/server/inventory/designs");
    const racing = designService(db, alice.id, {
      getMany: async (ids) => {
        const rows = await service.beads.getMany(ids);
        await service.beads.remove(bead.id);
        return rows;
      },
    });
    const e = await expectCode(racing.importDesign(file({ palette: [beadColour("A", "TOHO", "TR-08"), custom("B")] })), "invalid");
    expect(e.message).toMatch(/bead/i);
    expect((await service.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
  });
});

describe("importDesign: Drop count and Fringe (spec #137, ADR 0011)", () => {
  /** A version 1 file as Studio wrote it before version 2: no drop, no fringeRows, and no Ending or Warps. */
  function fileV1(over: Record<string, unknown> = {}): Record<string, unknown> {
    const { drop: _drop, fringeRows: _fringeRows, ending: _ending, warpShown: _warpShown, warpHex: _warpHex, ...rest } = file();
    return { ...rest, version: 1, ...over };
  }

  it("decision 46: a version 1 file imports as Drop count 1 with no Fringe, and lists so", async () => {
    const { id } = await alice.inv.designs.importDesign(fileV1({ stitch: "brick", cols: 4, rows: 3 }));
    expect(await alice.inv.designs.get(id)).toMatchObject({ stitch: "brick", drop: 1, fringeRows: 0 });
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).designs.find((x) => x.id === id)).toMatchObject({
      drop: 1,
      fringeRows: 0,
    });
  });

  it("decision 45: a version 2 file creates the Design with the file's Drop count and Fringe", async () => {
    const peyote = await alice.inv.designs.importDesign(file({ stitch: "peyote", cols: 6, rows: 3, drop: 3, grid: ".".repeat(18) }));
    expect(await alice.inv.designs.get(peyote.id)).toMatchObject({ stitch: "peyote", cols: 6, drop: 3, fringeRows: 0 });
    const brick = await alice.inv.designs.importDesign(
      file({ stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 3, grid: ".".repeat(16) }),
    );
    expect(await alice.inv.designs.get(brick.id)).toMatchObject({ stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 3 });
  });

  it("decision 45: export then import keeps drop and fringeRows, and the exported file says them", async () => {
    const source = await alice.inv.designs.importDesign(
      file({ stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 1, grid: ".".repeat(16) }),
    );
    const exported = await alice.inv.designs.exportDesign(source.id);
    expect(exported).toMatchObject({ version: 3, drop: 2, fringeRows: 1 });
    const again = await alice.inv.designs.importDesign(JSON.parse(JSON.stringify(exported)));
    expect(await alice.inv.designs.get(again.id)).toMatchObject({ drop: 2, fringeRows: 1 });
  });

  it("decision 45: another user imports the file with its Drop count and Fringe, and never sees the first user's Design", async () => {
    const source = await alice.inv.designs.importDesign(
      file({ stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 1, grid: ".".repeat(16) }),
    );
    expect(await bob.inv.designs.get(source.id)).toBeNull();
    await expectCode(bob.inv.designs.exportDesign(source.id), "not_found");
    const copy = await bob.inv.designs.importDesign(await alice.inv.designs.exportDesign(source.id));
    expect(await bob.inv.designs.get(copy.id)).toMatchObject({ drop: 2, fringeRows: 1 });
    expect((await bob.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(1);
  });

  it("decision 47: a refused file writes no Design (a stitch with Fringe, a near miss of one body row, is read)", async () => {
    await expectCode(alice.inv.designs.importDesign(file({ stitch: "brick", rows: 3, fringeRows: 3 })), "invalid");
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
    await alice.inv.designs.importDesign(file({ stitch: "brick", rows: 3, fringeRows: 2 }));
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(1);
  });
});

describe("importDesign: the Ending and Warps (spec #153, ticket #156, ADR 0011 and 0012)", () => {
  const cone = { ending: "cone", warpShown: true, warpHex: "#c0392b" } as const;
  const listed = async (u: U, id: string) => (await u.inv.designs.list({ limit: 24, offset: 0 })).designs.find((x) => x.id === id);

  /** A version 1 or 2 file as Studio wrote it: none of the three keys, whatever the file() default says. */
  function older(version: 1 | 2, over: Record<string, unknown> = {}): Record<string, unknown> {
    const { ending: _ending, warpShown: _warpShown, warpHex: _warpHex, ...rest } = file();
    if (version === 1) {
      const { drop: _drop, fringeRows: _fringeRows, ...v1 } = rest;
      return { ...v1, version, ...over };
    }
    return { ...rest, version, ...over };
  }

  it("spec #153 story 17: a loom file creates the Design with its Ending, Warps shown and Warp colour, saved and listed", async () => {
    const { id } = await alice.inv.designs.importDesign(file(cone));
    expect(await alice.inv.designs.get(id)).toMatchObject({ loomEnding: "cone", warpShown: true, warpHex: "#c0392b" });
    expect(await listed(alice, id)).toMatchObject({ loomEnding: "cone", warpShown: true, warpHex: "#c0392b" });
  });

  it("spec #153 story 17: a Cone ending with Warps off and no colour is kept as it is", async () => {
    const { id } = await alice.inv.designs.importDesign(file({ ending: "cone" }));
    expect(await alice.inv.designs.get(id)).toMatchObject({ loomEnding: "cone", warpShown: false, warpHex: null });
  });

  it("spec #153 story 17: export then import of a Cone Design gives a Cone Design again, and the exported file says so", async () => {
    const source = await alice.inv.designs.create(
      designCreateSchema.parse({ name: "Cone cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3 }),
    );
    await alice.inv.designs.updateSettings(source.id, { loomEnding: "cone", warpShown: true, warpHex: "#C0392B" });
    const exported = await alice.inv.designs.exportDesign(source.id);
    expect(exported).toMatchObject({ version: 3, ...cone });
    const again = await alice.inv.designs.importDesign(JSON.parse(JSON.stringify(exported)));
    expect(again.id).not.toBe(source.id);
    expect(await alice.inv.designs.get(again.id)).toMatchObject({ loomEnding: "cone", warpShown: true, warpHex: "#c0392b" });
  });

  it("spec #153 story 18: a version 1 file imports as Square with Warps off and no Warp colour", async () => {
    const { id } = await alice.inv.designs.importDesign(older(1));
    expect(await alice.inv.designs.get(id)).toMatchObject({ stitch: "loom", loomEnding: "square", warpShown: false, warpHex: null });
  });

  it("spec #153 story 18: a version 2 file imports as Square with Warps off, and keeps its Drop count and Fringe", async () => {
    const { id } = await alice.inv.designs.importDesign(
      older(2, { stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 1, grid: ".".repeat(16) }),
    );
    expect(await alice.inv.designs.get(id)).toMatchObject({
      drop: 2,
      fringeRows: 1,
      loomEnding: "square",
      warpShown: false,
      warpHex: null,
    });
    const loom = await alice.inv.designs.importDesign(older(2));
    expect(await alice.inv.designs.get(loom.id)).toMatchObject({ loomEnding: "square", warpShown: false, warpHex: null });
  });

  it("spec #153 story 18: a version 1 or 2 file that carries the three keys anyway does not make a Cone Design", async () => {
    for (const version of [1, 2] as const) {
      const { id } = await alice.inv.designs.importDesign(older(version, cone));
      expect(await alice.inv.designs.get(id)).toMatchObject({ loomEnding: "square", warpShown: false, warpHex: null });
    }
  });

  it("spec #153 story 17: a file of another stitch with a Cone ending makes a Design with the defaults (a loom look is a loom's)", async () => {
    for (const over of [
      { stitch: "peyote", bead: "cyl-11" },
      { stitch: "brick", bead: "cyl-11" },
      { stitch: "stringing", bead: "round-8", cols: 1, rows: 3, grid: "0..", cord: "elastic", clasp: 0 },
    ] as const) {
      const { id } = await alice.inv.designs.importDesign(file({ ...over, ...cone }));
      expect(await alice.inv.designs.get(id)).toMatchObject({ loomEnding: "square", warpShown: false, warpHex: null });
    }
  });

  it("spec #153 story 17: an ending that is not square or cone, and a Warp colour that is not a hex, are invalid and write no Design", async () => {
    const message = async (over: Record<string, unknown>) =>
      (await expectCode(alice.inv.designs.importDesign({ ...file(), ...over }), "invalid")).message;
    expect(await message({ ending: "round" })).toMatch(/^ending: Ending must be square or cone/);
    expect(await message({ warpHex: "#12345" })).toMatch(/^warpHex: Warp colour must be a hex colour/);
    expect(await message({ warpShown: "yes" })).toMatch(/^warpShown: Warps shown must be true or false/);
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(0);
    // Near miss: a Cone ending and a Warp colour in capitals (the last valid values of those two fields) are read.
    await alice.inv.designs.importDesign(file({ ending: "cone", warpHex: "#FFFFFF" }));
    expect((await alice.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(1);
  });

  it("spec #153 story 17: another user imports the file with its Ending and Warps, and never sees the first user's Design", async () => {
    const source = await alice.inv.designs.importDesign(file(cone));
    expect(await bob.inv.designs.get(source.id)).toBeNull();
    await expectCode(bob.inv.designs.exportDesign(source.id), "not_found");
    const copy = await bob.inv.designs.importDesign(await alice.inv.designs.exportDesign(source.id));
    expect(await bob.inv.designs.get(copy.id)).toMatchObject({ loomEnding: "cone", warpShown: true, warpHex: "#c0392b" });
    expect(await listed(bob, source.id)).toBeUndefined();
    expect((await bob.inv.designs.list({ limit: 24, offset: 0 })).total).toBe(1);
  });
});
