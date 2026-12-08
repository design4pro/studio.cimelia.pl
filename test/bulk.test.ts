/** Bulk actions (spec #76, ticket #84): `inventory(db, userId).bulk(ids, action)` on D1. */
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { BulkAction } from "~/lib/schemas";
import { makeUser, type U } from "./design-materials-fixtures";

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
});
