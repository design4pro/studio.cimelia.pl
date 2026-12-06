// The shopping list (spec #26, ticket #36, ADR 0002): catalog beads to buy, one row per user and bead. Every query is
// scoped by `userId`. "Add bought to stock" (ticket #37) is a later method of this module.
import { and, asc, eq, sql } from "drizzle-orm";
import type { BeadUnit } from "~/lib/domain";
import { shoppingBoughtSchema, shoppingUpdateSchema, type ShoppingBoughtInput, type ShoppingUpdateInput } from "~/lib/schemas";
import type { Db } from "../db/client";
import { bead, design, item, shoppingItem } from "../db/schema";
import type { designService } from "./designs";
import { InventoryError } from "./items";
import { parseInput } from "./parse";
import { shortfallOf } from "./restock";

/** Why a design colour could not be put on the list: a custom colour has no catalog bead; a gram bead has no beads per gram. */
export type NotAddedReason = "custom" | "no_beads_per_gram";

export type AddShortfallsResult = {
  /** The Shortfall added for each bead, in the unit it is stored in. Not the row's total: that is `list()`. */
  added: { beadId: string; label: string; code: string | null; quantity: number; unit: BeadUnit }[];
  notAdded: { label: string; code: string | null; reason: NotAddedReason }[];
  /** Colours whose stock already covers what the design needs. */
  enough: number;
};

export type ShoppingListItem = {
  id: string;
  beadId: string;
  name: string;
  brand: string | null;
  code: string | null;
  colorHex: string | null;
  quantity: number;
  unit: BeadUnit;
  /** Whole packages that cover the quantity, as a hint; null without a package size. */
  packs: number | null;
  bought: boolean;
  /** The design the latest Shortfall came from; null when the design is gone. */
  sourceDesign: { id: string; name: string } | null;
};

/** What a write to one row answers: the row as it is now. */
export type ShoppingRowState = { id: string; quantity: number; unit: BeadUnit; bought: boolean };

/** Rows per insert: 8 bound values each, under D1's limit of 100 bound parameters per statement. */
const ROWS_PER_INSERT = 10;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

type Designs = Pick<ReturnType<typeof designService>, "materials">;

function isForeignKeyViolation(e: unknown) {
  for (let cur = e, depth = 0; cur instanceof Error && depth < 5; cur = cur.cause, depth++) {
    if (/FOREIGN KEY constraint failed/i.test(cur.message)) return true;
  }
  return false;
}

export function shoppingService(db: Db, userId: string, designs: Designs) {
  const own = eq(shoppingItem.userId, userId);
  const rowOf = (id: string) => and(own, eq(shoppingItem.id, id));

  async function getRow(id: string) {
    const [row] = await db
      .select({ id: shoppingItem.id, quantity: shoppingItem.quantity, unit: shoppingItem.unit, boughtAt: shoppingItem.boughtAt })
      .from(shoppingItem)
      .where(rowOf(id));
    return row ?? null;
  }

  /**
   * Puts the Shortfall of every catalog bead of a design on the list. The beads come from the stored palette, never
   * from the caller. A bead already on the list gets the amount added to its open quantity and the design becomes
   * its source; a bought row is open again, as there is more to buy. If the row's unit differs from the new Shortfall's
   * (the stock item changed unit since), the new amount replaces the old: two units are never added.
   * Custom colours and gram beads with no beads per gram are returned as not added, with why.
   * `not_found` when the design is not the user's.
   */
  async function addShortfalls(designId: string): Promise<AddShortfallsResult> {
    const { rows } = await designs.materials(designId);
    // A design's palette holds a bead once (`designs.save` refuses a repeat), so each bead is one row here.
    const wanted: AddShortfallsResult["added"] = [];
    const notAdded: AddShortfallsResult["notAdded"] = [];
    let enough = 0;
    for (const row of rows) {
      if (!row.beadId) notAdded.push({ label: row.label, code: row.code, reason: "custom" });
      else if (!row.shortfall) notAdded.push({ label: row.label, code: row.code, reason: "no_beads_per_gram" });
      else if (row.shortfall.amount <= 0) enough++;
      else wanted.push({ beadId: row.beadId, label: row.label, code: row.code, quantity: row.shortfall.amount, unit: row.shortfall.unit });
    }

    const now = new Date();
    const statements = [];
    for (let i = 0; i < wanted.length; i += ROWS_PER_INSERT) {
      statements.push(
        db
          .insert(shoppingItem)
          .values(
            wanted.slice(i, i + ROWS_PER_INSERT).map((w) => ({
              userId,
              beadId: w.beadId,
              quantity: w.quantity,
              unit: w.unit,
              sourceDesignId: designId,
              createdAt: now,
              updatedAt: now,
            })),
          )
          .onConflictDoUpdate({
            target: [shoppingItem.userId, shoppingItem.beadId],
            set: {
              quantity: sql`round(case when ${shoppingItem.unit} = excluded.unit then ${shoppingItem.quantity} + excluded.quantity else excluded.quantity end, 3)`,
              unit: sql`excluded.unit`,
              sourceDesignId: sql`excluded.source_design_id`,
              boughtAt: null,
              updatedAt: now,
            },
          }),
      );
    }
    if (statements.length) {
      try {
        await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
      } catch (e) {
        // A bead deleted between the read and the write: the design no longer matches what was read.
        if (isForeignKeyViolation(e)) throw new InventoryError("conflict", "A bead was deleted while the list was updated");
        throw e;
      }
    }
    return { added: wanted, notAdded, enough };
  }

  /** The user's rows, open ones first and then the bought ones, each by bead name. */
  async function list(): Promise<ShoppingListItem[]> {
    const rows = await db
      .select({
        id: shoppingItem.id,
        beadId: shoppingItem.beadId,
        quantity: shoppingItem.quantity,
        unit: shoppingItem.unit,
        boughtAt: shoppingItem.boughtAt,
        name: bead.name,
        brand: bead.brand,
        code: bead.manufacturerCode,
        colorHex: bead.colorHex,
        beadPackageSize: bead.packageSize,
        itemUnit: item.unit,
        itemPackageSize: item.packageSize,
        designId: design.id,
        designName: design.name,
      })
      .from(shoppingItem)
      .innerJoin(bead, and(eq(bead.id, shoppingItem.beadId), eq(bead.userId, userId)))
      .leftJoin(item, and(eq(item.beadId, bead.id), eq(item.userId, userId)))
      .leftJoin(design, and(eq(design.id, shoppingItem.sourceDesignId), eq(design.userId, userId)))
      .where(own)
      .orderBy(asc(sql`${shoppingItem.boughtAt} is not null`), asc(bead.name), asc(shoppingItem.id));
    return rows.map((r) => {
      // The package size of the side whose unit the row is in: the linked item's, else the bead's (as `materials` does).
      const packageSize = r.itemUnit === r.unit ? r.itemPackageSize : r.beadPackageSize;
      return {
        id: r.id,
        beadId: r.beadId,
        name: r.name,
        brand: r.brand,
        code: r.code,
        colorHex: r.colorHex,
        quantity: r.quantity,
        unit: r.unit,
        packs: shortfallOf({ need: r.quantity, quantity: 0, packageSize, price: null, currency: null }).packs,
        bought: r.boughtAt != null,
        sourceDesign: r.designId && r.designName != null ? { id: r.designId, name: r.designName } : null,
      };
    });
  }

  /** Changes how much to buy. Pieces are whole; grams keep 3 decimals. `not_found` when the row is not the user's. */
  async function update(id: string, input: ShoppingUpdateInput): Promise<ShoppingRowState> {
    const v = parseInput(shoppingUpdateSchema, input);
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Shopping list item not found");
    const quantity = round3(v.quantity);
    if (row.unit === "pcs" && !Number.isInteger(quantity)) {
      throw new InventoryError("invalid", "Pieces are whole numbers", "quantity", { quantity: ["Pieces are whole numbers"] });
    }
    const [written] = await db
      .update(shoppingItem)
      .set({ quantity })
      .where(rowOf(id))
      .returning({ id: shoppingItem.id, quantity: shoppingItem.quantity, unit: shoppingItem.unit, boughtAt: shoppingItem.boughtAt });
    if (!written) throw new InventoryError("not_found", "Shopping list item not found");
    return { id: written.id, quantity: written.quantity, unit: written.unit, bought: written.boughtAt != null };
  }

  /** Ticks a row bought, or takes the tick off. `not_found` when the row is not the user's. */
  async function setBought(id: string, bought: ShoppingBoughtInput["bought"]): Promise<ShoppingRowState> {
    const v = parseInput(shoppingBoughtSchema, { bought });
    const [written] = await db
      .update(shoppingItem)
      .set({ boughtAt: v.bought ? new Date() : null })
      .where(rowOf(id))
      .returning({ id: shoppingItem.id, quantity: shoppingItem.quantity, unit: shoppingItem.unit, boughtAt: shoppingItem.boughtAt });
    if (!written) throw new InventoryError("not_found", "Shopping list item not found");
    return { id: written.id, quantity: written.quantity, unit: written.unit, bought: written.boughtAt != null };
  }

  /** Takes a row off the list. `not_found` when the row is not the user's. */
  async function remove(id: string): Promise<void> {
    const [row] = await db.delete(shoppingItem).where(rowOf(id)).returning({ id: shoppingItem.id });
    if (!row) throw new InventoryError("not_found", "Shopping list item not found");
  }

  return { addShortfalls, list, update, setBought, remove };
}
