// The per-user count caps (issue #229). A write that creates Items, Beads or Stock movements asks `assertRoom` first;
// images are held to theirs in `../images`, and Stamps to theirs as a condition of the insert (`./stamps`), which saves
// running at once cannot pass. Every count is scoped by `userId`. Only creation is held to a cap, so a user already over
// one keeps, edits and deletes what they have.
import { and, count, eq } from "drizzle-orm";
import { capOf, USER_CAPS, type UserCap } from "~/lib/user-caps";
import en from "~/locales/en/translation";
import type { Db } from "../db/client";
import { bead, item, stockMovement } from "../db/schema";
import { InventoryError } from "./error";

export type CapLimits = Partial<Record<UserCap, number>>;
type RowCap = Extract<UserCap, "items" | "beads" | "stockMovements">;

/** The refusal of a creation that would pass a cap: `limit`, with the cap as its `field`, in the UI's English words. */
export const capError = (cap: UserCap, max: number) => new InventoryError("limit", en.caps[cap].replace("{{max}}", String(max)), cap);

/** The cap that refused a write, read from what the service threw; null for any other error. */
export const capOfError = (e: unknown) => (e instanceof InventoryError ? capOf({ error: e.code, field: e.field }) : null);

/** `limits`: smaller caps than `USER_CAPS`, for tests. */
export function userCaps(db: Db, userId: string, limits: CapLimits = {}) {
  const counts: Record<RowCap, () => Promise<number>> = {
    items: async () => (await db.select({ n: count() }).from(item).where(eq(item.userId, userId)))[0].n,
    beads: async () => (await db.select({ n: count() }).from(bead).where(eq(bead.userId, userId)))[0].n,
    // Through the user's Items: `stock_movement` has an index on `item_id` and none on `user_id`, so counting by user
    // alone would read every user's history. Every movement belongs to an Item of the same user.
    stockMovements: async () =>
      (
        await db
          .select({ n: count() })
          .from(item)
          .innerJoin(stockMovement, eq(stockMovement.itemId, item.id))
          .where(and(eq(item.userId, userId), eq(stockMovement.userId, userId)))
      )[0].n,
  };

  /**
   * `limit` when creating this many more would take the user past a cap; creating none is never refused. A soft cap,
   * like the one on Designs: a write running at the same moment can pass the same count (accepted race).
   */
  async function assertRoom(adding: Partial<Record<RowCap, number>>) {
    for (const [cap, n] of Object.entries(adding) as [RowCap, number][]) {
      const max = limits[cap] ?? USER_CAPS[cap];
      if (n > 0 && (await counts[cap]()) + n > max) throw capError(cap, max);
    }
  }

  return { assertRoom };
}

export type Caps = ReturnType<typeof userCaps>;
