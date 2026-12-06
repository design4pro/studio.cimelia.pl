// The Deduction and its Undo (spec #26, ticket #34, ADR 0001). `designService` reads the design and its materials, then
// calls these; each is one D1 batch (one transaction), so a failed statement leaves no partial Deduction or Undo.
import { and, eq, exists, gt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "../db/client";
import { designDeduction, item, stockMovement, type DeductionLines } from "../db/schema";
import type { DesignMaterials } from "./designs";
import { InventoryError } from "./items";
import type { MaterialRow } from "./design-materials";
import { isUniqueViolation } from "./sql";

const round3 = (n: number) => Math.round(n * 1000) / 1000;

type Line = DeductionLines["items"][number];

/**
 * What a Deduction would take, from one read of the materials. One line per stock item (a colour with no reason to skip
 * it): `subtracted` is what the stock covers, `short` what it does not, so `subtracted + short` is the need. The
 * colours that cannot be subtracted are listed with why. Pure.
 */
export function deductionLines(rows: readonly MaterialRow[]): DeductionLines {
  // A stock item serves one colour, but sum per item anyway: an item's need is taken once, from its one stock.
  const byItem = new Map<string, { first: MaterialRow; unit: "g" | "pcs"; stock: number; need: number }>();
  const skipped: DeductionLines["skipped"] = [];
  for (const r of rows) {
    if (r.skipReason) {
      skipped.push({ beadId: r.beadId, code: r.code, label: r.label, reason: r.skipReason });
      continue;
    }
    // No skip reason means a linked, active item counted in g or pcs, with its need worked out.
    if (!r.item || r.stock == null || r.need == null || (r.unit !== "g" && r.unit !== "pcs")) continue;
    const seen = byItem.get(r.item.id);
    byItem.set(r.item.id, { first: seen?.first ?? r, unit: r.unit, stock: r.stock, need: (seen?.need ?? 0) + r.need });
  }
  const items = [...byItem].map(
    ([itemId, { first, unit, stock, need }]): Line => ({
      itemId,
      beadId: first.beadId,
      code: first.code,
      label: first.label,
      unit,
      subtracted: round3(Math.min(stock, need)),
      short: round3(Math.max(need - stock, 0)),
    }),
  );
  return { items, skipped };
}

/** What the stock holds after taking `need` from it, clamped at zero and rounded like every stock change. */
const afterTaking = (need: number) => sql`max(round(${item.quantity} - ${need}, 3), 0)`;

/**
 * Subtracts the design's whole need from stock, once (ADR 0001): the `design_deduction` insert, then per item a
 * `stock_movement` written by insert-select before its item update, so the movement records the real change (what
 * the stock really held, clamped at zero in SQL) and not the JS read. `adjustStock` would refuse a short item.
 * - `conflict`: the design already has a Deduction (the unique index decides a race; the loser's batch rolls back).
 * - `invalid` (decision 33): nothing would be subtracted: every colour skipped, an empty grid, or every item already at
 *   zero. Nothing is written.
 * - `not_found`: the design was deleted between the read and the batch.
 * Accepted window (ADR 0001): a stock change by the same user between the read and the batch can make `subtracted`
 * in the lines differ slightly from the movement; the movements stay the source of truth.
 */
export async function deduct(
  db: Db,
  userId: string,
  target: { id: string; name: string },
  materials: DesignMaterials,
): Promise<{ createdAt: Date; lines: DeductionLines }> {
  if (materials.deduction) throw new InventoryError("conflict", "This design is already subtracted from stock");
  const lines = deductionLines(materials.rows);
  // Decision 33: a Deduction that takes nothing (every colour skipped, an empty grid, every item already at zero) would
  // block a real one and mean nothing, so it is refused.
  if (lines.items.every((l) => l.subtracted <= 0)) throw new InventoryError("invalid", "Nothing to subtract from stock");
  const takes = lines.items.map((l) => ({ itemId: l.itemId, need: round3(l.subtracted + l.short) })).filter((t) => t.need > 0);

  const now = Date.now();
  const insert = db
    .insert(designDeduction)
    .values({ id: crypto.randomUUID(), userId, designId: target.id, lines })
    .returning({ createdAt: designDeduction.createdAt });
  const writes = takes.flatMap(({ itemId, need }) => [
    // Only stock that is there is a movement: an item already at zero gets no zero-delta noise.
    db.insert(stockMovement).select(
      db
        .select({
          id: sql<string>`${crypto.randomUUID()}`.as("id"),
          userId: item.userId,
          itemId: item.id,
          delta: sql<number>`round(${afterTaking(need)} - ${item.quantity}, 3)`.as("delta"),
          quantityAfter: sql<number>`${afterTaking(need)}`.as("quantity_after"),
          reason: sql<string>`'used'`.as("reason"),
          note: sql<string>`${target.name}`.as("note"),
          occurredAt: sql<number>`${now}`.as("occurred_at"),
          createdAt: sql<number>`${now}`.as("created_at"),
        })
        .from(item)
        .where(and(eq(item.userId, userId), eq(item.id, itemId), gt(item.quantity, 0))),
    ),
    db
      .update(item)
      .set({ quantity: afterTaking(need) })
      .where(and(eq(item.userId, userId), eq(item.id, itemId))),
  ]);
  try {
    const [[row]] = await db.batch([insert, ...writes]);
    return { createdAt: row.createdAt, lines };
  } catch (e) {
    if (isUniqueViolation(e, "design_deduction.design_id")) {
      throw new InventoryError("conflict", "This design is already subtracted from stock");
    }
    if (e instanceof Error && /FOREIGN KEY constraint failed/i.test(`${e.message} ${(e.cause as Error | undefined)?.message ?? ""}`)) {
      throw new InventoryError("not_found", "Design not found");
    }
    throw e;
  }
}

/**
 * Undoes the design's Deduction (ADR 0001): per line a positive `adjustment` movement noted "Undo: <design name>" and
 * the item update that adds the subtracted amount back, then the row delete, in one batch. Never refuses for the stock
 * (it only adds), archived items included; a line whose item no longer exists writes nothing. Reads only the item id and
 * `subtracted` from the lines. The movements and updates are guarded by the Deduction row still existing, so two
 * concurrent Undos add back once: the second finds no row and is `not_found`.
 */
export async function undo(db: Db, userId: string, target: { id: string; name: string }): Promise<void> {
  const [saved] = await db
    .select({ id: designDeduction.id, lines: designDeduction.lines })
    .from(designDeduction)
    .where(and(eq(designDeduction.userId, userId), eq(designDeduction.designId, target.id)));
  if (!saved) throw new InventoryError("not_found", "This design has no Deduction to undo");

  const now = Date.now();
  const stillThere = exists(
    db
      .select({ one: sql`1` })
      .from(designDeduction)
      .where(and(eq(designDeduction.id, saved.id), eq(designDeduction.userId, userId))),
  );
  const back = saved.lines.items.filter((l) => l.subtracted > 0);
  const writes = back.flatMap(({ itemId, subtracted }) => [
    db.insert(stockMovement).select(
      db
        .select({
          id: sql<string>`${crypto.randomUUID()}`.as("id"),
          userId: item.userId,
          itemId: item.id,
          delta: sql<number>`${subtracted}`.as("delta"),
          quantityAfter: sql<number>`round(${item.quantity} + ${subtracted}, 3)`.as("quantity_after"),
          reason: sql<string>`'adjustment'`.as("reason"),
          note: sql<string>`${`Undo: ${target.name}`}`.as("note"),
          occurredAt: sql<number>`${now}`.as("occurred_at"),
          createdAt: sql<number>`${now}`.as("created_at"),
        })
        .from(item)
        .where(and(eq(item.userId, userId), eq(item.id, itemId), stillThere)),
    ),
    db
      .update(item)
      .set({ quantity: sql`round(${item.quantity} + ${subtracted}, 3)` })
      .where(and(eq(item.userId, userId), eq(item.id, itemId), stillThere)),
  ]);
  const remove = db
    .delete(designDeduction)
    .where(and(eq(designDeduction.id, saved.id), eq(designDeduction.userId, userId)))
    .returning({ id: designDeduction.id });
  // The delete is last, so the list is never empty; `batch` wants a tuple with a first element, which the spread hides.
  const statements: BatchItem<"sqlite">[] = [...writes, remove];
  const [first, ...rest] = statements;
  const results = await db.batch([first, ...rest]);
  const deleted = results[results.length - 1] as { id: string }[];
  if (deleted.length === 0) throw new InventoryError("not_found", "This design has no Deduction to undo");
}
