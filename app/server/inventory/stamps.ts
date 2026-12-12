// Stamps (issue #253, spec #247). Every query is scoped by `userId`.
import { and, asc, desc, eq, getTableColumns, sql, type SQL } from "drizzle-orm";
import { stripControls } from "~/lib/beading/palette";
import { customLabel, cutRegion, padToStagger, type StampColor } from "~/lib/beading/stamp";
import {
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
import { beadEntry, beadMap } from "./designs";
import { InventoryError } from "./error";
import { parseInput } from "./parse";

/** A Stamp as a caller gets it: the row without its owner. */
export type StampView = Omit<Stamp, "userId">;

type BeadColor = Extract<StampColor, { kind: "bead" }>;

/** The copies a bead colour keeps of its Bead: those of a Palette entry (`beadEntry`), without a symbol, and the brand. */
function beadColor(b: BeadWithStock): BeadColor {
  const { symbol: _symbol, ...entry } = beadEntry({ beadId: b.id, symbol: "" }, b);
  return { ...entry, brand: b.brand === null ? null : stripControls(b.brand) };
}

/** What a bead colour whose Bead is gone comes back as: a custom colour a Design can take. */
function orphanColor({ hex, label }: BeadColor): StampColor {
  return { kind: "custom", hex, label: customLabel(label, hex) };
}

/** `values` as the select list of an `insert … select`: one parameter per column, so the insert can carry a `where`. */
function selectionOf(values: Stamp) {
  const columns = getTableColumns(stamp);
  const entries = (Object.keys(columns) as (keyof Stamp)[]).map((key) => [key, sql`${sql.param(values[key], columns[key])}`.as(key)]);
  return Object.fromEntries(entries) as Record<keyof Stamp, SQL.Aliased>;
}

/** `maxStamps`: a smaller cap than `USER_CAPS.stamps`, for tests. */
export function stampService(db: Db, userId: string, maxStamps: number = USER_CAPS.stamps) {
  const { getMany } = beadService(db, userId);
  const own = eq(stamp.userId, userId);
  const rowOf = (id: string) => and(own, eq(stamp.id, id));
  const notFound = () => new InventoryError("not_found", "Stamp not found");

  /** The user's Beads that the colours of `rows` name; a deleted one is not among them. */
  const beadsOf = (rows: Stamp[]) =>
    beadMap(
      getMany,
      rows.flatMap((r) => r.colors),
    );

  /** A bead colour shows its Bead as it is now, or comes back as a custom colour when the Bead is gone. */
  async function views(rows: Stamp[], found?: Map<string, BeadWithStock>): Promise<StampView[]> {
    const beads = found ?? (await beadsOf(rows));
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
    const v = parseInput(stampCreateSchema, input);
    const { name, stitch, drop, colors } = v;
    const fromFringe = cutRegion(v) === "fringe";
    const beads = await beadMap(getMany, colors);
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
      fromFringe,
      ...padToStagger({ ...v, fromFringe }),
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

  /** One Stamp to place, with the Beads of its colours that are still there. */
  async function get(id: string): Promise<{ stamp: StampView; beads: BeadWithStock[] }> {
    const [row] = await db.select().from(stamp).where(rowOf(id));
    if (!row) throw notFound();
    const beads = await beadsOf([row]);
    return { stamp: (await views([row], beads))[0], beads: [...beads.values()] };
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

  return { create, list, get, rename, remove };
}
