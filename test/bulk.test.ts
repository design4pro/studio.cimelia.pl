/** Bulk actions (spec #76, ticket #84): `inventory(db, userId).bulk(ids, action)` on D1. */
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { BulkAction } from "~/lib/schemas";
import { bead, item } from "~/server/db/schema";
import { type BeadSpec, db, makeBead, makeUser, type U } from "./design-materials-fixtures";

const listed = async (u: U, filter: Record<string, unknown> = {}) =>
  (await u.inv.items.search({ limit: 200, offset: 0, ...filter })).items.map((i) => i.name);

describe("Bulk actions", () => {
  let alice: U;
  let bob: U;

  beforeEach(async () => {
    alice = await makeUser("alice");
    bob = await makeUser("bob");
  });

  const make = (u: U, name: string) => u.inv.items.create({ name });

  it("decision 8: archive takes the selected Items off the list and leaves the others", async () => {
    const a = await make(alice, "A");
    const b = await make(alice, "B");
    await make(alice, "C");

    const result = await alice.inv.bulk([a.id, b.id], { type: "archive" });

    expect(result).toEqual({ changed: 2, skipped: [] });
    expect(await listed(alice)).toEqual(["C"]);
  });

  it("decision 8: takes the list's maximum of 200 ids in one go", async () => {
    const a = await make(alice, "A");
    const ids = [a.id, ...Array.from({ length: 199 }, () => crypto.randomUUID())];

    expect(await alice.inv.bulk(ids, { type: "archive" })).toEqual({ changed: 1, skipped: [] });
  });

  it("decision 8: ignores another user's Items, which stay untouched and are not counted", async () => {
    const mine = await make(alice, "Mine");
    const theirs = await make(bob, "Theirs");

    expect(await alice.inv.bulk([mine.id, theirs.id], { type: "archive" })).toEqual({ changed: 1, skipped: [] });
    expect(await listed(bob)).toEqual(["Theirs"]);
  });

  it("decision 8: counts an Item that is already archived as skipped, keeping its date, and never another user's", async () => {
    const a = await make(alice, "A");
    const b = await make(alice, "B");
    const theirs = await make(bob, "Theirs");
    await bob.inv.items.setArchived(theirs.id, true);
    const { archivedAt } = await alice.inv.items.setArchived(a.id, true);

    const result = await alice.inv.bulk([a.id, b.id, theirs.id], { type: "archive" });

    expect(result).toEqual({ changed: 1, skipped: [{ reason: "already_archived", count: 1 }] });
    expect((await alice.inv.items.get(a.id))?.archivedAt).toEqual(archivedAt);
  });

  it("decision 8: unarchive brings the selected Items back, skips the ones not archived, and leaves another user's archived", async () => {
    const a = await make(alice, "A");
    const b = await make(alice, "B");
    const theirs = await make(bob, "Theirs");
    await alice.inv.items.setArchived(a.id, true);
    await bob.inv.items.setArchived(theirs.id, true);

    const result = await alice.inv.bulk([a.id, b.id, theirs.id], { type: "unarchive" });

    expect(result).toEqual({ changed: 1, skipped: [{ reason: "not_archived", count: 1 }] });
    expect(await listed(alice)).toEqual(["A", "B"]);
    expect(await listed(bob)).toEqual([]);
  });

  it.each([
    ["201 ids", () => Array.from({ length: 201 }, () => crypto.randomUUID()), { type: "archive" }, "ids"],
    ["a bulk delete", () => [], { type: "delete" }, "action"],
    ["a bulk set amount", () => [], { type: "setAmount", quantity: 5 }, "action"],
  ])("decision 8: refuses %s", async (_name, ids, action, field) => {
    await expect(alice.inv.bulk(ids(), action as BulkAction)).rejects.toMatchObject({ code: "invalid", field });
  });

  it("decision 8: is all or nothing: a failure on one Item leaves every Item as it was", async () => {
    const a = await make(alice, "A");
    const b = await make(alice, "B");
    const trigger = `bulk_fail_${b.id.replaceAll("-", "")}`;
    await env.DB.exec(
      `CREATE TRIGGER ${trigger} BEFORE UPDATE ON item WHEN OLD.id = '${b.id}' BEGIN SELECT RAISE(ABORT, 'bulk forced failure'); END`,
    );
    try {
      await expect(alice.inv.bulk([a.id, b.id], { type: "archive" })).rejects.toThrow();
    } finally {
      await env.DB.exec(`DROP TRIGGER ${trigger}`);
    }
    expect(await listed(alice)).toEqual(["A", "B"]);
  });

  it("decision 9: the Item search lists archived Items only while show-archived is on, scoped to the user", async () => {
    await make(alice, "Active");
    const old = await make(alice, "Old");
    const theirs = await make(bob, "Theirs");
    await alice.inv.items.setArchived(old.id, true);
    await bob.inv.items.setArchived(theirs.id, true);

    expect(await listed(alice)).toEqual(["Active"]);
    expect(await listed(alice, { showArchived: false })).toEqual(["Active"]);
    expect(await listed(alice, { showArchived: true })).toEqual(["Active", "Old"]);
  });

  it("decision 9: show-archived and low stock together list the archived low Items too, not the well-stocked ones", async () => {
    const stocked = (name: string, quantity: number) => alice.inv.items.create({ name, quantity, minQuantity: 5 });
    await stocked("Low", 1);
    const oldLow = await stocked("Old low", 1);
    const oldFull = await stocked("Old full", 50);
    await alice.inv.items.setArchived(oldLow.id, true);
    await alice.inv.items.setArchived(oldFull.id, true);

    expect(await listed(alice, { lowStock: true })).toEqual(["Low"]);
    expect(await listed(alice, { lowStock: true, showArchived: true })).toEqual(["Low", "Old low"]);
  });

  const shelf = async (u: U, name: string) => (await u.inv.locations.create({ name })).id;
  const locationOf = async (u: U, id: string) => (await u.inv.items.get(id))?.locationId;

  it("decision 8: moveToLocation moves the selected Items and leaves the others where they were", async () => {
    const drawer = await shelf(alice, "Drawer");
    const a = await make(alice, "A");
    const b = await make(alice, "B");

    const result = await alice.inv.bulk([a.id], { type: "moveToLocation", locationId: drawer });

    expect(result).toEqual({ changed: 1, skipped: [] });
    expect(await locationOf(alice, a.id)).toBe(drawer);
    expect(await locationOf(alice, b.id)).toBeNull();
  });

  it("decision 8: moveToLocation counts an Item already in that Location as skipped, not changed", async () => {
    const drawer = await shelf(alice, "Drawer");
    const there = await alice.inv.items.create({ name: "There", locationId: drawer });
    const elsewhere = await alice.inv.items.create({ name: "Elsewhere", locationId: await shelf(alice, "Box") });
    const nowhere = await make(alice, "Nowhere");

    const result = await alice.inv.bulk([there.id, elsewhere.id, nowhere.id], { type: "moveToLocation", locationId: drawer });

    expect(result).toEqual({ changed: 2, skipped: [{ reason: "location_unchanged", count: 1 }] });
    expect(await locationOf(alice, elsewhere.id)).toBe(drawer);
    expect(await locationOf(alice, nowhere.id)).toBe(drawer);
  });

  it("decision 8: moveToLocation(null) takes the Items out of their Location and skips the ones already without one", async () => {
    const stored = await alice.inv.items.create({ name: "Stored", locationId: await shelf(alice, "Drawer") });
    const loose = await make(alice, "Loose");

    const result = await alice.inv.bulk([stored.id, loose.id], { type: "moveToLocation", locationId: null });

    expect(result).toEqual({ changed: 1, skipped: [{ reason: "location_unchanged", count: 1 }] });
    expect(await locationOf(alice, stored.id)).toBeNull();
  });

  it("decision 8: moveToLocation changes only the user's own Items, with a Location and with none", async () => {
    const mine = await make(alice, "Mine");
    const theirShelf = await shelf(bob, "Theirs");
    const theirs = await bob.inv.items.create({ name: "Theirs", locationId: theirShelf });

    const moved = await alice.inv.bulk([mine.id, theirs.id], { type: "moveToLocation", locationId: await shelf(alice, "Drawer") });
    const cleared = await alice.inv.bulk([mine.id, theirs.id], { type: "moveToLocation", locationId: null });

    expect(moved).toEqual({ changed: 1, skipped: [] });
    expect(cleared).toEqual({ changed: 1, skipped: [] });
    expect(await locationOf(bob, theirs.id)).toBe(theirShelf);
  });

  it.each([
    ["another user's Location", () => shelf(bob, "Theirs")],
    ["a Location that does not exist", async () => crypto.randomUUID()],
  ])("decision 8: moveToLocation refuses %s and moves nothing", async (_name, target) => {
    const drawer = await shelf(alice, "Drawer");
    const a = await alice.inv.items.create({ name: "A", locationId: drawer });
    const b = await make(alice, "B");

    await expect(alice.inv.bulk([a.id, b.id], { type: "moveToLocation", locationId: await target() })).rejects.toMatchObject({
      code: "invalid",
      field: "locationId",
    });
    expect(await locationOf(alice, a.id)).toBe(drawer);
    expect(await locationOf(alice, b.id)).toBeNull();
  });

  // A missing target is not "none": a post that lost the field must not clear every Location.
  it.each([
    ["no locationId", { type: "moveToLocation" }],
    ["an empty locationId", { type: "moveToLocation", locationId: "" }],
  ])("decision 8: moveToLocation refuses %s", async (_name, action) => {
    const drawer = await shelf(alice, "Drawer");
    const a = await alice.inv.items.create({ name: "A", locationId: drawer });

    await expect(alice.inv.bulk([a.id], action as BulkAction)).rejects.toMatchObject({ code: "invalid" });
    expect(await locationOf(alice, a.id)).toBe(drawer);
  });

  const folder = async (u: U, name: string, parentId: string | null = null) => (await u.inv.categories.create({ name, parentId })).id;
  const categoryOf = async (u: U, id: string) => (await u.inv.items.get(id))?.categoryId;

  it("decision 8: setCategory sets the Category of the selected Items and skips the ones already in it", async () => {
    const beads = await folder(alice, "Beads");
    const seed = await folder(alice, "Seed beads", beads);
    const there = await alice.inv.items.create({ name: "There", categoryId: seed });
    // The parent is not the Category itself.
    const parent = await alice.inv.items.create({ name: "Parent", categoryId: beads });
    const none = await make(alice, "None");
    const unpicked = await make(alice, "Unpicked");

    const result = await alice.inv.bulk([there.id, parent.id, none.id], { type: "setCategory", categoryId: seed });

    expect(result).toEqual({ changed: 2, skipped: [{ reason: "category_unchanged", count: 1 }] });
    expect(await categoryOf(alice, parent.id)).toBe(seed);
    expect(await categoryOf(alice, none.id)).toBe(seed);
    expect(await categoryOf(alice, unpicked.id)).toBeNull();
  });

  it("decision 8: setCategory(null) clears the Category, on the user's own Items only", async () => {
    const mine = await alice.inv.items.create({ name: "Mine", categoryId: await folder(alice, "Mine") });
    const loose = await make(alice, "Loose");
    const theirFolder = await folder(bob, "Theirs");
    const theirs = await bob.inv.items.create({ name: "Theirs", categoryId: theirFolder });

    const result = await alice.inv.bulk([mine.id, loose.id, theirs.id], { type: "setCategory", categoryId: null });

    expect(result).toEqual({ changed: 1, skipped: [{ reason: "category_unchanged", count: 1 }] });
    expect(await categoryOf(alice, mine.id)).toBeNull();
    expect(await categoryOf(bob, theirs.id)).toBe(theirFolder);
  });

  it.each([
    ["another user's Category", () => folder(bob, "Theirs")],
    ["a Category that does not exist", async () => crypto.randomUUID()],
    ["the id of a Location", () => shelf(alice, "Drawer")],
  ])("decision 8: setCategory refuses %s and changes nothing", async (_name, target) => {
    const beads = await folder(alice, "Beads");
    const a = await alice.inv.items.create({ name: "A", categoryId: beads });

    await expect(alice.inv.bulk([a.id], { type: "setCategory", categoryId: await target() })).rejects.toMatchObject({
      code: "invalid",
      field: "categoryId",
    });
    expect(await categoryOf(alice, a.id)).toBe(beads);
  });

  it.each([
    ["no categoryId", { type: "setCategory" }],
    ["an empty categoryId", { type: "setCategory", categoryId: "" }],
    ["a locationId instead", { type: "setCategory", locationId: null }],
  ])("decision 8: setCategory refuses %s", async (_name, action) => {
    const beads = await folder(alice, "Beads");
    const a = await alice.inv.items.create({ name: "A", categoryId: beads });

    await expect(alice.inv.bulk([a.id], action as BulkAction)).rejects.toMatchObject({ code: "invalid" });
    expect(await categoryOf(alice, a.id)).toBe(beads);
  });

  const quantityOf = async (u: U, id: string) => (await u.inv.items.get(id))?.quantity;
  const history = async (u: U, id: string) =>
    (await u.inv.items.movements(id)).map((m) => ({ delta: m.delta, after: m.quantityAfter, reason: m.reason }));

  it("decision 8: topUpOnePackage adds each Item's own package size as a purchase movement", async () => {
    const seed = await alice.inv.items.create({ name: "Seed", quantity: 2.5, packageSize: 10 });
    const thread = await alice.inv.items.create({ name: "Thread", unit: "m", packageSize: 45.7 });
    const unpicked = await alice.inv.items.create({ name: "Unpicked", quantity: 1, packageSize: 10 });

    const result = await alice.inv.bulk([seed.id, thread.id], { type: "topUpOnePackage" });

    expect(result).toEqual({ changed: 2, skipped: [] });
    expect(await quantityOf(alice, seed.id)).toBe(12.5);
    expect(await quantityOf(alice, thread.id)).toBe(45.7);
    expect(await quantityOf(alice, unpicked.id)).toBe(1);
    expect(await history(alice, seed.id)).toContainEqual({ delta: 10, after: 12.5, reason: "purchase" });
    expect(await history(alice, seed.id)).toHaveLength(2);
    expect(await history(alice, thread.id)).toEqual([{ delta: 45.7, after: 45.7, reason: "purchase" }]);
    expect(await history(alice, unpicked.id)).toHaveLength(1);
  });

  it("decision 8: topUpOnePackage skips and counts Items without a package size; the smallest package still counts", async () => {
    const stocked = (name: string, packageSize: number | null) => alice.inv.items.create({ name, quantity: 3, packageSize });
    const none = await stocked("None", null);
    const zero = await stocked("Zero", 0);
    // Quantities have three decimals, so this package is nothing. The input refuses it now; a row stored before may hold it.
    const dust = await stocked("Dust", null);
    await db.update(item).set({ packageSize: 0.0004 }).where(eq(item.id, dust.id));
    const tiny = await stocked("Tiny", 0.001);

    const result = await alice.inv.bulk([none.id, zero.id, dust.id, tiny.id], { type: "topUpOnePackage" });

    expect(result).toEqual({ changed: 1, skipped: [{ reason: "no_package_size", count: 3 }] });
    expect(await quantityOf(alice, tiny.id)).toBe(3.001);
    for (const skipped of [none, zero, dust]) {
      expect(await quantityOf(alice, skipped.id)).toBe(3);
      expect(await history(alice, skipped.id)).toHaveLength(1);
    }
  });

  it("decision 8: topUpOnePackage rounds the new quantity to three decimals", async () => {
    const a = await alice.inv.items.create({ name: "A", quantity: 0.1, packageSize: 0.2 });

    await alice.inv.bulk([a.id], { type: "topUpOnePackage" });

    expect(await quantityOf(alice, a.id)).toBe(0.3);
    expect(await history(alice, a.id)).toContainEqual({ delta: 0.2, after: 0.3, reason: "purchase" });
  });

  it("decision 8: topUpOnePackage tops up a selected archived Item and leaves it archived", async () => {
    const a = await alice.inv.items.create({ name: "A", packageSize: 5 });
    await alice.inv.items.setArchived(a.id, true);

    expect(await alice.inv.bulk([a.id], { type: "topUpOnePackage" })).toEqual({ changed: 1, skipped: [] });
    expect(await alice.inv.items.get(a.id)).toMatchObject({ quantity: 5, archivedAt: expect.any(Date) });
  });

  it("decision 8: topUpOnePackage never changes, records or counts another user's Items", async () => {
    const mine = await alice.inv.items.create({ name: "Mine", packageSize: 5 });
    const theirs = await bob.inv.items.create({ name: "Theirs", quantity: 2, packageSize: 5 });
    const theirsUnpacked = await bob.inv.items.create({ name: "Theirs unpacked", quantity: 2 });

    const result = await alice.inv.bulk([mine.id, theirs.id, theirsUnpacked.id], { type: "topUpOnePackage" });

    expect(result).toEqual({ changed: 1, skipped: [] });
    expect(await quantityOf(bob, theirs.id)).toBe(2);
    expect(await history(bob, theirs.id)).toHaveLength(1);
    expect(await history(alice, theirs.id)).toEqual([]);
  });

  it("decision 11: topUpOnePackage takes 200 Items in one go, with one movement each", async () => {
    const made = [];
    for (let i = 0; i < 200; i++) made.push(await alice.inv.items.create({ name: `Item ${i}`, packageSize: 2 }));

    const result = await alice.inv.bulk(
      made.map((i) => i.id),
      { type: "topUpOnePackage" },
    );

    expect(result).toEqual({ changed: 200, skipped: [] });
    const { results } = await env.DB.prepare(
      "SELECT count(DISTINCT id) AS ids, count(DISTINCT item_id) AS items, sum(delta) AS total FROM stock_movement WHERE user_id = ?",
    )
      .bind(alice.id)
      .all();
    expect(results[0]).toEqual({ ids: 200, items: 200, total: 400 });
  });

  it.each([
    ["recording the movement", "BEFORE INSERT ON stock_movement WHEN NEW.item_id"],
    ["changing the quantity", "BEFORE UPDATE ON item WHEN OLD.id"],
  ])("decision 11: topUpOnePackage is all or nothing: a failure %s of one Item leaves every Item and its history", async (_name, when) => {
    const a = await alice.inv.items.create({ name: "A", quantity: 1, packageSize: 5 });
    const b = await alice.inv.items.create({ name: "B", quantity: 1, packageSize: 5 });
    const trigger = `top_up_fail_${b.id.replaceAll("-", "")}`;
    await env.DB.exec(`CREATE TRIGGER ${trigger} ${when} = '${b.id}' BEGIN SELECT RAISE(ABORT, 'forced failure'); END`);
    try {
      await expect(alice.inv.bulk([a.id, b.id], { type: "topUpOnePackage" })).rejects.toThrow();
    } finally {
      await env.DB.exec(`DROP TRIGGER ${trigger}`);
    }
    for (const made of [a, b]) {
      expect(await quantityOf(alice, made.id)).toBe(1);
      expect(await history(alice, made.id)).toHaveLength(1);
    }
  });

  /** A Bead with its linked Item. */
  const stocked = async (u: U, code: string, extra: Partial<BeadSpec> = {}) => {
    const { bead, itemId } = await makeBead(u, { code, item: { quantity: 1 }, ...extra });
    return { beadId: bead.id, itemId: itemId! };
  };
  const markOf = async (u: U, beadId: string) => (await u.inv.beads.get(beadId))?.swatchMadeAt;

  it("decision 8: markSwatchMade dates the mark on the Beads of the selected Items and leaves the others", async () => {
    const a = await stocked(alice, "1");
    const b = await stocked(alice, "2");
    const unpicked = await stocked(alice, "3");

    const before = Date.now();
    const result = await alice.inv.bulk([a.itemId, b.itemId], { type: "markSwatchMade" });

    expect(result).toEqual({ changed: 2, skipped: [] });
    for (const { beadId } of [a, b]) {
      const at = (await markOf(alice, beadId))?.getTime();
      expect(at).toBeGreaterThanOrEqual(before);
      expect(at).toBeLessThanOrEqual(Date.now());
    }
    expect(await markOf(alice, unpicked.beadId)).toBeNull();
  });

  it("decision 8: markSwatchMade keeps an earlier date and counts that Item as skipped, not changed", async () => {
    const made = await stocked(alice, "1");
    const fresh = await stocked(alice, "2");
    // A date well in the past, so an overwrite cannot pass for the same moment.
    const earlier = new Date("2026-01-02T03:04:05.000Z");
    await db.update(bead).set({ swatchMadeAt: earlier }).where(eq(bead.id, made.beadId));

    const result = await alice.inv.bulk([made.itemId, fresh.itemId], { type: "markSwatchMade" });

    expect(result).toEqual({ changed: 1, skipped: [{ reason: "swatch_already_made", count: 1 }] });
    expect(await markOf(alice, made.beadId)).toEqual(earlier);
    expect(await markOf(alice, fresh.beadId)).toBeInstanceOf(Date);
  });

  it("decision 8: markSwatchMade skips and counts Items with no Bead, apart from the already marked ones", async () => {
    const made = await stocked(alice, "1");
    await alice.inv.beads.setSwatchMade(made.beadId, true);
    const fresh = await stocked(alice, "2");
    const thread = await make(alice, "Thread");
    const clasp = await make(alice, "Clasp");
    // A Bead with no Item cannot be selected, so it stays as it is.
    const { bead: unstocked } = await makeBead(alice, { code: "3" });

    const result = await alice.inv.bulk([made.itemId, fresh.itemId, thread.id, clasp.id], { type: "markSwatchMade" });

    expect(result).toEqual({
      changed: 1,
      skipped: [
        { reason: "no_bead", count: 2 },
        { reason: "swatch_already_made", count: 1 },
      ],
    });
    expect(await markOf(alice, unstocked.id)).toBeNull();
  });

  it("decision 8: markSwatchMade never marks or counts another user's Items and Beads", async () => {
    const mine = await stocked(alice, "1");
    const theirs = await stocked(bob, "1");
    const theirsMade = await stocked(bob, "2");
    await bob.inv.beads.setSwatchMade(theirsMade.beadId, true);
    const theirsLoose = await make(bob, "Loose");

    const result = await alice.inv.bulk([mine.itemId, theirs.itemId, theirsMade.itemId, theirsLoose.id], { type: "markSwatchMade" });

    expect(result).toEqual({ changed: 1, skipped: [] });
    expect(await markOf(bob, theirs.beadId)).toBeNull();
  });

  it("decision 8: markSwatchMade leaves another user's Bead alone even when the user's own Item points at it", async () => {
    // The service never makes such a link: this proves the Bead update is limited to the user by itself.
    const theirs = await stocked(bob, "1");
    const mine = await make(alice, "Mine");
    await db.update(item).set({ beadId: theirs.beadId }).where(eq(item.id, mine.id));

    expect(await alice.inv.bulk([mine.id], { type: "markSwatchMade" })).toEqual({ changed: 0, skipped: [] });
    expect(await markOf(bob, theirs.beadId)).toBeNull();
  });

  it("decision 8: markSwatchMade marks the Bead of a selected archived Item", async () => {
    const old = await stocked(alice, "1", { item: { quantity: 0, archived: true } });

    expect(await alice.inv.bulk([old.itemId], { type: "markSwatchMade" })).toEqual({ changed: 1, skipped: [] });
    expect(await markOf(alice, old.beadId)).toBeInstanceOf(Date);
  });

  it("decision 8: markSwatchMade is all or nothing: a failure on one Bead leaves every Bead unmarked", async () => {
    const a = await stocked(alice, "1");
    const b = await stocked(alice, "2");
    const trigger = `swatch_fail_${b.beadId.replaceAll("-", "")}`;
    await env.DB.exec(
      `CREATE TRIGGER ${trigger} BEFORE UPDATE ON bead WHEN OLD.id = '${b.beadId}' BEGIN SELECT RAISE(ABORT, 'forced'); END`,
    );
    try {
      await expect(alice.inv.bulk([a.itemId, b.itemId], { type: "markSwatchMade" })).rejects.toThrow();
    } finally {
      await env.DB.exec(`DROP TRIGGER ${trigger}`);
    }
    expect(await markOf(alice, a.beadId)).toBeNull();
  });
});
