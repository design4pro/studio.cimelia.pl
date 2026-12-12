// Bead designs (plan bead-designer-phase-2 §3.9). Same closure pattern as beadService: every query is
// scoped by `own`. Server-owned fields (palette copies, preview, beadworkLengthMm, revision) are computed
// here, never taken from input.
import { and, asc, count, desc, eq, exists, getTableColumns, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { beadFacts, type BeadFacts } from "~/lib/beading/bead-facts";
import { beadMode, type BeadMode, type Progress } from "~/lib/beading/bead-mode";
import { readDesignFile, shortLabel, toDesignFile, type DesignFile } from "~/lib/beading/design-file";
import type { BeadGeometry } from "~/lib/beading/geometry";
import { countColors, createGrid, decodeGrid, decodeMask, emptyGridText, encodeMask, type Grid } from "~/lib/beading/grid";
import { colorwayNameKey, NO_COLOR_HEX, stripControls, type PaletteEntry } from "~/lib/beading/palette";
import { makePreview, type Preview } from "~/lib/beading/preview";
import {
  clampReference,
  DEFAULT_REFERENCE_OPACITY,
  type ReferenceImage,
  type ReferenceImageView,
  type ReferencePlacement,
} from "~/lib/beading/reference-image";
import { DESIGN_BEADS, defaultsFor, designBeadGeometry } from "~/lib/beading/sizing";
import { designStats, type StatsPaletteEntry } from "~/lib/beading/stats";
import { colsProblems, type Corner, fringeProblem, type StartMethod, stitchRules } from "~/lib/beading/stitches";
import { DESIGN_SIZE_FIELD } from "~/lib/design-save-limit";
import {
  loomLookFor,
  loomLookOf,
  toDesignStitch,
  type BeadShapeForDesign,
  type Cord,
  type DesignStitch,
  type LoomLook,
  type Stitch,
} from "~/lib/domain";
import {
  designCreateSchema,
  designSaveSchema,
  designSettingsSchema,
  designTrackerSchema,
  referencePlacementSchema,
  referenceSettingsSchema,
  type DesignCreateInput,
  type DesignFilter,
  type DesignSaveInput,
  type DesignSettingsInput,
  type DesignTrackerInput,
  type SavePaletteEntry,
} from "~/lib/schemas";
import type { Db } from "../db/client";
import { bead, design, designDeduction, item, type DeductionLines, type Design } from "../db/schema";
import { ImageError, images, imageUrl, type ImageStore } from "../images";
import { beadService, type BeadStock, type BeadWithStock } from "./beads";
import { userCaps, type Caps } from "./caps";
import { deduct, undo } from "./deduction";
import { deductionDiffers, materialRow, subtractableCount, sumPerBead, type MaterialColor, type MaterialRow } from "./design-materials";
import { InventoryError } from "./items";
import { parseInput } from "./parse";
import { anyPaletteEntry, escapeLike, sameText } from "./sql";

/** A palette entry plus the current data of its bead (null for a custom colour). */
export type PaletteView = PaletteEntry & {
  bead:
    | ({
        id: string;
        name: string;
        colorHex: string | null;
        code: string | null;
        sizeLabel: string | null;
        archived: boolean;
        geometry: BeadGeometry;
        stock: BeadStock | null;
      } & BeadFacts)
    | null;
};
export type DesignMaterials = {
  /** The name of the Current colourway, the one these figures are for; null when it has none. */
  colorwayName: string | null;
  rows: MaterialRow[];
  /** How many colours a Deduction would subtract (`subtractableCount`): the one rule the Subtract button follows. */
  subtractableCount: number;
  /** The design's one Deduction, if any: when, what it took, and whether today's counts differ from it. */
  deduction: { createdAt: Date; lines: DeductionLines; differs: boolean } | null;
};
/** One Legend row of the Print page: a colour the design uses, with nothing about stock (spec #42, Q21). */
export type LegendRow = {
  symbol: string;
  /** The bead's manufacturer code; null for a custom colour. */
  code: string | null;
  label: string;
  colorHex: string;
  count: number;
  /** ≈ grams, to 0.1; null when beads per gram is unknown. */
  grams: number | null;
};
/**
 * What the Print page is given of the design: the fields it prints, and per palette colour the beads per gram and the
 * bead length its size estimate uses. Nothing of stock, a linked item or the bead row (spec #42, Q21).
 */
export type PrintDesign = {
  id: string;
  name: string;
  stitch: DesignStitch;
  cols: number;
  rows: number;
  /** The Drop count (ADR 0010): the chart groups this many beads of a row. */
  drop: number;
  /** The Fringe rows of a brick design (ADR 0010): the last this many rows are read and drawn as Fringe strands; 0 for none. */
  fringeRows: number;
  grid: string;
  beadSize: string;
  beadShape: BeadShapeForDesign;
  cord: Cord | null;
  claspMm: number | null;
  /** Palette order is the cell value: entry v is the colour of cells holding v. */
  palette: { symbol: string; hex: string; label: string; code: string | null; beadsPerGram: number | null; lengthMm: number | null }[];
} & LoomLook; // a loom's Ending, Warps shown and Warp colour (ADR 0012); the defaults on another stitch
/**
 * The one read of the Print page: the design as it prints, its Legend and the Start corner its word chart is read from,
 * all for one Colourway (`colorwayName`, null for the unnamed one). `colorways` names every Colourway of the design, the
 * Current one first, each with its Palette's colours, so the page can offer the choice.
 */
export type DesignLegend = {
  design: PrintDesign;
  rows: LegendRow[];
  corner: Corner;
  /** The Start method the word chart is read as: the saved one, else the stitch's default; null for a stitch with none. */
  method: StartMethod | null;
  colorways: { name: string | null; swatches: string[] }[];
  colorwayName: string | null;
};
/** A Colourway that is not current, with the current data of its beads. */
export type ColorwayView = { name: string | null; palette: PaletteView[] };
/** `palette` and `colorwayName` are the Current colourway's; `colorways` the other ones, null when there are none. */
export type DesignDoc = Omit<Design, "palette" | "colorways" | "preview" | "referenceImage"> & {
  palette: PaletteView[];
  colorways: ColorwayView[] | null;
  referenceImage: ReferenceImageView | null;
};
export type DesignSummary = Pick<
  Design,
  | "id"
  | "name"
  | "stitch"
  | "beadSize"
  | "beadShape"
  | "cols"
  | "rows"
  | "drop"
  | "fringeRows"
  | keyof LoomLook
  | "collection"
  | "updatedAt"
> & {
  preview: Preview;
  /** beadworkLengthMm + (claspMm ?? 0). Computed when the row is read, so a clasp change in settings shows at once. */
  finishedLengthMm: number;
  /** The design has a Deduction: deleting it drops the Undo (ADR 0001), which the delete dialog says. */
  deducted: boolean;
  /** The design has a Reference image: deleting it deletes the image too (ADR 0005), which the delete dialog says. */
  hasReferenceImage: boolean;
};

/**
 * Bead entries get their current hex, code and label from the bead row, with control characters and lone surrogates
 * dropped (ADR 0009): a Bead stored before the Bead schemas dropped them still gives a Palette entry without them.
 */
export function beadEntry(
  entry: { beadId: string; symbol: string },
  b: Pick<BeadWithStock, "colorHex" | "manufacturerCode" | "name">,
): Extract<PaletteEntry, { kind: "bead" }> {
  return {
    kind: "bead",
    beadId: entry.beadId,
    symbol: entry.symbol,
    hex: b.colorHex ?? NO_COLOR_HEX,
    code: b.manufacturerCode === null ? null : stripControls(b.manufacturerCode),
    label: stripControls(b.name),
  };
}

/** The Beads that the bead entries of `entries` name, by id; one that is gone is left out. */
export async function beadMap(getMany: (ids: string[]) => Promise<BeadWithStock[]>, entries: readonly { kind: string; beadId?: string }[]) {
  const ids = entries.flatMap((p) => (p.kind === "bead" && p.beadId ? [p.beadId] : []));
  const rows = ids.length ? await getMany(ids) : [];
  return new Map(rows.map((b) => [b.id, b]));
}

/** The palette as it is stored: a bead entry takes its copies from the Bead row, which `beads` must hold. */
function storedPalette(entries: readonly SavePaletteEntry[], beads: Map<string, BeadWithStock>): PaletteEntry[] {
  return entries.map((p) =>
    p.kind === "bead" ? beadEntry(p, beads.get(p.beadId)!) : { kind: "custom", symbol: p.symbol, hex: p.hex, label: p.label },
  );
}

/** The entries of the Current colourway's Palette and of every other Colourway's, in one list. */
function everyEntry<E>(palette: readonly E[], colorways: readonly { palette: readonly E[] }[] | null | undefined): E[] {
  return [...palette, ...(colorways ?? []).flatMap((c) => c.palette)];
}

const beadNotFound = () => new InventoryError("invalid", "A palette bead was not found", "palette");

/** Stored length of the beadwork, from the same function the stats panel uses. */
function beadworkLength(
  d: { stitch: Stitch; drop: number; cord: Cord | null; cols: number; rows: number; beadSize: string; beadShape: Design["beadShape"] },
  grid: Grid,
  palette: PaletteEntry[],
  beads: Map<string, BeadWithStock>,
): number {
  const geometry = designBeadGeometry({ beadSize: d.beadSize, beadShape: d.beadShape });
  const statsPalette: StatsPaletteEntry[] = palette.map((p) => {
    const g = p.kind === "bead" ? beads.get(p.beadId)?.geometry : undefined;
    return { beadsPerGram: g ? g.beadsPerGram : geometry.beadsPerGram, lengthMm: g?.lengthMm ?? null, stock: null };
  });
  return designStats({
    stitch: toDesignStitch(d.stitch),
    drop: d.drop,
    cord: d.cord,
    cols: d.cols,
    rows: d.rows,
    claspMm: null,
    grid,
    design: geometry,
    palette: statsPalette,
  }).beadworkLengthMm;
}

/** Bead Mode for a stored design: its stitch's reading order over its grid (a grid that does not decode counts as empty). */
type TrackedRow = Pick<Design, "stitch" | "cols" | "rows" | "drop" | "fringeRows" | "grid" | "trackerState"> & {
  palette: readonly unknown[];
};

function beadModeOf(row: TrackedRow): BeadMode {
  const grid = decodeGrid(row.grid, row.cols, row.rows, row.palette.length) ?? createGrid(row.cols, row.rows);
  const rules = stitchRules({
    stitch: toDesignStitch(row.stitch),
    cols: row.cols,
    rows: row.rows,
    drop: row.drop,
    fringeRows: row.fringeRows,
  });
  return beadMode(rules, grid);
}

/**
 * The saved Progress of a design row as the reducer reads it; null when there is none (the Start-corner setup is due)
 * or when what is stored no longer fits the design. Takes a `DesignDoc` too, so the Bead Mode loader needs one read.
 */
export function storedProgress(row: TrackedRow): Progress | null {
  if (row.trackerState == null) return null;
  const result = beadModeOf(row).normalise(row.trackerState);
  return result.ok ? result.progress : null;
}

/** A colour of an imported file that did not match one of the user's Beads: it became a custom colour. */
/** `hex` is the file's colour, the one the new custom colour has, so the list can show what it looks like. */
export type UnmatchedColour = { symbol: string; label: string; hex: string; brand: string | null; code: string | null };

/** The most designs one user can have; `create` and `duplicate` refuse the next one with InventoryError("limit"). */
export const MAX_DESIGNS_PER_USER = 500;

/** The most bytes one Design may hold (ADR 0009): its `designSize`. A write over it is refused with InventoryError("too_large"). */
export const MAX_DESIGN_BYTES = 256 * 1024;

/** The columns of a design row that count toward its Design size. */
export type SizedFields = Pick<Design, "grid" | "mask" | "palette" | "colorways" | "preview" | "trackerState" | "referenceImage">;

const utf8Bytes = (text: string) => new TextEncoder().encode(text).byteLength;

/**
 * The Design size (ADR 0009): the UTF-8 bytes of the grid, mask, Palette, Colourways, preview, Progress and Reference
 * image columns as they are written, the JSON ones as `JSON.stringify` writes them. A null column is nothing. A control
 * character or a lone surrogate takes six bytes there, which is why the text of a Bead is stripped of them.
 */
export function designSize(row: Partial<SizedFields>): number {
  const json = (value: unknown) => (value == null ? 0 : utf8Bytes(JSON.stringify(value)));
  return (
    utf8Bytes(row.grid ?? "") +
    (row.mask == null ? 0 : utf8Bytes(row.mask)) +
    json(row.palette) +
    json(row.colorways) +
    json(row.preview) +
    json(row.trackerState) +
    json(row.referenceImage)
  );
}

/**
 * What designService works through, each defaulting to the user's own. Tests pass a bead lookup to reach the SQL-level
 * ownership check in `save`, an image store to make R2 fail, or a smaller cap where the real one cannot be reached
 * through the schemas (`create` and `importDesign` hold one Palette of at most 62 entries).
 */
export type DesignDeps = {
  getMany: (ids: string[]) => Promise<BeadWithStock[]>;
  images: ImageStore;
  /** The per-user caps; a Deduction and its Undo record Stock movements. */
  caps: Caps;
  /** The cap of one Design's size, in bytes; `MAX_DESIGN_BYTES`. */
  maxDesignBytes: number;
};

/** The stored Reference image as the editor gets it: a URL in place of the key. */
function referenceView(stored: ReferenceImage | null): ReferenceImageView | null {
  if (!stored) return null;
  const { key, ...placed } = stored;
  return { ...placed, url: imageUrl(key)! };
}

export function designService(db: Db, userId: string, given: Partial<DesignDeps> = {}) {
  const deps: DesignDeps = {
    getMany: given.getMany ?? beadService(db, userId).getMany,
    images: given.images ?? images(userId),
    caps: given.caps ?? userCaps(db, userId),
    maxDesignBytes: given.maxDesignBytes ?? MAX_DESIGN_BYTES,
  };
  const own = eq(design.userId, userId);

  /**
   * The one check of the Design size (ADR 0009), run before every write that sets the stored fields: `too_large` when
   * `next` is over the larger of the cap and `stored`'s own size, `stored` being the row it replaces. So a Design that
   * was over the cap before (nothing is backfilled) can be edited and can shrink, never grow. A new row has no `stored`.
   * The size `stored` excuses is that of the columns a save writes (grid, mask, Palette, Colourways, preview) alone:
   * Progress and the Reference image count toward the cap but are never room for more of those. Progress is saved
   * without this check, so counting it would let a resize, which clears it, turn its bytes into Palette, round after
   * round. For `next` they count as they are in the row, whether or not the save writes them.
   */
  function assertFits(next: Partial<SizedFields>, stored?: SizedFields) {
    const others = designSize({ trackerState: next.trackerState, referenceImage: next.referenceImage });
    const allowed = Math.max(
      deps.maxDesignBytes,
      stored ? designSize({ ...stored, trackerState: null, referenceImage: null }) + others : 0,
    );
    if (designSize(next) > allowed) {
      throw new InventoryError(
        "too_large",
        "This design is too large to save. Use fewer colourways or shorter bead names.",
        DESIGN_SIZE_FIELD,
      );
    }
  }

  /** SQL: the Palette entry `p.value` is a bead entry whose Bead is not this user's. */
  const missingEntry = sql`json_extract(p.value, '$.kind') = 'bead'
    and not exists (select 1 from ${bead} b where b.user_id = ${userId} and b.id = json_extract(p.value, '$.beadId'))`;

  /**
   * SQL: true when a bead entry of `palette` or of any Palette in `colorways` names a Bead that is not this user's,
   * whether it never was or was deleted since. Each argument is JSON text or its `design` column; `colorways` may be
   * null. One rule for `save`, `duplicate`, `create` and `importDesign`.
   */
  const namesMissingBead = (palette: unknown, colorways: unknown) => anyPaletteEntry(palette, colorways, missingEntry);

  /**
   * The user's own Beads a palette names, to copy colour, code and name from. `invalid` (field `palette`) when an entry
   * names a Bead that is not this user's.
   */
  async function ownBeads(palette: readonly SavePaletteEntry[]): Promise<Map<string, BeadWithStock>> {
    const map = await beadMap(deps.getMany, palette);
    if (palette.some((p) => p.kind === "bead" && !map.has(p.beadId))) throw beadNotFound();
    return map;
  }

  /**
   * Inserts a new design. A Bead deleted after its palette was read would leave a Design that names it. Once the Design
   * is there a delete is refused (`in_use`), so one check after the insert closes the gap: the row is taken back.
   */
  async function insertDesign(values: typeof design.$inferInsert & { palette: PaletteEntry[] }): Promise<Design> {
    // The one place `create` and `importDesign` write a new row, so the Design size (ADR 0009) is checked here, first.
    assertFits(values);
    const [row] = await db.insert(design).values(values).returning();
    const named = namesMissingBead(JSON.stringify(values.palette), JSON.stringify(values.colorways ?? null));
    const [{ gone }] = await db.all<{ gone: number }>(sql`select ${named} as gone`);
    if (gone) {
      await db.delete(design).where(and(own, eq(design.id, row.id)));
      throw beadNotFound();
    }
    return row;
  }

  async function getRow(id: string) {
    const [row] = await db
      .select()
      .from(design)
      .where(and(own, eq(design.id, id)));
    return row ?? null;
  }

  /** A soft cap: a create running at the same moment can pass the same count (accepted race). */
  async function assertRoom() {
    const [{ n }] = await db.select({ n: count() }).from(design).where(own);
    if (n >= MAX_DESIGNS_PER_USER) {
      throw new InventoryError("limit", `You can have at most ${MAX_DESIGNS_PER_USER} designs`);
    }
  }

  /** Newest first. q matches name and collection (literally: escapeLike). collection: exact (2b filter). */
  async function list(filter: DesignFilter): Promise<{ total: number; designs: DesignSummary[] }> {
    const conds: SQL[] = [own];
    if (filter.q) {
      const q = `%${escapeLike(filter.q)}%`;
      conds.push(or(sql`${design.name} like ${q} escape '\\'`, sql`${design.collection} like ${q} escape '\\'`)!);
    }
    if (filter.collection) conds.push(eq(design.collection, filter.collection));
    const where = and(...conds);
    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: design.id,
          name: design.name,
          stitch: design.stitch,
          beadSize: design.beadSize,
          beadShape: design.beadShape,
          cols: design.cols,
          rows: design.rows,
          drop: design.drop,
          fringeRows: design.fringeRows,
          loomEnding: design.loomEnding,
          warpShown: design.warpShown,
          warpHex: design.warpHex,
          collection: design.collection,
          updatedAt: design.updatedAt,
          preview: design.preview,
          beadworkLengthMm: design.beadworkLengthMm,
          claspMm: design.claspMm,
          // D1 returns a test as 0 or 1; the map below turns it into a boolean.
          hasReferenceImage: sql<number>`${design.referenceImage} is not null`,
          // D1 returns an EXISTS as 0 or 1; the map below turns it into a boolean.
          deducted: sql<number>`${exists(
            db
              .select({ one: sql`1` })
              .from(designDeduction)
              .where(and(eq(designDeduction.designId, design.id), eq(designDeduction.userId, userId))),
          )}`,
        })
        .from(design)
        .where(where)
        .orderBy(desc(design.updatedAt), asc(design.id))
        .limit(filter.limit ?? 24)
        .offset(filter.offset ?? 0),
      db.select({ total: count() }).from(design).where(where),
    ]);
    return {
      total,
      designs: rows.map(({ beadworkLengthMm, claspMm, deducted, hasReferenceImage, ...r }) => ({
        ...r,
        finishedLengthMm: beadworkLengthMm + (claspMm ?? 0),
        deducted: deducted === 1,
        hasReferenceImage: hasReferenceImage === 1,
      })),
    };
  }

  /** Distinct collections, for the 2b filter menu. */
  async function collections(): Promise<string[]> {
    const rows = await db
      .selectDistinct({ v: design.collection })
      .from(design)
      .where(and(own, isNotNull(design.collection)))
      .orderBy(asc(design.collection));
    return rows.map((r) => r.v!);
  }

  /** Bead entries show the bead's current name, colour and code (the stored copies if the bead is missing). */
  function viewPalette(palette: readonly PaletteEntry[], map: Map<string, BeadWithStock>): PaletteView[] {
    return palette.map((entry) => {
      if (entry.kind !== "bead") return { ...entry, bead: null };
      const b = map.get(entry.beadId);
      if (!b) return { ...entry, bead: null };
      return {
        ...beadEntry(entry, b),
        bead: {
          id: b.id,
          name: b.name,
          colorHex: b.colorHex,
          code: b.manufacturerCode,
          sizeLabel: b.sizeLabel,
          archived: b.archivedAt != null,
          geometry: b.geometry,
          stock: b.stock,
          ...beadFacts(b),
        },
      } as PaletteView;
    });
  }

  /** The design as the editor gets it: one read of the row, and one lookup of the Beads of all its Colourways. */
  async function get(id: string): Promise<DesignDoc | null> {
    const row = await getRow(id);
    if (!row) return null;
    const { palette: stored, colorways: others, preview: _preview, referenceImage, ...rest } = row;
    const beads = await beadMap(deps.getMany, everyEntry(stored, others));
    return {
      ...rest,
      palette: viewPalette(stored, beads),
      colorways: others?.map((c) => ({ name: c.name, palette: viewPalette(c.palette, beads) })) ?? null,
      referenceImage: referenceView(referenceImage),
    };
  }

  /**
   * A new design with a new revision, empty unless the input brings a grid and a palette, which are checked like a save
   * (spec #60, ticket #67): one request, so a failure leaves no design behind. Sizes come from the input; the schema
   * checks the limits. Refused with `limit` when the user already has MAX_DESIGNS_PER_USER designs.
   */
  async function create(input: DesignCreateInput): Promise<Design> {
    const v = parseInput(designCreateSchema, input);
    await assertRoom();
    const entries = v.palette ?? [];
    const beads = await ownBeads(entries);
    const palette = storedPalette(entries, beads);
    const gridText = v.grid ?? emptyGridText(v.cols, v.rows);
    const grid = decodeGrid(gridText, v.cols, v.rows, palette.length);
    if (!grid) throw new InventoryError("invalid", "Invalid grid", "grid");
    const { beadSize, beadShape } = DESIGN_BEADS[v.bead];
    const cord = v.stitch === "stringing" ? (v.cord ?? null) : null;
    const defaults = defaultsFor(v.stitch, cord);
    const shape = { stitch: v.stitch, drop: v.drop ?? 1, cord, cols: v.cols, rows: v.rows, beadSize, beadShape };
    return insertDesign({
      id: crypto.randomUUID(),
      userId,
      name: v.name,
      stitch: v.stitch,
      beadSize,
      beadShape,
      cols: v.cols,
      rows: v.rows,
      // The Drop count is set here and nowhere else (ADR 0010); a new design has no Fringe.
      drop: v.drop ?? 1,
      grid: gridText,
      mask: null,
      palette,
      preview: makePreview(grid, palette),
      beadworkLengthMm: beadworkLength(shape, grid, palette, beads),
      revision: crypto.randomUUID(),
      wristCm: v.wristCm ?? null,
      easeCm: v.easeCm ?? defaults.easeCm,
      claspMm: v.claspMm ?? defaults.claspMm,
      cord,
      collection: v.collection ?? null,
    });
  }

  /**
   * Replaces size, grid, mask and palette if `input.revision` is still current. The size may change (a resize in
   * the editor) within the schema's limits; a stringing design keeps one column, peyote and brick keep at least
   * minCols. Stitch, bead size and bead shape never change here.
   */
  async function save(id: string, input: DesignSaveInput): Promise<{ revision: string; updatedAt: Date }> {
    // 1. Shape, alphabet, index range, uniqueness, caps.
    const v = parseInput(designSaveSchema, input);
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Design not found");
    // The stitch and the Drop count come from the stored row, never from input: a save cannot change them.
    const stitch = toDesignStitch(current.stitch);
    const [colsProblem] = colsProblems({ stitch, cols: v.cols, drop: current.drop });
    if (colsProblem) throw new InventoryError("invalid", colsProblem, "cols");
    // The Fringe length is sent beside cols and rows; left out, the stored one stays. The stored stitch decides who may
    // have one, and the new rows decide whether a body row is left (ADR 0010).
    const fringeRows = v.fringeRows ?? current.fringeRows;
    const fringeIssue = fringeProblem(stitch, v.rows, fringeRows);
    if (fringeIssue) throw new InventoryError("invalid", fringeIssue, "fringeRows");
    if (v.revision !== current.revision) throw new InventoryError("conflict", "The design changed elsewhere");
    // A body that says nothing of Colourways (a page loaded before them) may have moved or dropped Palette entries
    // that the other Colourways are tied to by place, so it may not write over a design that has any. `conflict`, so
    // the editor stops and offers a reload. The revision check of the update covers one added meanwhile.
    if (v.colorways === undefined && current.colorways) {
      throw new InventoryError("conflict", "The design has other colourways");
    }

    // The other Colourways take their symbols from the current entry at the same place. `undefined`: the body says
    // nothing of them.
    const others =
      v.colorways === undefined
        ? undefined
        : (v.colorways ?? []).map((c) => ({
            name: c.name,
            palette: c.palette.map((entry, i): SavePaletteEntry => ({ ...entry, symbol: v.palette[i].symbol })),
          }));

    // 2. The friendly bead check: every bead entry of every Colourway must be one of the user's own beads.
    const map = await ownBeads(everyEntry(v.palette, others));

    // 3. Stored palettes (bead copies from the bead rows), preview, beadwork length.
    const palette = storedPalette(v.palette, map);
    // Left out of the update when `undefined`; null, never [], when there are no other Colourways.
    const colorways = others && (others.length ? others.map((c) => ({ name: c.name, palette: storedPalette(c.palette, map) })) : null);
    const grid = decodeGrid(v.grid, v.cols, v.rows, palette.length);
    if (!grid) throw new InventoryError("invalid", "Invalid grid", "grid");
    const preview = makePreview(grid, palette);
    // The new size, not the stored one: after a resize `current` still holds the old cols/rows.
    const beadworkLengthMm = beadworkLength({ ...current, cols: v.cols, rows: v.rows }, grid, palette, map);
    // A mask with nothing locked is stored as null (the schema already checked the format).
    const mask = encodeMask(decodeMask(v.mask, v.cols * v.rows));

    // Progress follows the reading order, which depends on cols, rows and the Fringe length (ADR 0003, ADR 0010): a
    // change of any of them resets it, a grid-only save keeps it. `undefined` leaves the column out of the update. The
    // revision check below covers a resize racing this one, so the comparison against `current` cannot go stale unseen.
    const trackerState = v.cols !== current.cols || v.rows !== current.rows || fringeRows !== current.fringeRows ? null : undefined;

    // The Design size of the row this save leaves (ADR 0009): a column the update leaves out keeps its stored value.
    assertFits(
      {
        ...current,
        grid: v.grid,
        mask,
        palette,
        colorways: colorways === undefined ? current.colorways : colorways,
        preview,
        trackerState: trackerState === undefined ? current.trackerState : trackerState,
      },
      current,
    );

    // 4. One statement: the revision check and the bead ownership check run with the write (probes R1, R2).
    const stays = sql`not ${namesMissingBead(JSON.stringify(palette), colorways ? JSON.stringify(colorways) : null)}`;
    const next = crypto.randomUUID();
    const written = await db
      .update(design)
      .set({
        grid: v.grid,
        mask,
        palette,
        colorwayName: v.colorwayName,
        colorways,
        preview,
        cols: v.cols,
        rows: v.rows,
        fringeRows,
        beadworkLengthMm,
        trackerState,
        revision: next,
        updatedAt: new Date(),
      })
      .where(and(own, eq(design.id, id), eq(design.revision, v.revision), stays))
      .returning({ revision: design.revision, updatedAt: design.updatedAt })
      .get();
    if (written) return written;

    // 5. Nothing written (probe R3: undefined, not an error). Say why.
    const after = await getRow(id);
    if (!after) throw new InventoryError("not_found", "Design not found");
    if (after.revision !== v.revision) throw new InventoryError("conflict", "The design changed elsewhere");
    throw beadNotFound();
  }

  /**
   * The index of each file colour in the palette → the id of the user's Bead it names, matched by brand and code, both
   * ignoring case (the file's text is already trimmed), in one userId-scoped query. This is the case rule of the brand +
   * code lookups of `beads.findByCode` and `items.findByCode`. SQLite's `lower` folds ASCII letters only, so it is applied
   * to both sides: a code written with a Polish capital letter in the file and in the Bead is the same text and matches,
   * while a case-only difference in a non-ASCII letter does not (a JS fold of the file's text against SQL `lower` of
   * the column, as the other lookups do, would miss an uppercase non-ASCII code that is spelled the same). Archived
   * Beads are included. A colour with no brand or no code is not looked up. When more than one Bead fits (the service
   * refuses a second one that differs only in case, but older rows can), the one whose brand is written the same way
   * wins, then the one whose code is, then the lowest id. The entries go in as one JSON parameter: a palette of 62
   * colours would pass D1's limit of 100 bound parameters as separate ones.
   */
  async function matchBeads(palette: DesignFile["palette"]): Promise<Map<number, string>> {
    const keys = JSON.stringify(
      palette.map((entry) => (entry.kind === "bead" && entry.brand && entry.code ? { brand: entry.brand, code: entry.code } : null)),
    );
    // A Bead stored before ADR 0009 may still hold control characters: `sameText` compares it without them, like the file's text.
    const rows = await db.all<{ idx: number; id: string }>(sql`
      select p.key as idx, b.id as id
      from json_each(${keys}) p
      join ${bead} b
        on b.user_id = ${userId}
        and ${sameText(sql`b.brand`, sql`lower(json_extract(p.value, '$.brand'))`)}
        and ${sameText(sql`b.manufacturer_code`, sql`lower(json_extract(p.value, '$.code'))`)}
      order by p.key,
        (b.brand = json_extract(p.value, '$.brand')) desc,
        (b.manufacturer_code = json_extract(p.value, '$.code')) desc,
        b.id`);
    const matches = new Map<number, string>();
    for (const row of rows) if (!matches.has(Number(row.idx))) matches.set(Number(row.idx), row.id);
    return matches;
  }

  /**
   * A new Design from a Design file (ADR 0011, spec #42): never an overwrite. The file is read by `readDesignFile` (a
   * refusal is `invalid` with its message, field `file`); the cap of designs is checked like `create` (`limit`); each
   * bead colour is matched to one of the user's own Beads by brand + code (`matchBeads`), and a colour with no match
   * becomes a custom colour with the file's hex and label, listed in `unmatched`. Two colours may match the same
   * Bead (spec #105). Bead ids are never read from the file. The row is built as `create` and `save` build one: the
   * hex, code and label of a matched colour come from the Bead row, the preview and the length are worked out, and
   * the revision is new. It has no Progress and no Deduction, and it keeps the file's name, taken or not. A loom file
   * brings its Ending, Warps shown and Warp colour; a file of another stitch makes a Design with their defaults.
   */
  async function importDesign(json: unknown): Promise<{ id: string; unmatched: UnmatchedColour[] }> {
    const read = readDesignFile(json);
    if (!read.ok) throw new InventoryError("invalid", read.message, "file");
    const file = read.file;
    await assertRoom();

    const matches = await matchBeads(file.palette);
    const beads = new Map((matches.size ? await deps.getMany([...matches.values()]) : []).map((b) => [b.id, b]));

    const unmatched: UnmatchedColour[] = [];
    const palette: PaletteEntry[] = file.palette.map((entry, index): PaletteEntry => {
      const found = beads.get(matches.get(index) ?? "");
      if (found) return beadEntry({ beadId: found.id, symbol: entry.symbol }, found);
      const label = shortLabel(entry.label);
      if (entry.kind === "bead")
        unmatched.push({ symbol: entry.symbol, label, hex: entry.hex, brand: entry.brand ?? null, code: entry.code ?? null });
      return { kind: "custom", symbol: entry.symbol, hex: entry.hex, label };
    });

    const grid = decodeGrid(file.grid, file.cols, file.rows, palette.length);
    if (!grid) throw new InventoryError("invalid", "Invalid grid", "grid");
    const { beadSize, beadShape } = DESIGN_BEADS[file.bead];
    const cord = file.stitch === "stringing" ? file.cord : null;
    const shape = { stitch: file.stitch, drop: file.drop, cord, cols: file.cols, rows: file.rows, beadSize, beadShape };
    const { id } = await insertDesign({
      id: crypto.randomUUID(),
      userId,
      name: file.name,
      stitch: file.stitch,
      beadSize,
      beadShape,
      cols: file.cols,
      rows: file.rows,
      // The file's Drop count and Fringe (ADR 0010); a version 1 file was read as 1 and 0 before it got here.
      drop: file.drop,
      fringeRows: file.fringeRows,
      grid: file.grid,
      mask: encodeMask(decodeMask(file.mask, file.cols * file.rows)),
      palette,
      preview: makePreview(grid, palette),
      beadworkLengthMm: beadworkLength(shape, grid, palette, beads),
      revision: crypto.randomUUID(),
      wristCm: file.wrist,
      easeCm: file.ease,
      claspMm: file.clasp,
      cord,
      // The loom look (ADR 0012) is a loom's, like `cord` is stringing's: a file of another stitch gets the defaults.
      ...loomLookFor(file.stitch, { loomEnding: file.ending, warpShown: file.warpShown, warpHex: file.warpHex }),
      collection: file.collection,
    });
    return { id, unmatched };
  }

  /** The current revision only, for "Keep mine". */
  async function revision(id: string): Promise<string | null> {
    const [row] = await db
      .select({ revision: design.revision })
      .from(design)
      .where(and(own, eq(design.id, id)));
    return row?.revision ?? null;
  }

  /**
   * name, collection, wristCm, easeCm, claspMm, cord, and a loom's loomEnding, warpShown and warpHex (dropped on another
   * stitch, like `cord` off stringing). Does not change `revision` or the grid.
   */
  async function updateSettings(id: string, input: DesignSettingsInput): Promise<Design> {
    const v = parseInput(designSettingsSchema, input);
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Design not found");
    const values: Partial<Pick<Design, "name" | "collection" | "wristCm" | "easeCm" | "claspMm" | "cord" | keyof LoomLook>> = {};
    if (v.name !== undefined) values.name = v.name;
    if (v.collection !== undefined) values.collection = v.collection;
    if (v.wristCm !== undefined) values.wristCm = v.wristCm;
    if (v.easeCm !== undefined) values.easeCm = v.easeCm;
    if (v.claspMm !== undefined) values.claspMm = v.claspMm;
    if (v.cord !== undefined) values.cord = toDesignStitch(current.stitch) === "stringing" ? v.cord : null;
    Object.assign(values, loomLookFor(current.stitch, { loomEnding: v.loomEnding, warpShown: v.warpShown, warpHex: v.warpHex }));
    if (Object.keys(values).length === 0) return current;
    const [row] = await db
      .update(design)
      .set({ ...values, updatedAt: new Date() })
      .where(and(own, eq(design.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Design not found");
    return row;
  }

  /** The Reference image for a copy: the same placement over its own copy of the object. None if the object is gone. */
  async function copyReference(stored: ReferenceImage | null): Promise<ReferenceImage | null> {
    if (!stored) return null;
    try {
      return { ...stored, key: await deps.images.copy(stored.key) };
    } catch (e) {
      if (e instanceof ImageError) return null;
      throw e;
    }
  }

  /**
   * A copy with the given name, a new id, a new revision and no Progress. One statement reads the source and writes the copy,
   * with the bead ownership check inside (plan §3.15.4, F4): a save that drops bead X and a delete of X running
   * at the same time cannot leave a copy that names a deleted bead. Refused with `limit` like `create`
   * (a soft cap). No row back: `not_found` when the source is gone, else `invalid` (field `palette`).
   */
  async function duplicate(id: string, name: string): Promise<Design> {
    const { name: newName } = parseInput(designSettingsSchema.required({ name: true }).pick({ name: true }), { name });
    const source = await getRow(id);
    if (!source) throw new InventoryError("not_found", "Design not found");
    await assertRoom();
    // The copy is a new row, so it is held to the cap even when its source is not (ADR 0009). It has no Progress, and
    // its Reference image key is a copy of the same length. Checked before the object is copied, so a refusal leaves none.
    assertFits({ ...source, trackerState: null });
    // Copied before the insert and written by it, so the two designs never share a key, not even for a moment.
    const reference = await copyReference(source.referenceImage);
    // Drizzle 0.45 needs every column, in table order (probe R20): copy them all, then override the new ones.
    const now = sql<Date>`(cast(unixepoch('subsecond') * 1000 as integer))`;
    const fields = {
      ...getTableColumns(design),
      id: sql<string>`${crypto.randomUUID()}`.as("id"),
      name: sql<string>`${newName}`.as("name"),
      revision: sql<string>`${crypto.randomUUID()}`.as("revision"),
      // A copy starts with no Progress (ADR 0003); getTableColumns copies every column, so say it here.
      trackerState: sql<null>`null`.as("tracker_state"),
      referenceImage: sql<string | null>`${reference ? JSON.stringify(reference) : null}`.as("reference_image"),
      createdAt: now.as("created_at"),
      updatedAt: now.as("updated_at"),
    };
    let row: Design | undefined;
    try {
      [row] = await db
        .insert(design)
        .select(
          db
            .select(fields)
            .from(design)
            .where(and(own, eq(design.id, id), sql`not ${namesMissingBead(design.palette, design.colorways)}`)),
        )
        .returning();
    } finally {
      // No copy was written: the object copied for it belongs to nothing.
      if (!row) await discard(reference);
    }
    if (row) return row;
    if (!(await getRow(id))) throw new InventoryError("not_found", "Design not found");
    throw beadNotFound();
  }

  /**
   * The Bead source of the design for Photo to pattern (spec #60, decision 2): the user's candidates of its bead size
   * and shape. `not_found` when the design is not the user's.
   */
  async function candidates(id: string, opts: { inStockOnly?: boolean } = {}): Promise<BeadWithStock[]> {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    return beadService(db, userId).candidates(row, opts);
  }

  /**
   * What the design needs, has and lacks: one row per Bead or custom colour with at least one bead, in palette order.
   * The entries of one Bead are one row (`sumPerBead`). `not_found` when the design is not the user's.
   */
  async function materials(id: string): Promise<DesignMaterials> {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    return materialsOf(row);
  }

  /** Each Palette entry with at least one bead as the need rules see it, with its index, so a caller can reach its symbol. */
  async function materialColors(row: Design, known?: Map<string, BeadWithStock>): Promise<{ index: number; color: MaterialColor }[]> {
    const grid = decodeGrid(row.grid, row.cols, row.rows, row.palette.length);
    const counts = grid ? countColors(grid, row.palette.length) : row.palette.map(() => 0);
    const beads = known ?? (await beadMap(deps.getMany, row.palette));
    // This Palette's Beads only: `known` may hold other Colourways' too, more than D1 binds in one query.
    const itemIds = row.palette.flatMap((p) => (p.kind === "bead" ? (beads.get(p.beadId)?.stock?.itemId ?? []) : []));
    const itemRows = itemIds.length
      ? await db
          .select({ id: item.id, packageSize: item.packageSize, price: item.price, currency: item.currency })
          .from(item)
          .where(and(eq(item.userId, userId), inArray(item.id, itemIds)))
      : [];
    const priced = new Map(itemRows.map((r) => [r.id, r]));
    const designBpg = designBeadGeometry({ beadSize: row.beadSize, beadShape: row.beadShape }).beadsPerGram;

    return row.palette.flatMap((entry, index): { index: number; color: MaterialColor }[] => {
      const count = counts[index];
      if (count <= 0) return [];
      const b = entry.kind === "bead" ? beads.get(entry.beadId) : undefined;
      const stock = b?.stock ?? null;
      const color: MaterialColor = {
        beadId: b?.id ?? null,
        code: b ? b.manufacturerCode : null,
        label: b ? b.name : entry.label,
        colorHex: b ? (b.colorHex ?? NO_COLOR_HEX) : entry.hex,
        count,
        beadsPerGram: b ? b.geometry.beadsPerGram : designBpg,
        bead: b ? { unit: b.unit, packageSize: b.packageSize, price: b.price, currency: b.currency } : null,
        item: stock
          ? {
              id: stock.itemId,
              name: stock.itemName,
              quantity: stock.quantity,
              unit: stock.unit,
              archived: stock.archived,
              packageSize: priced.get(stock.itemId)?.packageSize ?? null,
              price: priced.get(stock.itemId)?.price ?? null,
              currency: priced.get(stock.itemId)?.currency ?? null,
            }
          : null,
      };
      return [{ index, color }];
    });
  }

  async function materialsOf(row: Design): Promise<DesignMaterials> {
    const id = row.id;
    const rows = sumPerBead((await materialColors(row)).map((e) => e.color)).map(materialRow);
    const [saved] = await db
      .select({ createdAt: designDeduction.createdAt, lines: designDeduction.lines })
      .from(designDeduction)
      .where(and(eq(designDeduction.userId, userId), eq(designDeduction.designId, id)));
    const deduction = saved ? { ...saved, differs: deductionDiffers(rows, saved.lines) } : null;
    return { colorwayName: row.colorwayName, rows, subtractableCount: subtractableCount(rows), deduction };
  }

  /**
   * What the Print page reads, in one read (spec #42, ticket #44): the design as it prints, its Legend and the Start
   * corner its word chart is read from. The Legend has one row per Palette entry with at least one bead, in palette
   * order (never summed per Bead, as each entry has its own symbol), cut down to what a printout may show: the chart
   * symbol, code, name, swatch hex, count and ≈ grams.
   * Stock, the linked item, the Shortfall and the need are dropped here, so no caller can print them (Q21). The corner
   * is the saved Progress's, else the stitch's first Start corner (Q9); the Start method likewise (ticket #146). The design and the Legend come from the same
   * row and the same beads, so a delete that lands during the load is `not_found` here, never a half page. Reads only.
   * `not_found` when the design is not the user's.
   */
  async function legend(id: string, colorway?: string): Promise<DesignLegend> {
    const stored = await getRow(id);
    if (!stored) throw new InventoryError("not_found", "Design not found");
    const asked =
      colorway === undefined ? undefined : stored.colorways?.find((c) => colorwayNameKey(c.name ?? "") === colorwayNameKey(colorway));
    // The row as it prints: the Colourway asked for in the Palette's place.
    const row = asked ? { ...stored, palette: asked.palette } : stored;
    // One lookup for the printed Colourway and for the swatches of the others.
    const beads = await beadMap(deps.getMany, everyEntry(stored.palette, stored.colorways));
    const colorways = [{ name: stored.colorwayName, palette: stored.palette }, ...(stored.colorways ?? [])].map((c) => ({
      name: c.name,
      swatches: viewPalette(c.palette, beads).map((p) => p.hex),
    }));
    const rows = (await materialColors(row, beads)).map(({ index, color }): LegendRow => {
      const m = materialRow(color);
      return { symbol: row.palette[index].symbol, code: m.code, label: m.label, colorHex: m.colorHex, count: m.count, grams: m.grams };
    });
    const { startCorners, startMethods } = stitchRules({
      stitch: toDesignStitch(row.stitch),
      cols: row.cols,
      rows: row.rows,
      drop: row.drop,
      fringeRows: row.fringeRows,
    });
    const saved = storedProgress(row);
    const designBpg = designBeadGeometry({ beadSize: row.beadSize, beadShape: row.beadShape }).beadsPerGram;
    const printed: PrintDesign = {
      id: row.id,
      name: row.name,
      stitch: toDesignStitch(row.stitch),
      cols: row.cols,
      rows: row.rows,
      drop: row.drop,
      fringeRows: row.fringeRows,
      grid: row.grid,
      beadSize: row.beadSize,
      beadShape: row.beadShape,
      cord: row.cord,
      ...loomLookOf(row),
      claspMm: row.claspMm,
      palette: viewPalette(row.palette, beads).map((p) => ({
        symbol: p.symbol,
        hex: p.hex,
        label: p.label,
        code: p.kind === "bead" ? p.code : null,
        beadsPerGram: p.bead ? p.bead.geometry.beadsPerGram : designBpg,
        lengthMm: p.bead?.geometry.lengthMm ?? null,
      })),
    };
    return {
      design: printed,
      rows,
      corner: saved?.corner ?? startCorners[0],
      method: saved?.method ?? startMethods[0] ?? null,
      colorways,
      colorwayName: asked ? asked.name : stored.colorwayName,
    };
  }

  /**
   * The Deduction (ADR 0001): subtracts what the design needs from the linked stock items, once, from one read of
   * `materials`. Returns when it was made and the lines it stored. `not_found` when the design is not the user's,
   * `conflict` when it already has a Deduction, `invalid` when nothing would be subtracted. See `deduct`.
   */
  async function deductStock(id: string) {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    return deduct(db, userId, row, await materialsOf(row), deps.caps);
  }

  /** Undo (ADR 0001): adds the Deduction's amounts back and deletes it, so a new Deduction is allowed. `not_found` without one. */
  async function undoDeduction(id: string): Promise<void> {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    await undo(db, userId, row, deps.caps);
  }

  /**
   * The saved Progress of Bead Mode, as the reducer reads it; null when there is none (the Start-corner setup is due)
   * or when what is stored no longer fits the design. `not_found` when the design is not the user's.
   */
  async function tracker(id: string): Promise<Progress | null> {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    return storedProgress(row);
  }

  /**
   * Saves Bead Mode Progress (ADR 0003): normalised through the reducer against the stored stitch, size and grid
   * (the corner, the Start method and the Done lines are checked and refused as `invalid`; the Line and the Bead step are clamped to a
   * bead that exists). Last write wins: no revision check, and the design's revision and `updatedAt` stay as they
   * are, so a Progress write never conflicts with the editor's autosave. Returns what was stored. The write is
   * guarded by the size and the Fringe length it was checked against: `conflict` when the design was resized in between.
   */
  async function saveTracker(id: string, input: DesignTrackerInput): Promise<Progress> {
    const v = parseInput(designTrackerSchema, input);
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    const result = beadModeOf(row).normalise(v);
    if (!result.ok) {
      throw new InventoryError(
        "invalid",
        "Invalid Progress",
        result.reason === "corner" || result.reason === "method" ? result.reason : "done",
      );
    }
    const written = await db
      .update(design)
      .set({ trackerState: result.progress, updatedAt: sql`${design.updatedAt}` })
      .where(
        and(
          own,
          eq(design.id, id),
          eq(design.cols, row.cols),
          eq(design.rows, row.rows),
          // The reading order of a brick design depends on its Fringe, so a Fringe change is a resize for this guard.
          eq(design.fringeRows, row.fringeRows),
        ),
      )
      .returning({ id: design.id })
      .get();
    if (written) return result.progress;
    if (!(await getRow(id))) throw new InventoryError("not_found", "Design not found");
    throw new InventoryError("conflict", "The design was resized elsewhere");
  }

  /**
   * The Design file of the saved design (spec #42, ticket #46, ADR 0011). Reads the user's design and the user's Beads
   * (`beadMap` is scoped by userId): a colour takes brand and code from the current Bead; a colour whose Bead is gone,
   * or is not this user's, is written as a custom colour with its stored hex and label. No Progress, Deduction, id,
   * revision or preview is read into the file. `not_found` for any id that is not the user's. Writes nothing.
   */
  async function exportDesign(id: string): Promise<DesignFile> {
    const row = await getRow(id);
    if (!row) throw new InventoryError("not_found", "Design not found");
    return toDesignFile(row, await beadMap(deps.getMany, row.palette));
  }

  /** Whether the design has a Deduction; false for a design that is not this user's. */
  async function isDeducted(id: string): Promise<boolean> {
    const [row] = await db
      .select({ id: designDeduction.id })
      .from(designDeduction)
      .where(and(eq(designDeduction.userId, userId), eq(designDeduction.designId, id)));
    return row != null;
  }

  /**
   * Deletes a Reference image's object. Best effort, always after the row no longer names it (ADR 0005): a failed delete
   * leaves an object nobody can reach, never a design that points at nothing.
   */
  const discard = (stored: ReferenceImage | null) => deps.images.delete(stored?.key).catch(() => {});

  /**
   * Writes the Reference image column and deletes the object it held. Not a save (spec #60, decision 10): no new
   * revision, no undo, `updatedAt` kept, last write wins. The read and the write are one batch, so two writes at once
   * each see the key they replace.
   */
  async function writeReference(id: string, next: ReferenceImage | null): Promise<void> {
    const mine = and(own, eq(design.id, id));
    const [[before], [after]] = await db.batch([
      db.select({ referenceImage: design.referenceImage }).from(design).where(mine),
      db
        .update(design)
        .set({ referenceImage: next, updatedAt: sql`${design.updatedAt}` })
        .where(mine)
        .returning({ id: design.id }),
    ]);
    if (!after) throw new InventoryError("not_found", "Design not found");
    await discard(before.referenceImage);
  }

  /**
   * Stores `bytes` as the design's Reference image at `placement`, replacing any it has. `not_found` before anything is
   * stored for a design that is not the user's; bytes the store refuses are its ImageError.
   */
  async function setReferenceImage(id: string, bytes: ArrayBuffer | Uint8Array, placement: ReferencePlacement): Promise<void> {
    const first = { ...parseInput(referencePlacementSchema, placement), opacity: DEFAULT_REFERENCE_OPACITY, locked: false };
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Design not found");
    const next = { ...clampReference(first), key: await deps.images.store(bytes, current.referenceImage?.key) };
    try {
      await writeReference(id, next);
    } catch (e) {
      // Not written (the design went while the bytes uploaded): the new object belongs to nothing.
      await discard(next);
      throw e;
    }
  }

  /**
   * Where the Reference image lies, how faded it is and whether it is locked (spec #60, decision 10), each number
   * clamped to its range. Like the rest of the column: no new revision, `updatedAt` kept, last write wins. One statement
   * that changes only these fields, so it never writes back a key that a replace at the same moment has already deleted.
   * `input` is checked here (`referenceSettingsSchema`), which drops every other key.
   */
  async function placeReferenceImage(id: string, input: unknown): Promise<void> {
    const v = clampReference(parseInput(referenceSettingsSchema, input));
    const written = await db
      .update(design)
      .set({
        referenceImage: sql`json_set(${design.referenceImage}, '$.x', ${v.x}, '$.y', ${v.y}, '$.scale', ${v.scale},
          '$.opacity', ${v.opacity}, '$.locked', json(${JSON.stringify(v.locked)}))`,
        updatedAt: sql`${design.updatedAt}`,
      })
      .where(and(own, eq(design.id, id), isNotNull(design.referenceImage)))
      .returning({ id: design.id })
      .get();
    if (!written) throw new InventoryError("not_found", "Reference image not found");
  }

  /** Takes the Reference image off the design and deletes its object; nothing to do when it has none. */
  async function removeReferenceImage(id: string): Promise<void> {
    await writeReference(id, null);
  }

  async function remove(id: string): Promise<void> {
    const [row] = await db
      .delete(design)
      .where(and(own, eq(design.id, id)))
      .returning({ referenceImage: design.referenceImage });
    if (!row) throw new InventoryError("not_found", "Design not found");
    await discard(row.referenceImage);
  }

  return {
    list,
    collections,
    get,
    create,
    save,
    revision,
    updateSettings,
    duplicate,
    importDesign,
    candidates,
    materials,
    legend,
    deductStock,
    undoDeduction,
    isDeducted,
    tracker,
    saveTracker,
    exportDesign,
    setReferenceImage,
    placeReferenceImage,
    removeReferenceImage,
    remove,
  };
}
