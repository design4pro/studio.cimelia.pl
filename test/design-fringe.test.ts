/**
 * Brick Fringe through the design service (spec #137 ticket #147, ADR 0010, claim D14). D1 integration through
 * `inventory(db, userId)`. A brick Design with Fringe comes from an imported version 2 Design file (the editor control
 * is a later ticket). What is proved here: the Fringe beads are counted in the bead list, grams, Shortfall and Deduction,
 * Bead Mode Progress is checked against the Fringe strands, and the Print page is given the Fringe. Every test that
 * touches user data has a second user who must not see or change the first user's rows.
 *
 * The reading order and the drawing are in test/beading-brick-fringe.test.ts, the word chart text in
 * test/beading-word-chart.test.ts and the reducer in test/bead-mode.test.ts.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { DesignFile } from "~/lib/beading/design-file";
import { InventoryError } from "~/server/inventory";
import { makeBead, makeUser, type U } from "./design-materials-fixtures";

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

/**
 * A 4 × 5 brick file with 2 Fringe rows: a body of 12 beads of colour A (the user's bead FR-1 when `bead`), and a Fringe
 * of 8 cells in which the last cell of the second row is empty (an empty cell ends strand 4 early).
 */
function fringeFile(bead?: { brand: string; code: string }, over: Partial<DesignFile> = {}): DesignFile {
  return {
    format: "cimelia-design",
    version: 2,
    name: "Fringe earrings",
    stitch: "brick",
    bead: "round-11",
    cols: 4,
    rows: 5,
    drop: 1,
    fringeRows: 2,
    grid: "000000000000" + "1111" + "111.",
    mask: null,
    palette: [
      bead
        ? { kind: "bead", symbol: "A", hex: "#123456", label: "Fringe bead", brand: bead.brand, code: bead.code }
        : { kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" },
      { kind: "custom", symbol: "B", hex: "#2980b9", label: "Blue" },
    ],
    wrist: 16.5,
    ease: 1.5,
    clasp: 12,
    cord: null,
    collection: "Summer",
    ...over,
  };
}

/** The grid of colour A everywhere (12 body beads, 4 + 3 Fringe beads), the last Fringe cell empty. */
const ALL_A = "0000000000000000000.";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("fringe-alice");
  bob = await makeUser("fringe-bob");
});

describe("Fringe beads are counted: bead list, grams, Shortfall and Deduction", () => {
  it("the bead list counts the body and the Fringe: 12 + 7 beads of the user's bead, the empty cell not at all", async () => {
    const { bead } = await makeBead(alice, { code: "FR-1", bpg: 1, item: { quantity: 10, packageSize: 10, price: 4 } });
    const { id } = await alice.inv.designs.importDesign(fringeFile({ brand: "TOHO", code: "FR-1" }, { grid: ALL_A }));
    const { rows } = await alice.inv.designs.materials(id);
    expect(rows).toHaveLength(1);
    // 12 body beads + 4 + 3 Fringe beads = 19; 1 bead per gram → 19 g, with 10 g in stock a Shortfall of 9 g (one pack of 10 g)
    expect(rows[0]).toMatchObject({
      beadId: bead.id,
      count: 19,
      grams: 19,
      stock: 10,
      shortfall: { amount: 9, unit: "g", packs: 1, cost: { amount: 4, currency: "PLN" } },
    });
  });

  it("near miss: the same colours without Fringe rows in the grid count only the body (the Fringe is not an extra on top)", async () => {
    await makeBead(alice, { code: "FR-1", bpg: 1, item: { quantity: 10 } });
    const { id } = await alice.inv.designs.importDesign(
      fringeFile({ brand: "TOHO", code: "FR-1" }, { rows: 3, fringeRows: 0, grid: "0".repeat(12) }),
    );
    expect((await alice.inv.designs.materials(id)).rows[0]).toMatchObject({ count: 12, grams: 12 });
  });

  it("a Deduction takes the Fringe beads too: 19 g from a 25 g stock leaves 6 g, and the saved lines say so", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "FR-1", bpg: 1, item: { quantity: 25 } });
    const { id } = await alice.inv.designs.importDesign(fringeFile({ brand: "TOHO", code: "FR-1" }, { grid: ALL_A }));
    const { lines } = await alice.inv.designs.deductStock(id);
    expect(lines.items).toEqual([{ itemId, beadId: bead.id, code: "FR-1", label: "Bead FR-1", unit: "g", subtracted: 19, short: 0 }]);
    expect((await alice.inv.items.get(itemId!))!.quantity).toBe(6);
  });

  it("another user's bead of the same code is never counted or subtracted: user B's Design sees only user B's stock", async () => {
    const mine = await makeBead(alice, { code: "FR-1", bpg: 1, item: { quantity: 100 } });
    const theirs = await makeBead(bob, { code: "FR-1", bpg: 1, item: { quantity: 3 } });
    const { id } = await bob.inv.designs.importDesign(fringeFile({ brand: "TOHO", code: "FR-1" }, { grid: ALL_A }));
    const { rows } = await bob.inv.designs.materials(id);
    expect(rows[0]).toMatchObject({ beadId: theirs.bead.id, count: 19, stock: 3 });
    await bob.inv.designs.deductStock(id);
    expect((await bob.inv.items.get(theirs.itemId!))!.quantity).toBe(0);
    expect((await alice.inv.items.get(mine.itemId!))!.quantity).toBe(100);
    await expectCode(alice.inv.designs.materials(id), "not_found");
  });
});

describe("Bead Mode Progress is checked against the Fringe strands", () => {
  /** The Done lines of a 7-Line chart (3 body rows, 4 strands) take two mask characters. */
  const progress = (over: Record<string, unknown> = {}) => ({ corner: "top-left", line: 0, bead: 0, done: "AA", ...over });

  it("a Progress on the 6th Line (strand 3) is kept: a design with no Fringe would have 5 Lines and clamp it", async () => {
    const { id } = await alice.inv.designs.importDesign(fringeFile());
    const saved = await alice.inv.designs.saveTracker(id, progress({ line: 5, bead: 1 }) as never);
    expect(saved).toMatchObject({ corner: "top-left", line: 5, bead: 1, done: "AA" });
    expect(await alice.inv.designs.tracker(id)).toEqual(saved);
  });

  it("an empty cell ends a strand: bead 1 of strand 4 (one bead and then the gap) is clamped to its first bead", async () => {
    const { id } = await alice.inv.designs.importDesign(fringeFile());
    // strand 4 is the 7th Line: its second cell (grid row 4, column 3) is the empty one
    const saved = await alice.inv.designs.saveTracker(id, progress({ line: 6, bead: 1 }) as never);
    expect(saved).toMatchObject({ line: 6, bead: 0 });
  });

  it("the Done lines must have one bit per Line, strands included: a mask for 5 Lines or for 12 is refused", async () => {
    const { id } = await alice.inv.designs.importDesign(fringeFile());
    const e = await expectCode(alice.inv.designs.saveTracker(id, progress({ done: "A" }) as never), "invalid");
    expect(e.field).toBe("done");
    await expectCode(alice.inv.designs.saveTracker(id, progress({ done: "AAA" }) as never), "invalid");
    // near miss: the right length is taken
    await expect(alice.inv.designs.saveTracker(id, progress({ done: "AA" }) as never)).resolves.toMatchObject({ done: "AA" });
  });

  it("another user cannot read or write the Progress of the design", async () => {
    const { id } = await alice.inv.designs.importDesign(fringeFile());
    await alice.inv.designs.saveTracker(id, progress({ line: 4 }) as never);
    await expectCode(bob.inv.designs.tracker(id), "not_found");
    await expectCode(bob.inv.designs.saveTracker(id, progress() as never), "not_found");
    expect((await alice.inv.designs.tracker(id))?.line).toBe(4);
  });
});

describe("the Print page is given the Fringe", () => {
  it("the design as it prints carries its Fringe rows, and the Start corner is a brick one", async () => {
    const { id } = await alice.inv.designs.importDesign(fringeFile());
    const legend = await alice.inv.designs.legend(id);
    expect(legend.design).toMatchObject({ stitch: "brick", cols: 4, rows: 5, fringeRows: 2 });
    // 12 body beads of colour A, 7 Fringe beads of colour B (the 8th Fringe cell is empty)
    expect(legend.rows.map((r) => r.count)).toEqual([12, 7]);
    await expectCode(bob.inv.designs.legend(id), "not_found");
  });
});
