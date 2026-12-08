import { and, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { bulkSchema, type BulkAction } from "~/lib/schemas";
import type { Db } from "../db/client";
import { item } from "../db/schema";
import { parseInput } from "./parse";

export type BulkSkipReason = "already_archived" | "not_archived";
/** What a Bulk action did: Items changed, and the user's selected Items it left alone, by reason. */
export type BulkResult = { changed: number; skipped: { reason: BulkSkipReason; count: number }[] };

/**
 * One Bulk action on the user's Items among `ids`; any other id is ignored. Each action is one D1 batch, all or
 * nothing, and every statement in it is limited to the user by `selected`.
 */
export function bulkActions(db: Db, userId: string) {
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
    const reason = archived ? "already_archived" : "not_archived";
    return { changed: rows.length, skipped: count > 0 ? [{ reason, count }] : [] };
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
    }
  };
}
