import { and, eq, exists, inArray, isNotNull, isNull, not, sql, type SQL } from "drizzle-orm";
import { bulkSchema, type BulkAction } from "~/lib/schemas";
import type { Db } from "../db/client";
import { bead, category, item, location } from "../db/schema";
import { userCaps, type Caps } from "./caps";
import { fitsAfterAdding, InventoryError } from "./items";
import { parseInput } from "./parse";
import { insertMovementsFromItems } from "./stock-movement";

export type BulkSkipReason =
  | "already_archived"
  | "not_archived"
  | "location_unchanged"
  | "category_unchanged"
  | "no_package_size"
  | "over_limit"
  | "no_bead"
  | "swatch_already_made";
/** What a Bulk action did: Items changed, and the user's selected Items it left alone, by reason. */
export type BulkResult = { changed: number; skipped: { reason: BulkSkipReason; count: number }[] };

/** The two things an Item points at that a Bulk action may change. */
const REFERENCES = {
  locationId: { table: location, label: "Location", unchanged: "location_unchanged" },
  categoryId: { table: category, label: "Category", unchanged: "category_unchanged" },
} as const;

/** Reasons nothing was skipped for are left out. */
function resultOf(changed: number, ...skipped: [BulkSkipReason, number][]): BulkResult {
  return { changed, skipped: skipped.filter(([, count]) => count > 0).map(([reason, count]) => ({ reason, count })) };
}

/**
 * One Bulk action on the user's Items among `ids`; any other id is ignored. Each action is one D1 batch, all or
 * nothing, and every statement in it is limited to the user by `selected`.
 */
export function bulkActions(db: Db, userId: string, caps: Caps = userCaps(db, userId)) {
  async function setArchived(selected: SQL, archived: boolean): Promise<BulkResult> {
    const isArchived = isNotNull(item.archivedAt);
    const isActive = isNull(item.archivedAt);
    // The count first: after the update it would take in the Items just changed.
    const [[{ count }], rows] = await db.batch([
      db
        .select({ count: sql<number>`count(*)` })
        .from(item)
        .where(and(selected, archived ? isArchived : isActive)),
      db
        .update(item)
        .set({ archivedAt: archived ? new Date() : null })
        .where(and(selected, archived ? isActive : isArchived))
        .returning({ id: item.id }),
    ]);
    return resultOf(rows.length, [archived ? "already_archived" : "not_archived", count]);
  }

  /**
   * Points the selected Items at `targetId`, or at nothing. A target the user does not own is refused and nothing is
   * written: the update checks it itself, so one deleted meanwhile is never written either.
   */
  async function setReference(selected: SQL, field: keyof typeof REFERENCES, targetId: string | null): Promise<BulkResult> {
    const { table, label, unchanged } = REFERENCES[field];
    // `is`, not `=`: NULL is a value here (no Location, no Category).
    const there = sql`${item[field]} is ${targetId}`;
    const target = db
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.userId, userId), eq(table.id, targetId ?? "")));
    const [owned, [{ count }], rows] = await db.batch([
      target,
      db.select({ count: sql<number>`count(*)` }).from(item).where(and(selected, there)),
      db
        .update(item)
        .set({ [field]: targetId })
        .where(and(selected, not(there), targetId === null ? undefined : exists(target)))
        .returning({ id: item.id }),
    ]);
    if (targetId !== null && owned.length === 0) throw new InventoryError("invalid", `${label} not found`, field);
    return resultOf(rows.length, [unchanged, count]);
  }

  /**
   * One package more of every selected Item that has a package size and room for it under the stock limit, each as a
   * purchase.
   */
  async function topUp(selected: SQL): Promise<BulkResult> {
    // To three decimals, like every quantity. NULL and 0 are no package size.
    const pack = sql<number>`round(${item.packageSize}, 3)`;
    const hasPack = sql`coalesce(${pack}, 0) > 0`;
    const fits = fitsAfterAdding(pack);
    const packed = and(selected, hasPack, fits)!;
    const after = sql<number>`round(${item.quantity} + ${pack}, 3)`;
    // One movement per Item topped up; all or none.
    const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(item).where(packed);
    await caps.assertRoom({ stockMovements: count });
    const [[noPack], [over], , rows] = await db.batch([
      db
        .select({ count: sql<number>`count(*)` })
        .from(item)
        .where(and(selected, not(hasPack))),
      db
        .select({ count: sql<number>`count(*)` })
        .from(item)
        .where(and(selected, hasPack, not(fits))),
      // Before the update: `after` is worked out from the quantity the Item has now.
      insertMovementsFromItems(db, {
        userId,
        where: packed,
        delta: pack,
        quantityAfter: after,
        reason: "purchase",
        note: null,
        at: Date.now(),
      }),
      db.update(item).set({ quantity: after }).where(packed).returning({ id: item.id }),
    ]);
    return resultOf(rows.length, ["no_package_size", noPack.count], ["over_limit", over.count]);
  }

  /**
   * Swatch made on the Beads of the selected Items; a mark already there keeps its date. A Bead has at most one of the
   * user's Items (`item_user_bead_uq`), so the Beads changed or left alone count the Items too.
   */
  async function markSwatchMade(selected: SQL): Promise<BulkResult> {
    const linked = db.select({ beadId: item.beadId }).from(item).where(selected);
    const beads = and(eq(bead.userId, userId), inArray(bead.id, linked));
    // The counts first: after the update `already` would take in the Beads just marked.
    const [[unlinked], [already], rows] = await db.batch([
      db
        .select({ count: sql<number>`count(*)` })
        .from(item)
        .where(and(selected, isNull(item.beadId))),
      db
        .select({ count: sql<number>`count(*)` })
        .from(bead)
        .where(and(beads, isNotNull(bead.swatchMadeAt))),
      db
        .update(bead)
        .set({ swatchMadeAt: new Date() })
        .where(and(beads, isNull(bead.swatchMadeAt)))
        .returning({ id: bead.id }),
    ]);
    return resultOf(rows.length, ["no_bead", unlinked.count], ["swatch_already_made", already.count]);
  }

  return async function bulk(rawIds: string[], rawAction: BulkAction): Promise<BulkResult> {
    const { ids, action } = parseInput(bulkSchema, { ids: rawIds, action: rawAction });
    // The ids travel as one JSON parameter: D1 allows 100 bound parameters a query, and there may be 200 ids.
    const selected = and(eq(item.userId, userId), sql`${item.id} in (select value from json_each(${JSON.stringify(ids)}))`)!;
    switch (action.type) {
      case "archive":
        return setArchived(selected, true);
      case "unarchive":
        return setArchived(selected, false);
      case "moveToLocation":
        return setReference(selected, "locationId", action.locationId);
      case "setCategory":
        return setReference(selected, "categoryId", action.categoryId);
      case "topUpOnePackage":
        return topUp(selected);
      case "markSwatchMade":
        return markSwatchMade(selected);
    }
  };
}
