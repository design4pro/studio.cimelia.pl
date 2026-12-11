import { and, asc, eq, exists, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { z } from "zod";
import { stripControls } from "~/lib/beading/palette";
import { normalizeSizeLabel, resolveGeometry, resolveSizeAndShape, type BeadGeometry } from "~/lib/beading/geometry";
import type { BeadShapeForDesign, Unit } from "~/lib/domain";
import { beadCreateSchema, beadUpdateSchema, itemCreateSchema, type BeadFilter, type BeadInput, type BeadUpdate } from "~/lib/schemas";
import type { Db } from "../db/client";
import { bead, design, item, type Bead, type Item } from "../db/schema";
import type { ImportedProduct } from "../import";
import { ImageError, images, ownsImage, type ImageStore } from "../images";
import { userCaps, type Caps } from "./caps";
import { categoryService } from "./categories";
import { beadToItemInput, importedToBeadInput, suggestCategoryId } from "./import-item";
import { InventoryError, itemService } from "./items";
import { parseInput } from "./parse";
import { anyPaletteEntry, brandAndCode, escapeLike, isUniqueViolation } from "./sql";

/** The stock item linked to a catalog bead. itemName: the stock panel on /catalog/:id shows it. */
export type BeadStock = { itemId: string; itemName: string; quantity: number; unit: Unit; lowStock: boolean; archived: boolean };
/** An item offered in "Link existing item". Same shape as `LinkCandidate` in components/catalog/types.ts. */
export type LinkCandidate = { id: string; name: string; manufacturerCode: string | null; imageKey: string | null };
export type BeadWithStock = Bead & { stock: BeadStock | null; geometry: BeadGeometry };

/** Bead ids per getMany query: a full palette (62) plus two user-id parameters is 64, under D1's 100 bound parameters. */
const GET_MANY_CHUNK = 62;

type ParsedBeadCreate = z.output<typeof beadCreateSchema>;
type ParsedBeadUpdate = z.output<typeof beadUpdateSchema>;

/** The columns a caller may write. Anything else in the input (id, userId, archivedAt, ...) is ignored. */
const WRITABLE = Object.keys(beadCreateSchema.shape) as (keyof ParsedBeadCreate)[];

/** The parsed fields that are set, with the size label normalised the same way on every write ("11o" becomes "11/0"). */
function pickWritable<T extends ParsedBeadUpdate>(input: T): T {
  const out: Partial<Record<keyof ParsedBeadCreate, unknown>> = {};
  for (const key of WRITABLE) if (input[key] !== undefined) out[key] = input[key];
  const values = out as T;
  // Anything unrecognised is kept as typed.
  if (typeof values.sizeLabel === "string") values.sizeLabel = normalizeSizeLabel(values.sizeLabel) ?? values.sizeLabel;
  return values;
}

/** Size labels in bead order ("6/0", "8/0", "11/0", "15/0"), then anything else alphabetically. */
function compareSizes(a: string, b: string) {
  const n = (s: string) => /^(\d+)\/0$/.exec(s)?.[1];
  const x = n(a);
  const y = n(b);
  if (x && y) return Number(x) - Number(y);
  if (x) return -1;
  if (y) return 1;
  return a.localeCompare(b);
}

export function beadService(db: Db, userId: string, store: ImageStore = images(userId), caps: Caps = userCaps(db, userId)) {
  const own = eq(bead.userId, userId);
  const items = itemService(db, userId, store, caps);
  // The join also matches the user: a bead only ever shows the caller's own item.
  const linkedItem = and(eq(item.beadId, bead.id), eq(item.userId, userId));
  const inStock = and(isNotNull(item.id), isNull(item.archivedAt), sql`${item.quantity} > 0`)!;

  function selectWithStock() {
    return db
      .select({
        bead,
        itemId: item.id,
        itemName: item.name,
        quantity: item.quantity,
        unit: item.unit,
        minQuantity: item.minQuantity,
        itemArchivedAt: item.archivedAt,
      })
      .from(bead)
      .leftJoin(item, linkedItem);
  }

  type Row = Awaited<ReturnType<ReturnType<typeof selectWithStock>["where"]>>[number];

  function withStock(r: Row): BeadWithStock {
    const stock: BeadStock | null =
      r.itemId != null
        ? {
            itemId: r.itemId,
            itemName: r.itemName ?? "",
            quantity: r.quantity ?? 0,
            unit: r.unit ?? "g",
            lowStock: r.minQuantity != null && (r.quantity ?? 0) <= r.minQuantity,
            archived: r.itemArchivedAt != null,
          }
        : null;
    return { ...r.bead, stock, geometry: resolveGeometry(r.bead) };
  }

  async function getRow(id: string) {
    const [row] = await db
      .select()
      .from(bead)
      .where(and(own, eq(bead.id, id)));
    return row ?? null;
  }

  async function get(id: string): Promise<BeadWithStock | null> {
    const [row] = await selectWithStock().where(and(own, eq(bead.id, id)));
    return row ? withStock(row) : null;
  }

  /**
   * Beads of this user with these ids, with stock and geometry. Missing ids are left out. A palette has at
   * most 62 entries, so a save or an editor load is one query (64 bound parameters, under D1's 100; §7 R4).
   * Longer lists are split into queries of 62 ids.
   */
  async function getMany(ids: string[]): Promise<BeadWithStock[]> {
    const unique = [...new Set(ids)];
    const out: BeadWithStock[] = [];
    for (let i = 0; i < unique.length; i += GET_MANY_CHUNK) {
      const rows = await selectWithStock().where(and(own, inArray(bead.id, unique.slice(i, i + GET_MANY_CHUNK))));
      out.push(...rows.map(withStock));
    }
    return out;
  }

  /** This user's designs that name `beadId` in the Palette of any Colourway (exact match on $.beadId, never LIKE). */
  const designUses = (beadId: SQL | string) => {
    const names = sql`json_extract(p.value, '$.beadId') = ${beadId}`;
    return sql`from ${design} d where d.user_id = ${userId} and ${anyPaletteEntry(sql`d.palette`, sql`d.colorways`, names)}`;
  };

  /** How many of the user's designs use this bead, and up to 5 of their names, newest first (for the delete dialog). */
  async function usage(id: string): Promise<{ count: number; names: string[] }> {
    const [counted, named] = await Promise.all([
      db.all<{ count: number }>(sql`select count(*) as count ${designUses(id)}`),
      db.all<{ name: string }>(sql`select d.name as name ${designUses(id)} order by d.updated_at desc, d.id limit 5`),
    ]);
    return { count: Number(counted[0]?.count ?? 0), names: named.map((r) => r.name) };
  }

  /**
   * The bead with this brand + code, compared without the control characters the Bead schemas drop, on both sides (a row
   * from before still holds them; ADR 0009). `exceptId`: not this bead, which a bead being updated is not a twin of.
   */
  async function findByCode(rawCode: string, rawBrand?: string | null, exceptId?: string) {
    const [row] = await db
      .select()
      .from(bead)
      .where(
        and(
          own,
          ...brandAndCode({ brand: bead.brand, code: bead.manufacturerCode }, rawCode, rawBrand),
          exceptId ? ne(bead.id, exceptId) : undefined,
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** The user's item with the same brand + code that is not linked to any bead yet. */
  async function unlinkedItemFor(code: string | null | undefined, brand: string | null | undefined) {
    if (!code) return null;
    const match = await items.findByCode(code, brand);
    return match && match.beadId == null ? match : null;
  }

  function assertImage(key: string | null) {
    if (key && !ownsImage(userId, key)) throw new InventoryError("invalid", "Image not found", "imageKey");
  }

  /**
   * Insert plus auto-link of an unlinked item with the same brand + code, in one batch. `imageKey` is a
   * photo this service just stored for the bead (saveImported); it never comes from input.
   */
  async function insert(input: ParsedBeadCreate, imageKey: string | null = null): Promise<{ bead: Bead; linkedItemId: string | null }> {
    const values = pickWritable(input);
    assertImage(imageKey);
    if (values.manufacturerCode && (await findByCode(values.manufacturerCode, values.brand))) {
      throw new InventoryError("duplicate", `A bead with code ${values.manufacturerCode} already exists`);
    }
    await caps.assertRoom({ beads: 1 });
    const id = crypto.randomUUID();
    const insertBead = db
      .insert(bead)
      .values({ ...values, unit: values.unit ?? "g", imageKey, id, userId })
      .returning();
    const match = await unlinkedItemFor(values.manufacturerCode, values.brand);
    try {
      if (!match) {
        const [row] = await insertBead;
        return { bead: row, linkedItemId: null };
      }
      const [[row]] = await db.batch([
        insertBead,
        db
          .update(item)
          .set({ beadId: id })
          .where(and(eq(item.userId, userId), eq(item.id, match.id), isNull(item.beadId))),
      ]);
      return { bead: row, linkedItemId: match.id };
    } catch (e) {
      // A concurrent insert of the same brand + code won the race past findByCode.
      if (isUniqueViolation(e, "bead.")) {
        throw new InventoryError("duplicate", `A bead with code ${values.manufacturerCode} already exists`);
      }
      throw e;
    }
  }

  async function search(filter: BeadFilter): Promise<{ total: number; beads: BeadWithStock[] }> {
    const conds: SQL[] = [own];
    if (!filter.showArchived) conds.push(isNull(bead.archivedAt));
    if (filter.q) {
      const q = `%${escapeLike(filter.q)}%`;
      conds.push(
        or(
          sql`${bead.name} like ${q} escape '\\'`,
          sql`${bead.manufacturerCode} like ${q} escape '\\'`,
          sql`${bead.brand} like ${q} escape '\\'`,
          sql`${bead.series} like ${q} escape '\\'`,
          sql`${bead.colorName} like ${q} escape '\\'`,
        )!,
      );
    }
    if (filter.brand) conds.push(eq(sql`lower(${bead.brand})`, filter.brand.toLowerCase()));
    if (filter.sizeLabel) conds.push(eq(bead.sizeLabel, normalizeSizeLabel(filter.sizeLabel) ?? filter.sizeLabel));
    if (filter.finish) conds.push(eq(bead.finish, filter.finish));
    if (filter.colorFamily) conds.push(eq(bead.colorFamily, filter.colorFamily));
    if (filter.shape) conds.push(eq(bead.shape, filter.shape));
    if (filter.inStock) conds.push(inStock);
    if (filter.swatchMade) conds.push(filter.swatchMade === "yes" ? isNotNull(bead.swatchMadeAt) : isNull(bead.swatchMadeAt));

    const where = and(...conds);
    const [rows, [{ total }]] = await Promise.all([
      selectWithStock()
        .where(where)
        .orderBy(asc(bead.name), asc(bead.id))
        .limit(filter.limit ?? 60)
        .offset(filter.offset ?? 0),
      db.select({ total: sql<number>`count(*)` }).from(bead).leftJoin(item, linkedItem).where(where),
    ]);
    return { total, beads: rows.map(withStock) };
  }

  /**
   * The Bead source of a Design with this bead size and shape: every non-archived Bead with a colour whose resolved size
   * and shape equal them, by name, with no page cap. `inStockOnly`: only Beads In stock. Size and shape are matched
   * here and not in SQL, because a Delica code can name them while the columns are empty.
   */
  async function candidates(
    entry: { beadSize: string; beadShape: BeadShapeForDesign },
    opts: { inStockOnly?: boolean } = {},
  ): Promise<BeadWithStock[]> {
    const rows = await selectWithStock()
      .where(and(own, isNull(bead.archivedAt), isNotNull(bead.colorHex), opts.inStockOnly ? inStock : undefined))
      .orderBy(asc(bead.name), asc(bead.id));
    return rows.map(withStock).filter((b) => {
      const { sizeLabel, shape } = resolveSizeAndShape(b);
      return sizeLabel === entry.beadSize && shape === entry.beadShape;
    });
  }

  /** Brands and sizes of all the user's beads (archived included, for "Show archived"), and the archived count. */
  async function facets() {
    const [brands, sizes, [{ archivedCount }]] = await Promise.all([
      db
        .selectDistinct({ v: bead.brand })
        .from(bead)
        .where(and(own, isNotNull(bead.brand)))
        .orderBy(asc(bead.brand)),
      db
        .selectDistinct({ v: bead.sizeLabel })
        .from(bead)
        .where(and(own, isNotNull(bead.sizeLabel))),
      db
        .select({ archivedCount: sql<number>`count(*)` })
        .from(bead)
        .where(and(own, isNotNull(bead.archivedAt))),
    ]);
    return {
      brands: brands.map((r) => r.v!),
      sizes: sizes.map((r) => r.v!).sort(compareSizes),
      archivedCount,
    };
  }

  async function create(raw: BeadInput) {
    return (await insert(parseInput(beadCreateSchema, raw))).bead;
  }

  async function update(id: string, raw: BeadUpdate) {
    const input = parseInput(beadUpdateSchema, raw);
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Bead not found");
    const values = pickWritable(input);
    // Brand and code as they are stay what they are: the edit form posts both every time, already stripped, so a Bead
    // stored with control characters gets them back equal once stripped. That is no move: the column is left out of the
    // write (no backfill) and the Bead is not a duplicate of a stripped twin made since.
    const unchanged = (posted: string | null | undefined, stored: string | null) =>
      posted !== undefined && (posted === null ? stored === null : stored !== null && stripControls(stored) === posted);
    if (unchanged(values.manufacturerCode, current.manufacturerCode)) delete values.manufacturerCode;
    if (unchanged(values.brand, current.brand)) delete values.brand;
    const code = values.manufacturerCode !== undefined ? values.manufacturerCode : current.manufacturerCode;
    const brand = values.brand !== undefined ? values.brand : current.brand;
    const moves = values.manufacturerCode !== undefined || values.brand !== undefined;
    if (code && moves) {
      const clash = await findByCode(code, brand, id);
      if (clash) throw new InventoryError("duplicate", `A bead with code ${code} already exists`);
    }
    if (Object.keys(values).length === 0) return current;
    const [row] = await db
      .update(bead)
      .set(values)
      .where(and(own, eq(bead.id, id)))
      .returning();
    return row;
  }

  /**
   * Replaces the bead's photo with an upload: stores the new one, points the row at it, then deletes the old one.
   * An unknown bead is refused before anything is stored; if the write fails the new photo is deleted again.
   * An image that is too large or not a supported type is an ImageError.
   */
  async function replaceImage(id: string, body: ArrayBuffer | Uint8Array) {
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Bead not found");
    const key = await store.store(body, current.imageKey);
    let replaced: string | null = null;
    let row: Bead | undefined;
    try {
      // The old key is read with the write, so of two replacements at once each deletes the photo it replaced.
      const [[before], [after]] = await db.batch([
        db
          .select({ imageKey: bead.imageKey })
          .from(bead)
          .where(and(own, eq(bead.id, id))),
        db
          .update(bead)
          .set({ imageKey: key })
          .where(and(own, eq(bead.id, id)))
          .returning(),
      ]);
      replaced = before?.imageKey ?? null;
      row = after;
    } catch (e) {
      await store.delete(key).catch(() => {}); // best effort: the original error is the one to report
      throw e;
    }
    if (!row) {
      await store.delete(key).catch(() => {}); // best effort: the original error is the one to report
      throw new InventoryError("not_found", "Bead not found");
    }
    await store.delete(replaced);
    return row;
  }

  /** Clears the bead's photo and deletes it from R2. */
  async function removeImage(id: string) {
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Bead not found");
    const [row] = await db
      .update(bead)
      .set({ imageKey: null })
      .where(and(own, eq(bead.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Bead not found");
    await store.delete(current.imageKey);
    return row;
  }

  async function setArchived(id: string, archived: boolean) {
    const [row] = await db
      .update(bead)
      .set({ archivedAt: archived ? new Date() : null })
      .where(and(own, eq(bead.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Bead not found");
    return row;
  }

  /** Swatch made: ticking dates the mark now, unticking clears it. The date is never the caller's. */
  async function setSwatchMade(id: string, made: boolean) {
    const [row] = await db
      .update(bead)
      .set({ swatchMadeAt: made ? new Date() : null })
      .where(and(own, eq(bead.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Bead not found");
    return row;
  }

  /**
   * Deletes the bead and its own R2 image. A linked item stays; the foreign key sets its beadId to null.
   * Refuses with `in_use` while one of the user's designs uses the bead. The design check is in the same
   * statement as the delete, so a save that adds the bead at the same moment cannot slip past it (§3.10).
   */
  async function remove(id: string) {
    const [deleted] = await db
      .delete(bead)
      .where(and(own, eq(bead.id, id), sql`not exists (select 1 ${designUses(sql`"bead"."id"`)})`))
      .returning({ imageKey: bead.imageKey });
    if (!deleted) {
      if (!(await getRow(id))) throw new InventoryError("not_found", "Bead not found");
      const { count } = await usage(id);
      throw new InventoryError("in_use", `This bead is used in ${count} design${count === 1 ? "" : "s"}. Archive it instead.`);
    }
    await store.delete(deleted.imageKey);
  }

  async function previewImport(product: ImportedProduct) {
    const draft = importedToBeadInput(product);
    const existingBead = draft.manufacturerCode ? await findByCode(draft.manufacturerCode, draft.brand) : null;
    const matchingItem: Item | null = await unlinkedItemFor(draft.manufacturerCode, draft.brand);
    return { draft, existingBead, matchingItem };
  }

  /**
   * Saves a parsed shop product. `edits` are the user's changes from the import form, applied over the
   * parsed fields (the image always comes from the product, never from the form). An existing bead with
   * the same brand + code is returned unchanged.
   */
  async function saveImported(product: ImportedProduct, edits: BeadUpdate = {}) {
    const parsedEdits = pickWritable(parseInput(beadUpdateSchema, edits));
    const rawDraft = { ...importedToBeadInput(product), ...parsedEdits };
    const existing = rawDraft.manufacturerCode ? await findByCode(rawDraft.manufacturerCode, rawDraft.brand) : null;
    if (existing) {
      const linked = await get(existing.id);
      return { created: false, bead: existing, linkedItemId: linked?.stock?.itemId ?? null, imageStored: false };
    }
    // Before the photo is fetched: a product the rules refuse (no name, a value out of range) stores nothing.
    const draft = parseInput(beadCreateSchema, rawDraft);
    await caps.assertRoom({ beads: 1 });
    let imageKey: string | null = null;
    if (product.imageUrl) {
      try {
        imageKey = await store.storeRemote(product.imageUrl);
      } catch (e) {
        if (!(e instanceof ImageError)) throw e;
      }
    }
    try {
      const { bead: row, linkedItemId } = await insert(draft, imageKey);
      return { created: true, bead: row, linkedItemId, imageStored: imageKey != null };
    } catch (e) {
      if (imageKey) await store.delete(imageKey);
      throw e;
    }
  }

  async function addToStock(
    id: string,
    opts: { quantity?: number; locationId?: string | null; categoryId?: string | null } = {},
  ): Promise<{ created: boolean; item: Item }> {
    const current = await get(id);
    if (!current) throw new InventoryError("not_found", "Bead not found");
    // 1. Already linked: nothing changes.
    if (current.stock) {
      const linked = await items.get(current.stock.itemId);
      if (linked) return { created: false, item: linked };
    }
    // 2. An unlinked item with the same brand + code: link it.
    const match = await unlinkedItemFor(current.manufacturerCode, current.brand);
    if (match) {
      const [linked] = await db
        .update(item)
        .set({ beadId: id })
        .where(and(eq(item.userId, userId), eq(item.id, match.id), isNull(item.beadId)))
        .returning();
      if (linked) return { created: false, item: linked };
    }
    // 3. A new item with the bead's fields and its own copy of the photo.
    const categoryId =
      opts.categoryId !== undefined
        ? opts.categoryId
        : await suggestCategoryId(
            { categories: categoryService(db, userId) },
            { brand: current.brand, series: current.series, categoryPath: [] },
          );
    const itemInput = beadToItemInput(current, {
      categoryId,
      locationId: opts.locationId ?? null,
      quantity: opts.quantity ?? current.packageSize ?? 0,
    });
    // Refuse a bead the item rules refuse before its photo is copied (items.create parses again).
    parseInput(itemCreateSchema, itemInput);
    let imageKey: string | null = null;
    if (current.imageKey) {
      try {
        imageKey = await store.copy(current.imageKey);
      } catch (e) {
        if (!(e instanceof ImageError)) throw e;
      }
    }
    try {
      const created = await items.create({ ...itemInput, imageKey });
      return { created: true, item: created };
    } catch (e) {
      if (imageKey) await store.delete(imageKey);
      // A second "Add to stock" for the same bead lost the race (item_user_bead_uq): return the winner's item.
      if (e instanceof InventoryError && e.code === "already_linked") {
        const winner = (await get(id))?.stock;
        const linked = winner ? await items.get(winner.itemId) : null;
        if (linked) return { created: false, item: linked };
      }
      throw e;
    }
  }

  /** Links an existing item of the user's to this bead (unlinking the bead's previous item), or unlinks with null. */
  async function linkItem(id: string, itemId: string | null): Promise<BeadWithStock> {
    if (!(await getRow(id))) throw new InventoryError("not_found", "Bead not found");
    const alreadyLinked = () => new InventoryError("already_linked", "This item is linked to another bead", "itemId");
    if (itemId === null) {
      await db
        .update(item)
        .set({ beadId: null })
        .where(and(eq(item.userId, userId), eq(item.beadId, id)));
      return (await get(id))!;
    }
    const target = await items.get(itemId);
    if (!target) throw new InventoryError("not_found", "Item not found");
    if (target.beadId === id) return (await get(id))!;
    if (target.beadId) throw alreadyLinked();

    // Both statements re-check that the target is still free when the batch runs, so a concurrent link of
    // the same item to another bead leaves this bead's current item linked and nothing changes.
    const t = alias(item, "target");
    const targetStillFree = exists(
      db
        .select({ one: sql`1` })
        .from(t)
        .where(and(eq(t.userId, userId), eq(t.id, itemId), isNull(t.beadId))),
    );
    let linked: { id: string }[];
    try {
      [, linked] = await db.batch([
        db
          .update(item)
          .set({ beadId: null })
          .where(and(eq(item.userId, userId), eq(item.beadId, id), targetStillFree)),
        db
          .update(item)
          .set({ beadId: id })
          .where(and(eq(item.userId, userId), eq(item.id, itemId), or(isNull(item.beadId), eq(item.beadId, id))))
          .returning({ id: item.id }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw alreadyLinked();
      throw e;
    }
    if (linked.length === 0) throw alreadyLinked();
    return (await get(id))!;
  }

  /** The user's active items with no bead, matching `q` on name or code. Sorted by name, at most 20. */
  async function linkCandidates(q?: string): Promise<LinkCandidate[]> {
    const conds: SQL[] = [eq(item.userId, userId), isNull(item.beadId), isNull(item.archivedAt)];
    const text = q?.trim();
    if (text) {
      const pattern = `%${escapeLike(text)}%`;
      conds.push(or(sql`${item.name} like ${pattern} escape '\\'`, sql`${item.manufacturerCode} like ${pattern} escape '\\'`)!);
    }
    return db
      .select({ id: item.id, name: item.name, manufacturerCode: item.manufacturerCode, imageKey: item.imageKey })
      .from(item)
      .where(and(...conds))
      .orderBy(asc(item.name), asc(item.id))
      .limit(20);
  }

  return {
    search,
    candidates,
    facets,
    get,
    getMany,
    usage,
    findByCode,
    create,
    update,
    replaceImage,
    removeImage,
    setArchived,
    setSwatchMade,
    remove,
    saveImported,
    previewImport,
    addToStock,
    linkItem,
    linkCandidates,
  };
}
