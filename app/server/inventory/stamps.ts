// Stamps (issue #253, spec #247). Every query is scoped by `userId`.
import { and, asc, desc, eq, getTableColumns, sql, type SQL } from "drizzle-orm";
import { NO_COLOR_HEX, stripControls } from "~/lib/beading/palette";
import { padToStagger, type StampColor } from "~/lib/beading/stamp";
import {
  MAX_LABEL,
  stampCreateSchema,
  stampMatchSchema,
  stampRenameSchema,
  type StampCreateInput,
  type StampMatchInput,
  type StampRenameInput,
} from "~/lib/schemas";
import { USER_CAPS } from "~/lib/user-caps";
import type { Db } from "../db/client";
import { stamp, type Stamp } from "../db/schema";
import { beadService, type BeadWithStock } from "./beads";
import { capError } from "./caps";
import { InventoryError } from "./error";
import { parseInput } from "./parse";

/** A Stamp as a caller gets it: the row without its owner. */
export type StampView = Omit<Stamp, "userId">;

type BeadColor = Extract<StampColor, { kind: "bead" }>;

/** The copies a bead colour keeps of its Bead, with control characters dropped as in a Palette entry (ADR 0009). */
function beadColor(b: BeadWithStock): BeadColor {
  return {
    kind: "bead",
    beadId: b.id,
    hex: b.colorHex ?? NO_COLOR_HEX,
    brand: b.brand === null ? null : stripControls(b.brand),
    code: b.manufacturerCode === null ? null : stripControls(b.manufacturerCode),
    label: stripControls(b.name),
  };
}

/**
 * What a bead colour whose Bead is gone comes back as: a custom colour a Design can take. A Bead's name may be longer
 * than a custom colour's label; the cut may halve a surrogate pair, which `stripControls` then drops.
 */
function orphanColor({ hex, label }: BeadColor): StampColor {
  return { kind: "custom", hex, label: stripControls(label.slice(0, MAX_LABEL)).trim() || hex };
}

/** `values` as the select list of an `insert … select`: one parameter per column, so the insert can carry a `where`. */
function selectionOf(values: Stamp) {
  const columns = getTableColumns(stamp);
  const entries = (Object.keys(columns) as (keyof Stamp)[]).map((key) => [key, sql`${sql.param(values[key], columns[key])}`.as(key)]);
  return Object.fromEntries(entries) as Record<keyof Stamp, SQL.Aliased>;
}

export function stampService(
  db: Db,
  userId: string,
  getMany: (ids: string[]) => Promise<BeadWithStock[]> = beadService(db, userId).getMany,
  maxStamps: number = USER_CAPS.stamps,
) {
  const own = eq(stamp.userId, userId);
  const rowOf = (id: string) => and(own, eq(stamp.id, id));
  const notFound = () => new InventoryError("not_found", "Stamp not found");

  /** The user's own Beads that these colours name, read in as few queries as D1 allows. */
  async function beadsOf(colors: readonly { kind: string; beadId?: string }[]) {
    const ids = colors.flatMap((c) => (c.kind === "bead" && c.beadId ? [c.beadId] : []));
    return new Map((ids.length ? await getMany(ids) : []).map((b) => [b.id, b]));
  }

  /** A bead colour shows its Bead as it is now, or comes back as a custom colour when the Bead is gone. */
  async function views(rows: Stamp[]): Promise<StampView[]> {
    const beads = await beadsOf(rows.flatMap((r) => r.colors));
    return rows.map(({ userId: _userId, colors, ...row }) => ({
      ...row,
      colors: colors.map((c) => {
        if (c.kind !== "bead") return c;
        const b = beads.get(c.beadId);
        return b ? beadColor(b) : orphanColor(c);
      }),
    }));
  }

  async function view(row: Stamp | undefined) {
    if (!row) throw notFound();
    return (await views([row]))[0];
  }

  /**
   * Saves a cut of a Design as a Stamp. The cap is a condition of the insert itself, one statement, so saves running at
   * once cannot pass it.
   */
  async function create(input: StampCreateInput): Promise<StampView> {
    const { name, stitch, drop, col, row: cutRow, cols, rows, cells, colors } = parseInput(stampCreateSchema, input);
    const beads = await beadsOf(colors);
    const stored = colors.map((c): StampColor => {
      if (c.kind === "custom") return c;
      const b = beads.get(c.beadId);
      if (!b) throw new InventoryError("invalid", "A bead of the Stamp was not found", "colors");
      return beadColor(b);
    });
    const now = new Date();
    const values: Stamp = {
      id: crypto.randomUUID(),
      userId,
      name,
      stitch,
      drop,
      ...padToStagger({ stitch, drop, col, row: cutRow, cols, rows, cells }),
      colors: stored,
      createdAt: now,
      updatedAt: now,
    };
    const [row] = await db
      .insert(stamp)
      .select(db.select(selectionOf(values)).from(sql`(select 1)`).where(sql`(select count(*) from ${stamp} where ${own}) < ${maxStamps}`))
      .returning();
    if (!row) throw capError("stamps", maxStamps);
    return view(row);
  }

  /** The Stamps usable on a Design with this Stitch and Drop count, newest first. */
  async function list(match: StampMatchInput): Promise<StampView[]> {
    const { stitch, drop } = parseInput(stampMatchSchema, match);
    const rows = await db
      .select()
      .from(stamp)
      .where(and(own, eq(stamp.stitch, stitch), eq(stamp.drop, drop)))
      .orderBy(desc(stamp.createdAt), asc(stamp.id));
    return views(rows);
  }

  async function rename(id: string, input: StampRenameInput): Promise<StampView> {
    const { name } = parseInput(stampRenameSchema, input);
    const [row] = await db.update(stamp).set({ name }).where(rowOf(id)).returning();
    return view(row);
  }

  async function remove(id: string) {
    const [row] = await db.delete(stamp).where(rowOf(id)).returning({ id: stamp.id });
    if (!row) throw notFound();
  }

  return { create, list, rename, remove };
}
