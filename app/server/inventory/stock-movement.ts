import { and, eq, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { Db } from "../db/client";
import { item, stockMovement } from "../db/schema";
import type { MovementReason } from "~/lib/domain";

export type MovementFromItem = {
  /** The row's id, when a later statement of the batch has to find the row (a guard on it). Default: a new one. */
  id?: string;
  userId: string;
  itemId: string;
  /** A number, or SQL over the item row as it is when the statement runs. */
  delta: number | SQL;
  /** SQL over the item row as it is when the statement runs: an earlier statement of the batch may have changed it. */
  quantityAfter: SQLWrapper;
  reason: MovementReason;
  note: string | null;
  /** The time of the movement, in ms; one value per batch, so its movements sort together. */
  at: number;
  /** More conditions on the item row. The movement is written only while they hold, so a lost race writes nothing. */
  when?: SQL;
};

/** What every movement of one statement shares. */
export type MovementValues = Omit<MovementFromItem, "id" | "itemId" | "when">;

function insertMovements(db: Db, m: MovementValues, id: SQL<string>, where: SQL | undefined) {
  return db.insert(stockMovement).select(
    db
      .select({
        id: id.as("id"),
        userId: item.userId,
        itemId: item.id,
        delta: sql<number>`${m.delta}`.as("delta"),
        quantityAfter: sql<number>`${m.quantityAfter}`.as("quantity_after"),
        reason: sql<string>`${m.reason}`.as("reason"),
        note: sql<string | null>`${m.note}`.as("note"),
        occurredAt: sql<number>`${m.at}`.as("occurred_at"),
        createdAt: sql<number>`${m.at}`.as("created_at"),
      })
      .from(item)
      .where(and(eq(item.userId, m.userId), where)),
  );
}

/**
 * One `stock_movement` row written by `insert … select` from the user's item, so its `delta` and `quantity_after` come
 * from the stock the batch finds and not from a JS read, and a `when` that no longer holds writes no row. Put it in a
 * batch before the item update (or after, when `quantityAfter` is the new quantity), as that order decides what it sees.
 */
export function insertMovementFromItem(db: Db, m: MovementFromItem) {
  return insertMovements(db, m, sql<string>`${m.id ?? crypto.randomUUID()}`, and(eq(item.id, m.itemId), m.when));
}

/** The same row for each of the user's items that `where` picks, in one statement; the database makes their ids. */
export function insertMovementsFromItems(db: Db, m: MovementValues & { where: SQL }) {
  return insertMovements(db, m, sql<string>`lower(hex(randomblob(16)))`, m.where);
}
