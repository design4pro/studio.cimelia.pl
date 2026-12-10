/**
 * `designs.exportDesign` (spec #42, ticket #46, seam A): the Design file of the user's saved design. D1 integration
 * through `inventory(db, userId)`. Every test that reads user data has a second user who must not see it.
 * The format itself (key order, bead key, schema) is test/design-file.test.ts; this proves the service part: whose
 * design is read, where brand and code come from, what a deleted Bead becomes, what is left out.
 */
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { readDesignFile } from "~/lib/beading/design-file";
import { bead as beadTable, design as designTable } from "~/server/db/schema";
import { InventoryError } from "~/server/inventory";
import { db, makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}

describe("designs.exportDesign", () => {
  it("decision 10: another user's design id is not_found, and so is an unknown id", async () => {
    const { bead } = await makeBead(alice, { code: "TR-01" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [5]);

    const foreign = await errorOf(bob.inv.designs.exportDesign(d.id));
    expect(foreign).toBeInstanceOf(InventoryError);
    expect((foreign as InventoryError).code).toBe("not_found");
    const unknown = await errorOf(alice.inv.designs.exportDesign(crypto.randomUUID()));
    expect((unknown as InventoryError).code).toBe("not_found");
  });

  it("decision 7: the file holds the saved pattern, and a bead colour takes brand and code from the current Bead", async () => {
    const { bead } = await makeBead(alice, { code: "TR-01" });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: bead.id },
        { kind: "custom", hex: "#00ff00", label: "Green" },
      ],
      [5, 3],
      "Cuff",
    );
    // The Bead is renamed and recoded after the save: the file reads the Bead now, not the stored copy.
    await alice.inv.beads.update(bead.id, { brand: "Miyuki", manufacturerCode: "RR-11-9" });

    const file = await alice.inv.designs.exportDesign(d.id);

    expect(file.format).toBe("cimelia-design");
    expect(file.version).toBe(3);
    expect(file).toMatchObject({ drop: 1, fringeRows: 0, ending: "square", warpShown: false, warpHex: null });
    expect(file.name).toBe("Cuff");
    expect(file.stitch).toBe("loom");
    expect([file.cols, file.rows]).toEqual([d.cols, d.rows]);
    expect(file.grid.startsWith("00000111")).toBe(true);
    expect(file.palette[0]).toMatchObject({ kind: "bead", brand: "Miyuki", code: "RR-11-9" });
    expect(file.palette[1]).toEqual({ kind: "custom", symbol: file.palette[1].symbol, hex: "#00ff00", label: "Green" });
    // What the file holds is what readDesignFile accepts.
    expect(readDesignFile(JSON.parse(JSON.stringify(file)))).toEqual({ ok: true, file });
  });

  it("spec #105 story 42: a design with other Colourways exports the current one only, as version 3", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#00ff00", label: "Green" }], [4]);
    const saved = (await alice.inv.designs.get(d.id))!;
    await alice.inv.designs.save(d.id, {
      revision: saved.revision,
      cols: saved.cols,
      rows: saved.rows,
      grid: saved.grid,
      mask: saved.mask,
      palette: [{ kind: "custom", hex: "#0000ff", label: "Blue", symbol: "A" }],
      colorwayName: "Sea",
      colorways: [{ name: "Earth", palette: [{ kind: "custom", hex: "#8b4513", label: "Brown" }] }],
    });

    const file = await alice.inv.designs.exportDesign(d.id);

    expect(file.version).toBe(3);
    expect(file.palette).toEqual([{ kind: "custom", symbol: "A", hex: "#0000ff", label: "Blue" }]);
    // No other Colourway, and no Colourway name, anywhere in the file.
    expect(JSON.stringify(file)).not.toMatch(/Sea|Earth|Brown|#8b4513|colorway/i);
    expect(readDesignFile(JSON.parse(JSON.stringify(file)))).toEqual({ ok: true, file });
  });

  it("decision 8: a colour whose Bead was deleted is exported as a custom colour with its stored hex and label", async () => {
    const { bead } = await makeBead(alice, { code: "TR-02" });
    await alice.inv.beads.update(bead.id, { colorHex: "#2980b9" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [4]);
    const stored = (await alice.inv.designs.get(d.id))!.palette[0];
    // `beads.remove` refuses a Bead a design uses, so the row goes away underneath the design.
    await db.delete(beadTable).where(eq(beadTable.id, bead.id));

    const file = await alice.inv.designs.exportDesign(d.id);

    expect(file.palette[0]).toEqual({ kind: "custom", symbol: stored.symbol, hex: "#2980b9", label: stored.label });
    expect(JSON.stringify(file)).not.toContain(bead.id);
    expect(file.palette[0]).not.toHaveProperty("brand");
    expect(file.palette[0]).not.toHaveProperty("code");
  });

  it("decision 7: a Bead of another user in the palette is not read: the colour is exported as custom", async () => {
    const { bead: bobsBead } = await makeBead(bob, { code: "BOB-01" });
    const { bead } = await makeBead(alice, { code: "TR-03" });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [2]);
    // A palette that names bob's bead (it cannot be saved through the service, so it is written underneath).
    const [row] = await db.select().from(designTable).where(eq(designTable.id, d.id));
    await db
      .update(designTable)
      .set({ palette: row.palette.map((p) => (p.kind === "bead" ? { ...p, beadId: bobsBead.id } : p)) })
      .where(eq(designTable.id, d.id));

    const file = await alice.inv.designs.exportDesign(d.id);

    expect(file.palette[0]).toMatchObject({ kind: "custom" });
    expect(JSON.stringify(file)).not.toContain("BOB-01");
  });

  it("decision 9: no Progress, Deduction, id, revision or preview in the file", async () => {
    const { bead } = await makeBead(alice, { code: "TR-04", item: { quantity: 50 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [10]);
    await alice.inv.designs.saveTracker(d.id, { line: 2, bead: 1 });
    await alice.inv.designs.deductStock(d.id);
    expect(await alice.inv.designs.isDeducted(d.id)).toBe(true);
    expect(await alice.inv.designs.tracker(d.id)).not.toBeNull();

    const file = await alice.inv.designs.exportDesign(d.id);
    const keys = Object.keys(file);
    const text = JSON.stringify(file);

    for (const banned of ["id", "revision", "preview", "trackerState", "progress", "deduction", "userId", "updatedAt"]) {
      expect(keys).not.toContain(banned);
    }
    expect(text).not.toContain(d.id);
    expect(text).not.toContain(d.revision);
    expect(text).not.toContain(bead.id);
  });

  it("spec #153 story 17: a loom Design's Ending, Warps shown and Warp colour are in the file; another user's Design is not read", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#00ff00", label: "Green" }], [4]);
    await alice.inv.designs.updateSettings(d.id, { loomEnding: "cone", warpShown: true, warpHex: "#336699" });
    const other = await makeDesign(bob, [{ kind: "custom", hex: "#00ff00", label: "Green" }], [4]);

    expect(await alice.inv.designs.exportDesign(d.id)).toMatchObject({ ending: "cone", warpShown: true, warpHex: "#336699" });
    // Bob's own Design has the defaults, and Alice's settings never reach his file.
    expect(await bob.inv.designs.exportDesign(other.id)).toMatchObject({ ending: "square", warpShown: false, warpHex: null });
    await expect(bob.inv.designs.exportDesign(d.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("decision 18: the file is the saved state, and exporting writes nothing", async () => {
    const d = await makeDesign(alice, [{ kind: "custom", hex: "#ff0000", label: "Red" }], [3]);
    const before = (await alice.inv.designs.get(d.id))!;

    await alice.inv.designs.exportDesign(d.id);
    const after = (await alice.inv.designs.get(d.id))!;

    expect(after.revision).toBe(before.revision);
    expect(after.updatedAt).toEqual(before.updatedAt);
  });
});
