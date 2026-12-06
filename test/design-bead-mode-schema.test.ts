/**
 * Phase 4 schema (spec #26, ticket #27; ADR 0001, 0002, 0003). D1 integration through the service facade
 * `inventory(db, userId)`. Progress (`design.tracker_state`), the Deduction (`design_deduction`) and the
 * shopping list (`shopping_item`) have no service yet, so tests put those rows in with the drizzle tables.
 * Every test that touches user data has a second user who must not see or change the first user's rows.
 */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { designCreateSchema } from "~/lib/schemas";
import { createDb } from "~/server/db/client";
import { design, designDeduction, shoppingItem, user } from "~/server/db/schema";
import { inventory, InventoryError } from "~/server/inventory";

const db = createDb(env.DB);

async function makeUser(prefix: string) {
  const id = `${prefix}-${crypto.randomUUID()}`;
  await db
    .insert(user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing();
  return { id, inv: inventory(db, id) };
}
type U = Awaited<ReturnType<typeof makeUser>>;

async function errorOf(p: Promise<unknown>) {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}

const loomInput = (extra: Record<string, unknown> = {}) =>
  designCreateSchema.parse({ name: "Loom cuff", stitch: "loom", bead: "round-11", cols: 4, rows: 3, claspMm: "10", ...extra });

/** A save body based on the design's current revision. */
function body(
  d: { revision: string; cols: number; rows: number },
  over: { grid?: string; cols?: number; rows?: number; palette?: unknown[] } = {},
) {
  const cols = over.cols ?? d.cols;
  const rows = over.rows ?? d.rows;
  return {
    revision: d.revision,
    cols,
    rows,
    grid: over.grid ?? ".".repeat(cols * rows),
    mask: null,
    palette: over.palette ?? [],
  } as never;
}

const newBead = (u: U) =>
  u.inv.beads.create({
    name: "Toho Round 11/0 Cobalt",
    sizeLabel: "11/0",
    colorHex: "#1a2b3c",
    manufacturerCode: `TR-${crypto.randomUUID().slice(0, 8)}`,
  });

/** A Progress document as the later Bead Mode code will store it; the schema only promises JSON. */
const PROGRESS = { corner: "bl", line: 2, step: 1 };

async function setProgress(designId: string) {
  await db.update(design).set({ trackerState: PROGRESS }).where(eq(design.id, designId));
}
const progressOf = async (u: U, designId: string) => (await u.inv.designs.get(designId))?.trackerState;

let alice: U;
let bob: U;
beforeEach(async () => {
  alice = await makeUser("alice");
  bob = await makeUser("bob");
});

describe("Progress lifecycle (design.tracker_state)", () => {
  it("a new design has no Progress", async () => {
    const d = await alice.inv.designs.create(loomInput());
    expect(await progressOf(alice, d.id)).toBeNull();
  });

  it("a save that changes the columns resets Progress", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await setProgress(d.id);
    expect(await progressOf(alice, d.id)).toEqual(PROGRESS);
    await alice.inv.designs.save(d.id, body(d, { cols: 5 }));
    expect(await progressOf(alice, d.id)).toBeNull();
  });

  it("a save that changes the rows resets Progress", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await setProgress(d.id);
    await alice.inv.designs.save(d.id, body(d, { rows: 4 }));
    expect(await progressOf(alice, d.id)).toBeNull();
  });

  it("a grid-only save keeps Progress (near miss: same size, new cells and palette)", async () => {
    const d = await alice.inv.designs.create(loomInput({ cols: 2, rows: 1 }));
    await setProgress(d.id);
    const palette = [{ kind: "custom", symbol: "A", hex: "#ff0000", label: "red" }];
    await alice.inv.designs.save(d.id, body(d, { grid: "00", palette }));
    const doc = (await alice.inv.designs.get(d.id))!;
    expect(doc.grid).toBe("00");
    expect(doc.trackerState).toEqual(PROGRESS);
  });

  it("a resize back to the same numbers in one save is no change: Progress stays", async () => {
    // Near miss: the comparison is against the stored size, so sending the stored size again is a grid-only save.
    const d = await alice.inv.designs.create(loomInput({ cols: 4, rows: 3 }));
    await setProgress(d.id);
    await alice.inv.designs.save(d.id, body(d, { cols: 4, rows: 3 }));
    expect(await progressOf(alice, d.id)).toEqual(PROGRESS);
  });

  it("a refused resize (stale revision) leaves Progress alone", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await setProgress(d.id);
    const stale = { ...(body(d, { cols: 5 }) as object), revision: crypto.randomUUID() } as never;
    const e = await errorOf(alice.inv.designs.save(d.id, stale));
    expect(e).toBeInstanceOf(InventoryError);
    expect((e as InventoryError).code).toBe("conflict");
    expect(await progressOf(alice, d.id)).toEqual(PROGRESS);
  });

  it("settings changes keep Progress", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await setProgress(d.id);
    await alice.inv.designs.updateSettings(d.id, { name: "Renamed" });
    expect(await progressOf(alice, d.id)).toEqual(PROGRESS);
  });

  it("a duplicate has no Progress and the source keeps its own", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await setProgress(d.id);
    const copy = await alice.inv.designs.duplicate(d.id, "Copy");
    expect(copy.trackerState).toBeNull();
    expect(await progressOf(alice, copy.id)).toBeNull();
    expect(await progressOf(alice, d.id)).toEqual(PROGRESS);
  });

  it("user B's resize of user A's design is not_found and A's Progress stays", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await setProgress(d.id);
    const e = await errorOf(bob.inv.designs.save(d.id, body(d, { cols: 5 })));
    expect((e as InventoryError).code).toBe("not_found");
    expect(await progressOf(alice, d.id)).toEqual(PROGRESS);
    expect(await bob.inv.designs.get(d.id)).toBeNull();
  });
});

async function insertDeduction(u: U, designId: string) {
  const [row] = await db
    .insert(designDeduction)
    .values({ userId: u.id, designId, lines: { items: [], skipped: [] } })
    .returning();
  return row;
}

async function insertShoppingItem(u: U, beadId: string, sourceDesignId: string | null = null) {
  const [row] = await db.insert(shoppingItem).values({ userId: u.id, beadId, quantity: 5, unit: "g", sourceDesignId }).returning();
  return row;
}

describe("design_deduction", () => {
  it("deleting the design deletes its Deduction row", async () => {
    const d = await alice.inv.designs.create(loomInput());
    const kept = await alice.inv.designs.create(loomInput({ name: "Other" }));
    await insertDeduction(alice, d.id);
    await insertDeduction(alice, kept.id);
    await alice.inv.designs.remove(d.id);
    const left = await db.select().from(designDeduction).where(eq(designDeduction.userId, alice.id));
    expect(left.map((r) => r.designId)).toEqual([kept.id]);
  });

  it("a design has at most one Deduction (unique on design id)", async () => {
    const d = await alice.inv.designs.create(loomInput());
    await insertDeduction(alice, d.id);
    await expect(insertDeduction(alice, d.id)).rejects.toThrow();
    const rows = await db.select().from(designDeduction).where(eq(designDeduction.designId, d.id));
    expect(rows).toHaveLength(1);
  });

  it("near miss: two designs each get their own Deduction, and the lines come back as stored", async () => {
    const a = await alice.inv.designs.create(loomInput());
    const b = await alice.inv.designs.create(loomInput({ name: "Second" }));
    const row = await insertDeduction(alice, a.id);
    await insertDeduction(alice, b.id);
    expect(row.lines).toEqual({ items: [], skipped: [] });
    expect(row.createdAt).toBeInstanceOf(Date);
  });

  it("a Deduction needs an existing design", async () => {
    await expect(insertDeduction(alice, crypto.randomUUID())).rejects.toThrow();
  });

  it("deleting user A's design leaves user B's Deduction rows alone", async () => {
    const a = await alice.inv.designs.create(loomInput());
    const b = await bob.inv.designs.create(loomInput());
    await insertDeduction(alice, a.id);
    await insertDeduction(bob, b.id);
    await alice.inv.designs.remove(a.id);
    expect(await db.select().from(designDeduction).where(eq(designDeduction.userId, bob.id))).toHaveLength(1);
  });
});

describe("shopping_item", () => {
  it("deleting the bead deletes its shopping list row", async () => {
    const b = await newBead(alice);
    const other = await newBead(alice);
    await insertShoppingItem(alice, b.id);
    await insertShoppingItem(alice, other.id);
    await alice.inv.beads.remove(b.id);
    const left = await db.select().from(shoppingItem).where(eq(shoppingItem.userId, alice.id));
    expect(left.map((r) => r.beadId)).toEqual([other.id]);
  });

  it("deleting the source design keeps the row and clears source_design_id", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput());
    const row = await insertShoppingItem(alice, b.id, d.id);
    expect(row.sourceDesignId).toBe(d.id);
    await alice.inv.designs.remove(d.id);
    const [after] = await db.select().from(shoppingItem).where(eq(shoppingItem.id, row.id));
    expect(after).toMatchObject({ beadId: b.id, quantity: 5, unit: "g", sourceDesignId: null });
  });

  it("deleting another design keeps source_design_id (near miss)", async () => {
    const b = await newBead(alice);
    const d = await alice.inv.designs.create(loomInput());
    const unrelated = await alice.inv.designs.create(loomInput({ name: "Unrelated" }));
    const row = await insertShoppingItem(alice, b.id, d.id);
    await alice.inv.designs.remove(unrelated.id);
    const [after] = await db.select().from(shoppingItem).where(eq(shoppingItem.id, row.id));
    expect(after.sourceDesignId).toBe(d.id);
  });

  it("a user has at most one row per bead (unique on user id and bead id)", async () => {
    const b = await newBead(alice);
    await insertShoppingItem(alice, b.id);
    await expect(insertShoppingItem(alice, b.id)).rejects.toThrow();
    expect(await db.select().from(shoppingItem).where(eq(shoppingItem.beadId, b.id))).toHaveLength(1);
  });

  it("near miss: a different user's row for a bead id is not blocked by the first user's row", async () => {
    // The unique index is per (user, bead); ownership of the bead is the service's job (a later ticket), not the key's.
    const b = await newBead(alice);
    await insertShoppingItem(alice, b.id);
    await expect(insertShoppingItem(bob, b.id)).resolves.toMatchObject({ userId: bob.id, beadId: b.id });
  });

  it("a row needs a bead (bead_id is NOT NULL)", async () => {
    await expect(db.insert(shoppingItem).values({ userId: alice.id, beadId: null as never, quantity: 1, unit: "g" })).rejects.toThrow();
  });

  it("is not yet bought: bought_at defaults to null and timestamps are set", async () => {
    const b = await newBead(alice);
    const row = await insertShoppingItem(alice, b.id);
    expect(row.boughtAt).toBeNull();
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
  });
});
