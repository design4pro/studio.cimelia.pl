/**
 * Phase 4 spec #26, ticket #34, seam A: `designs.deductStock(id)` and `designs.undoDeduction(id)` through
 * `inventory(db, userId)` on D1 (ADR 0001). Every test that reads or writes user data has a second user who must
 * not see or change the first user's rows.
 *
 * Atomicity probe (the D1 rollback): a trigger that raises mid-batch is made in this local D1 only. It shows that the
 * batch is one transaction here; production runs the same batch API, which Cloudflare documents as sequential
 * statements in an implicit transaction that rolls back the whole batch when one fails
 * (https://developers.cloudflare.com/d1/worker-api/d1-database/#batch), the pattern C13 in test/connected-apps.test.ts uses.
 */
import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { bead as beadTable, design, designDeduction, item } from "~/server/db/schema";
import { beadService } from "~/server/inventory/beads";
import { designService } from "~/server/inventory/designs";
import { InventoryError } from "~/server/inventory";
import { db, makeBead, makeDesign, makeUser, type U } from "./design-materials-fixtures";

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

const quantityOf = async (u: U, itemId: string) => (await u.inv.items.get(itemId))!.quantity;
/** The item's movements after its stocking-up one, smallest delta first (movements written in one batch can share a millisecond). */
const movementsOf = async (u: U, itemId: string) =>
  (await u.inv.items.movements(itemId))
    .filter((m) => m.reason !== "purchase")
    .map(({ delta, quantityAfter, reason, note }) => ({ delta, quantityAfter, reason, note }))
    .sort((a, b) => a.delta - b.delta);
const deducted = async (u: U, designId: string) => (await u.inv.designs.materials(designId)).deduction;
/** The code of the InventoryError a call is refused with. */
async function refusedWith(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (e) {
    if (e instanceof InventoryError) return e.code;
    throw e;
  }
  return "not refused";
}

describe("designs.deductStock: what is subtracted", () => {
  it("takes the grams a design needs from its stock item, records a `used` movement noted with the design name, and stores the lines", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Summer cuff");

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(7.5);
    expect(await movementsOf(alice, itemId!)).toEqual([{ delta: -2.5, quantityAfter: 7.5, reason: "used", note: "Summer cuff" }]);
    expect(lines).toEqual({
      items: [{ itemId, beadId: bead.id, code: "TR-01", label: "Bead TR-01", unit: "g", subtracted: 2.5, short: 0 }],
      skipped: [],
    });
    const saved = await deducted(alice, d.id);
    expect(saved?.lines).toEqual(lines);
    expect(saved?.differs).toBe(false);
  });

  it("takes the bead count from a pieces item", async () => {
    const { bead, itemId } = await makeBead(alice, {
      code: "TR-02",
      unit: "pcs",
      bpg: null,
      sizeLabel: "4 mm",
      item: { unit: "pcs", quantity: 400 },
    });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(150);
    expect(lines.items).toEqual([expect.objectContaining({ unit: "pcs", subtracted: 250, short: 0 })]);
  });

  it("works on every colour at once, one movement per item", async () => {
    const a = await makeBead(alice, { code: "TR-03", bpg: 100, item: { quantity: 10 } });
    const b = await makeBead(alice, { code: "TR-04", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: a.bead.id },
        { kind: "bead", beadId: b.bead.id },
      ],
      [100, 300],
    );

    await alice.inv.designs.deductStock(d.id);

    expect([await quantityOf(alice, a.itemId!), await quantityOf(alice, b.itemId!)]).toEqual([9, 7]);
    expect((await movementsOf(alice, a.itemId!)).map((m) => m.delta)).toEqual([-1]);
    expect((await movementsOf(alice, b.itemId!)).map((m) => m.delta)).toEqual([-3]);
  });
});

describe("designs.deductStock: the clamp at zero", () => {
  it("stops at zero in SQL and records the real change, with what was short in the lines", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-05", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [300]);

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(0);
    expect(await movementsOf(alice, itemId!)).toEqual([{ delta: -1, quantityAfter: 0, reason: "used", note: "Loom cuff" }]);
    expect(lines.items).toEqual([expect.objectContaining({ subtracted: 1, short: 2 })]);
  });

  it("clamps against the stock the batch finds, not the one the read saw, and the movement still equals the real change", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-06", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [300]);
    // The accepted window (ADR 0001): stock falls to 1 g between the read and the batch.
    const real = beadService(db, alice.id);
    const lowering = designService(db, alice.id, {
      getMany: async (ids) => {
        const beads = await real.getMany(ids);
        await alice.inv.items.adjustStock(itemId!, { delta: -9, reason: "used", note: null });
        return beads;
      },
    });

    await lowering.deductStock(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(0);
    expect(await movementsOf(alice, itemId!)).toEqual([
      { delta: -9, quantityAfter: 1, reason: "used", note: null },
      { delta: -1, quantityAfter: 0, reason: "used", note: "Loom cuff" },
    ]);
  });

  it("refuses a design whose every item is already at zero (`invalid`, decision 33): nothing subtracted, no row, no movement", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-07", bpg: 100, item: { quantity: 0 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [300]);

    expect(await refusedWith(() => alice.inv.designs.deductStock(d.id))).toBe("invalid");

    expect(await deducted(alice, d.id)).toBeNull();
    expect(await quantityOf(alice, itemId!)).toBe(0);
    expect(await movementsOf(alice, itemId!)).toEqual([]);
  });

  it("near miss: with one item at zero and another with stock it still deducts, the empty one listed as all short and with no movement", async () => {
    const empty = await makeBead(alice, { code: "TR-09", bpg: 100, item: { quantity: 0 } });
    const stocked = await makeBead(alice, { code: "TR-10", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: empty.bead.id },
        { kind: "bead", beadId: stocked.bead.id },
      ],
      [300, 100],
    );

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(lines.items.map((l) => [l.code, l.subtracted, l.short])).toEqual([
      ["TR-09", 0, 3],
      ["TR-10", 1, 0],
    ]);
    expect(await movementsOf(alice, empty.itemId!)).toEqual([]);
    expect(await quantityOf(alice, stocked.itemId!)).toBe(9);
    expect(await deducted(alice, d.id)).not.toBeNull();
  });

  it("does not go below zero when the need is a hair more than the stock (rounding)", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "TR-08", bpg: 100, item: { quantity: 2.4 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    await alice.inv.designs.deductStock(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(0);
    expect(await movementsOf(alice, itemId!)).toEqual([{ delta: -2.4, quantityAfter: 0, reason: "used", note: "Loom cuff" }]);
  });
});

describe("designs.deductStock: colours that are skipped", () => {
  it("lists each skipped colour with its reason, and subtracts the rest", async () => {
    const ok = await makeBead(alice, { code: "K-01", bpg: 100, item: { quantity: 10 } });
    const archived = await makeBead(alice, { code: "K-02", bpg: 100, item: { quantity: 10, archived: true } });
    const spool = await makeBead(alice, { code: "K-03", bpg: 100, item: { unit: "spool", quantity: 10 } });
    const noBpg = await makeBead(alice, { code: "K-04", bpg: null, sizeLabel: "4 mm", item: { quantity: 10 } });
    const bare = await makeBead(alice, { code: "K-05", bpg: 100 });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: ok.bead.id },
        { kind: "bead", beadId: archived.bead.id },
        { kind: "bead", beadId: spool.bead.id },
        { kind: "bead", beadId: noBpg.bead.id },
        { kind: "bead", beadId: bare.bead.id },
        { kind: "custom", hex: "#c0392b", label: "Red" },
      ],
      [50, 50, 50, 50, 50, 50],
    );

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(lines.items.map((l) => [l.code, l.subtracted])).toEqual([["K-01", 0.5]]);
    expect(lines.skipped.map((s) => [s.code, s.label, s.reason])).toEqual([
      ["K-02", "Bead K-02", "archived_item"],
      ["K-03", "Bead K-03", "unsupported_unit"],
      ["K-04", "Bead K-04", "no_beads_per_gram"],
      ["K-05", "Bead K-05", "no_item"],
      [null, "Red", "no_item"],
    ]);
    // What was skipped is untouched.
    expect(await quantityOf(alice, archived.itemId!)).toBe(10);
    expect(await quantityOf(alice, spool.itemId!)).toBe(10);
    expect(await quantityOf(alice, noBpg.itemId!)).toBe(10);
  });

  it("refuses a design where every colour is skipped (`invalid`) and writes nothing", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "K-06", bpg: 100, item: { quantity: 10, archived: true } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);

    expect(await refusedWith(() => alice.inv.designs.deductStock(d.id))).toBe("invalid");

    expect(await deducted(alice, d.id)).toBeNull();
    expect(await quantityOf(alice, itemId!)).toBe(10);
    expect(await movementsOf(alice, itemId!)).toEqual([]);
  });

  it("refuses an empty grid (`invalid`), and a real Deduction is still possible after the grid gets beads", async () => {
    const { bead } = await makeBead(alice, { code: "K-07", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [0]);

    expect(await refusedWith(() => alice.inv.designs.deductStock(d.id))).toBe("invalid");
    expect(await deducted(alice, d.id)).toBeNull();
  });

  it("refuses a design whose colours are each a bead or two (the need rounds to 0 g): nothing to subtract", async () => {
    // 4 beads at 100 per gram is 0.04 g, which the list rounds to 0.0 g; it must not store an empty Deduction.
    const { bead, itemId } = await makeBead(alice, { code: "K-08", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [4]);

    expect(await refusedWith(() => alice.inv.designs.deductStock(d.id))).toBe("invalid");
    expect(await quantityOf(alice, itemId!)).toBe(10);
  });
});

describe("designs.deductStock: once per design", () => {
  it("refuses a second Deduction with `conflict` and subtracts once", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "O-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);
    await alice.inv.designs.deductStock(d.id);

    expect(await refusedWith(() => alice.inv.designs.deductStock(d.id))).toBe("conflict");

    expect(await quantityOf(alice, itemId!)).toBe(9);
    expect(await movementsOf(alice, itemId!)).toHaveLength(1);
  });

  it("exactly one of two concurrent Deductions wins and the loser is `conflict` (Promise.allSettled)", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "O-02", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);

    const results = await Promise.allSettled([alice.inv.designs.deductStock(d.id), alice.inv.designs.deductStock(d.id)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(InventoryError);
    expect((lost.reason as InventoryError).code).toBe("conflict");
    expect(await quantityOf(alice, itemId!)).toBe(9);
    expect(await movementsOf(alice, itemId!)).toHaveLength(1);
  });

  it("when both have read before either writes, the unique index decides: one wins, the loser's batch leaves no movement", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "O-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [100]);
    // Both calls pass the bead lookup (after the pre-check read) before either goes on to its batch.
    let arrived = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const real = beadService(db, alice.id);
    const meeting = designService(db, alice.id, {
      getMany: async (ids) => {
        const beads = await real.getMany(ids);
        if (++arrived === 2) open();
        await gate;
        return beads;
      },
    });

    const results = await Promise.allSettled([meeting.deductStock(d.id), meeting.deductStock(d.id)]);

    expect(arrived).toBe(2);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason as InventoryError).code).toBe("conflict");
    expect(await quantityOf(alice, itemId!)).toBe(9);
    expect(await movementsOf(alice, itemId!)).toHaveLength(1);
  });
});

describe("designs.undoDeduction", () => {
  it('adds back exactly what was subtracted, noted "Undo: <design name>", and a new Deduction is allowed', async () => {
    const { bead, itemId } = await makeBead(alice, { code: "U-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Summer cuff");
    await alice.inv.designs.deductStock(d.id);

    await alice.inv.designs.undoDeduction(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(10);
    expect(await movementsOf(alice, itemId!)).toEqual([
      { delta: -2.5, quantityAfter: 7.5, reason: "used", note: "Summer cuff" },
      { delta: 2.5, quantityAfter: 10, reason: "adjustment", note: "Undo: Summer cuff" },
    ]);
    expect(await deducted(alice, d.id)).toBeNull();

    await alice.inv.designs.deductStock(d.id);
    expect(await quantityOf(alice, itemId!)).toBe(7.5);
  });

  it("adds back only what the clamp took, not what was short", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "U-02", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [300]);
    await alice.inv.designs.deductStock(d.id);

    await alice.inv.designs.undoDeduction(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(1);
  });

  it("adds back to what the stock holds now, after other changes", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "U-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.designs.deductStock(d.id);
    await alice.inv.items.adjustStock(itemId!, { delta: 4, reason: "purchase", note: null });

    await alice.inv.designs.undoDeduction(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(14);
  });

  it("puts the beads back into an item that was archived since, and leaves it archived", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "U-04", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.designs.deductStock(d.id);
    await alice.inv.items.setArchived(itemId!, true);

    await alice.inv.designs.undoDeduction(d.id);

    const back = (await alice.inv.items.get(itemId!))!;
    expect(back.quantity).toBe(10);
    expect(back.archivedAt).not.toBeNull();
  });

  it("skips a line whose item no longer exists and still adds back the others", async () => {
    const gone = await makeBead(alice, { code: "U-05", bpg: 100, item: { quantity: 10 } });
    const kept = await makeBead(alice, { code: "U-06", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: gone.bead.id },
        { kind: "bead", beadId: kept.bead.id },
      ],
      [100, 200],
    );
    await alice.inv.designs.deductStock(d.id);
    await db.delete(item).where(eq(item.id, gone.itemId!));

    await alice.inv.designs.undoDeduction(d.id);

    expect(await quantityOf(alice, kept.itemId!)).toBe(10);
    expect(await deducted(alice, d.id)).toBeNull();
  });

  it("still undoes after the bead was deleted from the catalog (the item is what the lines keep)", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "U-07", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.designs.deductStock(d.id);
    await db.delete(beadTable).where(eq(beadTable.id, bead.id));

    await alice.inv.designs.undoDeduction(d.id);

    expect(await quantityOf(alice, itemId!)).toBe(10);
  });

  it("is `not_found` when the design has no Deduction", async () => {
    const { bead } = await makeBead(alice, { code: "U-08", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    expect(await refusedWith(() => alice.inv.designs.undoDeduction(d.id))).toBe("not_found");
  });

  it("adds back once when two Undos run together: the second is `not_found`", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "U-09", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.designs.deductStock(d.id);

    const results = await Promise.allSettled([alice.inv.designs.undoDeduction(d.id), alice.inv.designs.undoDeduction(d.id)]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason as InventoryError).code).toBe("not_found");
    expect(await quantityOf(alice, itemId!)).toBe(10);
    expect((await movementsOf(alice, itemId!)).filter((m) => m.reason === "adjustment")).toHaveLength(1);
  });
});

describe("the Deduction is the user's own (user B never changes user A's stock)", () => {
  it("a second user cannot subtract or undo another user's design, and nothing of the first user's changes", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "B-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);

    expect(await refusedWith(() => bob.inv.designs.deductStock(d.id))).toBe("not_found");
    expect(await quantityOf(alice, itemId!)).toBe(10);
    expect(await deducted(alice, d.id)).toBeNull();

    await alice.inv.designs.deductStock(d.id);
    expect(await refusedWith(() => bob.inv.designs.undoDeduction(d.id))).toBe("not_found");
    expect(await quantityOf(alice, itemId!)).toBe(7.5);
    expect(await deducted(alice, d.id)).not.toBeNull();
    expect(await refusedWith(() => bob.inv.designs.materials(d.id))).toBe("not_found");
  });

  it("each user can subtract a design of their own with the same name and colours", async () => {
    const a = await makeBead(alice, { code: "B-02", bpg: 100, item: { quantity: 10 } });
    const b = await makeBead(bob, { code: "B-02", bpg: 100, item: { quantity: 10 } });
    const da = await makeDesign(alice, [{ kind: "bead", beadId: a.bead.id }], [100], "Same name");
    const dbb = await makeDesign(bob, [{ kind: "bead", beadId: b.bead.id }], [300], "Same name");

    await alice.inv.designs.deductStock(da.id);
    await bob.inv.designs.deductStock(dbb.id);
    await alice.inv.designs.undoDeduction(da.id);

    expect(await quantityOf(alice, a.itemId!)).toBe(10);
    expect(await quantityOf(bob, b.itemId!)).toBe(7);
    expect(await deducted(bob, dbb.id)).not.toBeNull();
  });

  it("a Deduction whose lines name another user's item would not touch it (every write is scoped by user)", async () => {
    // The lines are server-made, but the scoping must hold on its own: write a Deduction row that points at Bob's item.
    const mine = await makeBead(alice, { code: "B-03", bpg: 100, item: { quantity: 10 } });
    const theirs = await makeBead(bob, { code: "B-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: mine.bead.id }], [100]);
    await alice.inv.designs.deductStock(d.id);
    const lines = (await deducted(alice, d.id))!.lines;
    await db
      .update(designDeduction)
      .set({ lines: { ...lines, items: [{ ...lines.items[0], itemId: theirs.itemId! }] } })
      .where(eq(designDeduction.designId, d.id));

    await alice.inv.designs.undoDeduction(d.id);

    expect(await quantityOf(bob, theirs.itemId!)).toBe(10);
    expect(await movementsOf(bob, theirs.itemId!)).toEqual([]);
  });
});

describe("atomicity: a statement that fails mid-batch leaves no partial Deduction or Undo", () => {
  /** Runs `body` with a trigger that raises on `when`, and always drops it. The ids are pasted into the SQL: only ours. */
  async function withTrigger(table: "item" | "design_deduction", event: "UPDATE" | "DELETE", when: string, body: () => Promise<void>) {
    expect(when).toMatch(/^[A-Za-z0-9_.' =-]+$/);
    const name = `d34_${crypto.randomUUID().replace(/-/g, "")}`;
    await env.DB.prepare(
      `CREATE TRIGGER ${name} BEFORE ${event} ON ${table} WHEN ${when} BEGIN SELECT RAISE(ABORT, 'd34 forced failure'); END`,
    ).run();
    try {
      await body();
    } finally {
      await env.DB.prepare(`DROP TRIGGER ${name}`).run();
    }
  }

  it("a failing second item update rolls back the Deduction row, the first item's change and every movement", async () => {
    const a = await makeBead(alice, { code: "R-01", bpg: 100, item: { quantity: 10 } });
    const b = await makeBead(alice, { code: "R-02", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: a.bead.id },
        { kind: "bead", beadId: b.bead.id },
      ],
      [100, 100],
    );

    await withTrigger("item", "UPDATE", `OLD.id = '${b.itemId}'`, async () => {
      await expect(alice.inv.designs.deductStock(d.id)).rejects.toThrow(/d34 forced failure/);
    });

    expect(await deducted(alice, d.id)).toBeNull();
    expect([await quantityOf(alice, a.itemId!), await quantityOf(alice, b.itemId!)]).toEqual([10, 10]);
    expect(await movementsOf(alice, a.itemId!)).toEqual([]);
    expect(await movementsOf(alice, b.itemId!)).toEqual([]);
    // Nothing was left half-done: the same call works once the failure is gone.
    await alice.inv.designs.deductStock(d.id);
    expect(await quantityOf(alice, a.itemId!)).toBe(9);
  });

  it("a failing delete of the Deduction rolls back the Undo's movements and item updates", async () => {
    const a = await makeBead(alice, { code: "R-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: a.bead.id }], [250]);
    await alice.inv.designs.deductStock(d.id);

    await withTrigger("design_deduction", "DELETE", `OLD.design_id = '${d.id}'`, async () => {
      await expect(alice.inv.designs.undoDeduction(d.id)).rejects.toThrow(/d34 forced failure/);
    });

    expect(await deducted(alice, d.id)).not.toBeNull();
    expect(await quantityOf(alice, a.itemId!)).toBe(7.5);
    expect(await movementsOf(alice, a.itemId!)).toEqual([{ delta: -2.5, quantityAfter: 7.5, reason: "used", note: "Loom cuff" }]);
    await alice.inv.designs.undoDeduction(d.id);
    expect(await quantityOf(alice, a.itemId!)).toBe(10);
  });
});

describe("a design deleted between the read and the batch", () => {
  it("is `not_found` and leaves the stock alone (the foreign key refuses the Deduction row)", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "G-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    const real = beadService(db, alice.id);
    const deleting = designService(db, alice.id, {
      getMany: async (ids) => {
        const beads = await real.getMany(ids);
        await db.delete(design).where(and(eq(design.id, d.id), eq(design.userId, alice.id)));
        return beads;
      },
    });

    expect(await refusedWith(() => deleting.deductStock(d.id))).toBe("not_found");

    expect(await quantityOf(alice, itemId!)).toBe(10);
    expect(await movementsOf(alice, itemId!)).toEqual([]);
  });
});

describe("the differs note after the palette changes", () => {
  it("is set once the design needs something else than the Deduction took, and undo + deduct again clears it", async () => {
    const { bead } = await makeBead(alice, { code: "N-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await alice.inv.designs.deductStock(d.id);
    expect((await deducted(alice, d.id))?.differs).toBe(false);

    const doc = (await alice.inv.designs.get(d.id))!;
    await alice.inv.designs.save(d.id, {
      revision: doc.revision,
      cols: doc.cols,
      rows: doc.rows,
      grid: "0".repeat(400) + ".".repeat(doc.cols * doc.rows - 400),
      mask: null,
      palette: [{ kind: "bead", beadId: bead.id, symbol: doc.palette[0].symbol }],
    } as never);
    expect((await deducted(alice, d.id))?.differs).toBe(true);

    await alice.inv.designs.undoDeduction(d.id);
    await alice.inv.designs.deductStock(d.id);
    expect((await deducted(alice, d.id))?.differs).toBe(false);
  });
});

// Spec #105, ticket #112 (ADR 0008): a Deduction is of the Current colourway.
/** A bead Palette entry of a save body; `symbol` only for the Current colourway, which carries the symbols. */
const entry = (beadId: string, symbol?: string) => ({ kind: "bead" as const, beadId, ...(symbol ? { symbol } : {}) });

/** Saves the design with these Colourways, grid unchanged: `current` is the Palette the design then shows. */
async function saveColourways(
  u: U,
  designId: string,
  current: { name: string | null; beadId: string },
  others: { name: string | null; beadId: string }[] = [],
) {
  const doc = (await u.inv.designs.get(designId))!;
  await u.inv.designs.save(designId, {
    revision: doc.revision,
    cols: doc.cols,
    rows: doc.rows,
    grid: doc.grid,
    mask: doc.mask,
    palette: [entry(current.beadId, doc.palette[0].symbol)],
    colorwayName: current.name,
    colorways: others.length ? others.map((o) => ({ name: o.name, palette: [entry(o.beadId)] })) : null,
  } as never);
}

describe("the Deduction names the Current colourway (#105 story 32)", () => {
  it("#105 story 32: a named Current colourway is stored in the lines, returned and read back", async () => {
    const { bead } = await makeBead(alice, { code: "C-01", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await saveColourways(alice, d.id, { name: "Sea", beadId: bead.id });

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(lines.colorwayName).toBe("Sea");
    expect((await deducted(alice, d.id))?.lines.colorwayName).toBe("Sea");
    expect(await refusedWith(() => bob.inv.designs.materials(d.id))).toBe("not_found");
  });

  it("#105 story 31: takes the Current colourway's beads only, and a switch does not allow a second Deduction", async () => {
    const sea = await makeBead(alice, { code: "C-06", bpg: 100, item: { quantity: 10 } });
    const earth = await makeBead(alice, { code: "C-07", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: sea.bead.id }], [250]);
    const inSea = { name: "Sea", beadId: sea.bead.id };
    const inEarth = { name: "Earth", beadId: earth.bead.id };
    await saveColourways(alice, d.id, inEarth, [inSea]);

    await alice.inv.designs.deductStock(d.id);

    expect([await quantityOf(alice, sea.itemId!), await quantityOf(alice, earth.itemId!)]).toEqual([10, 7.5]);
    await saveColourways(alice, d.id, inSea, [inEarth]);
    expect(await refusedWith(() => alice.inv.designs.deductStock(d.id))).toBe("conflict");
    expect(await quantityOf(alice, sea.itemId!)).toBe(10);
  });

  it("#105 A5: an unnamed Current colourway stores no name, whatever the other Colourways are called", async () => {
    const { bead } = await makeBead(alice, { code: "C-02", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    await saveColourways(alice, d.id, { name: null, beadId: bead.id }, [{ name: "Earth", beadId: bead.id }]);

    const { lines } = await alice.inv.designs.deductStock(d.id);

    expect(lines).not.toHaveProperty("colorwayName");
    expect((await deducted(alice, d.id))?.lines).not.toHaveProperty("colorwayName");
  });

  it("#105 story 32: a row stored without a name reads as unnamed, even when the Current colourway has one now, and still undoes", async () => {
    const { bead, itemId } = await makeBead(alice, { code: "C-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250]);
    const old = {
      items: [{ itemId: itemId!, beadId: bead.id, code: "C-03", label: "Bead C-03", unit: "g" as const, subtracted: 2.5, short: 0 }],
      skipped: [],
    };
    await db.insert(designDeduction).values({ id: crypto.randomUUID(), userId: alice.id, designId: d.id, lines: old });
    await saveColourways(alice, d.id, { name: "Sea", beadId: bead.id });

    const saved = await deducted(alice, d.id);
    expect(saved?.lines).toEqual(old);
    expect(saved?.lines).not.toHaveProperty("colorwayName");
    expect(saved?.differs).toBe(false);

    await alice.inv.designs.undoDeduction(d.id);
    expect(await quantityOf(alice, itemId!)).toBe(12.5);
  });

  it('#105 story 33: "differs" compares with the Current colourway: set by a switch, cleared by switching back, the name stays', async () => {
    const sea = await makeBead(alice, { code: "C-04", bpg: 100, item: { quantity: 10 } });
    const earth = await makeBead(alice, { code: "C-05", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: sea.bead.id }], [250]);
    const inSea = { name: "Sea", beadId: sea.bead.id };
    const inEarth = { name: "Earth", beadId: earth.bead.id };
    await saveColourways(alice, d.id, inSea, [inEarth]);
    await alice.inv.designs.deductStock(d.id);
    expect((await deducted(alice, d.id))?.differs).toBe(false);

    await saveColourways(alice, d.id, inEarth, [inSea]);
    expect(await deducted(alice, d.id)).toMatchObject({ differs: true, lines: { colorwayName: "Sea" } });

    await saveColourways(alice, d.id, inSea, [inEarth]);
    expect((await deducted(alice, d.id))?.differs).toBe(false);
  });
});

describe("deleting a deducted design (ADR 0001: the movements stay, the beads are not added back)", () => {
  it("drops the Deduction but leaves the `used` movements and the item quantities as they were", async () => {
    const a = await makeBead(alice, { code: "X-01", bpg: 100, item: { quantity: 10 } });
    const b = await makeBead(alice, { code: "X-02", bpg: 100, item: { quantity: 1 } });
    const d = await makeDesign(
      alice,
      [
        { kind: "bead", beadId: a.bead.id },
        { kind: "bead", beadId: b.bead.id },
      ],
      [200, 300],
      "Doomed cuff",
    );
    await alice.inv.designs.deductStock(d.id);
    const before = {
      quantities: [await quantityOf(alice, a.itemId!), await quantityOf(alice, b.itemId!)],
      movements: [await movementsOf(alice, a.itemId!), await movementsOf(alice, b.itemId!)],
    };
    expect(before.quantities).toEqual([8, 0]);
    expect(before.movements.flat().map((m) => [m.reason, m.note])).toEqual([
      ["used", "Doomed cuff"],
      ["used", "Doomed cuff"],
    ]);

    await alice.inv.designs.remove(d.id);

    expect(await alice.inv.designs.get(d.id)).toBeNull();
    expect(await alice.inv.designs.isDeducted(d.id)).toBe(false);
    expect([await quantityOf(alice, a.itemId!), await quantityOf(alice, b.itemId!)]).toEqual(before.quantities);
    expect([await movementsOf(alice, a.itemId!), await movementsOf(alice, b.itemId!)]).toEqual(before.movements);
  });
});

describe("which designs are deducted (the delete dialog's warning, ticket #35)", () => {
  const everything = { limit: 24, offset: 0 } as never;
  const flagsOf = async (u: U) => Object.fromEntries((await u.inv.designs.list(everything)).designs.map((d) => [d.name, d.deducted]));

  it("marks a design deducted in the list and in `isDeducted`, and not one without a Deduction (near miss)", async () => {
    const { bead } = await makeBead(alice, { code: "W-01", bpg: 100, item: { quantity: 10 } });
    const used = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Deducted cuff");
    const fresh = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Fresh cuff");
    await alice.inv.designs.deductStock(used.id);

    expect(await flagsOf(alice)).toEqual({ "Deducted cuff": true, "Fresh cuff": false });
    expect(await alice.inv.designs.isDeducted(used.id)).toBe(true);
    expect(await alice.inv.designs.isDeducted(fresh.id)).toBe(false);
  });

  it("clears after an Undo", async () => {
    const { bead } = await makeBead(alice, { code: "W-02", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Undone cuff");
    await alice.inv.designs.deductStock(d.id);
    await alice.inv.designs.undoDeduction(d.id);

    expect(await flagsOf(alice)).toEqual({ "Undone cuff": false });
    expect(await alice.inv.designs.isDeducted(d.id)).toBe(false);
  });

  it("does not show one user's Deduction to another", async () => {
    const { bead } = await makeBead(alice, { code: "W-03", bpg: 100, item: { quantity: 10 } });
    const d = await makeDesign(alice, [{ kind: "bead", beadId: bead.id }], [250], "Alice cuff");
    await alice.inv.designs.deductStock(d.id);

    expect(await bob.inv.designs.isDeducted(d.id)).toBe(false);
    expect(await flagsOf(bob)).toEqual({});
  });
});
