import { and, asc, eq, exists, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { normalizeSizeLabel, resolveGeometry, type BeadGeometry } from "~/lib/beading/geometry";
import type { Unit } from "~/lib/domain";
import { beadInputSchema, type BeadFilter, type BeadInput, type BeadUpdate } from "~/lib/schemas";
import type { Db } from "../db/client";
import { bead, design, item, type Bead, type Item } from "../db/schema";
import type { ImportedProduct } from "../import";
import { copyImage, deleteImage, ImageError, ownsImage, storeRemoteImage } from "../images";
import { categoryService } from "./categories";
import { importedToBeadInput, suggestCategoryId } from "./import-item";
import { InventoryError, itemService } from "./items";
import { escapeLike, isUniqueViolation } from "./sql";

/** The stock item linked to a catalog bead. itemName: the stock panel on /catalog/:id shows it. */
export type BeadStock = { itemId: string; itemName: string; quantity: number; unit: Unit; lowStock: boolean; archived: boolean };
/** An item offered in "Link existing item". Same shape as `LinkCandidate` in components/catalog/types.ts. */
export type LinkCandidate = { id: string; name: string; manufacturerCode: string | null; imageKey: string | null };
export type BeadWithStock = Bead & { stock: BeadStock | null; geometry: BeadGeometry };

type Deps = {
  storeRemoteImage: (userId: string, url: string) => Promise<string>;
  copyImage: (userId: string, key: string) => Promise<string>;
};
const defaultDeps: Deps = { storeRemoteImage, copyImage };

/** Bead ids per getMany query: a full palette (62) plus two user-id parameters is 64, under D1's 100 bound parameters. */
const GET_MANY_CHUNK = 62;

/** The columns a caller may write. Anything else in the input (id, userId, archivedAt, ...) is ignored. */
const WRITABLE = Object.keys(beadInputSchema.shape) as (keyof BeadInput)[];

function pickWritable(input: BeadUpdate) {
  const out: Partial<Record<keyof BeadInput, unknown>> = {};
  for (const key of WRITABLE) if (input[key] !== undefined) out[key] = input[key];
  const values = out as BeadUpdate;
  // Same normalisation on every write: "11o" → "11/0" (anything unrecognised is kept as typed), lowercase hex.
  if (typeof values.sizeLabel === "string") values.sizeLabel = normalizeSizeLabel(values.sizeLabel) ?? values.sizeLabel;
  if (typeof values.colorHex === "string") values.colorHex = values.colorHex.toLowerCase();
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

export function beadService(db: Db, userId: string, deps: Deps = defaultDeps) {
  const own = eq(bead.userId, userId);
  const items = itemService(db, userId);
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

  /** A design of this user's whose palette names `beadId` (exact match on $.beadId, never LIKE). */
  const designUses = (beadId: SQL | string) => sql`
    from ${design} d, json_each(d.palette) p
    where d.user_id = ${userId} and json_extract(p.value, '$.beadId') = ${beadId}`;

  /** How many of the user's designs use this bead, and up to 5 of their names, newest first (for the delete dialog). */
  async function usage(id: string): Promise<{ count: number; names: string[] }> {
    const [counted, named] = await Promise.all([
      db.all<{ count: number }>(sql`select count(distinct d.id) as count ${designUses(id)}`),
      db.all<{ name: string }>(sql`select d.name as name ${designUses(id)} group by d.id order by d.updated_at desc, d.id limit 5`),
    ]);
    return { count: Number(counted[0]?.count ?? 0), names: named.map((r) => r.name) };
  }

  async function findByCode(code: string, brand?: string | null) {
    const conds = [own, eq(sql`lower(${bead.manufacturerCode})`, code.toLowerCase())];
    if (brand) conds.push(eq(sql`lower(${bead.brand})`, brand.toLowerCase()));
    const [row] = await db
      .select()
      .from(bead)
      .where(and(...conds))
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
  async function insert(input: BeadInput, imageKey: string | null = null): Promise<{ bead: Bead; linkedItemId: string | null }> {
    const values = pickWritable(input) as BeadInput;
    assertImage(imageKey);
    if (values.manufacturerCode && (await findByCode(values.manufacturerCode, values.brand))) {
      throw new InventoryError("duplicate", `A bead with code ${values.manufacturerCode} already exists`);
    }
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

  async function create(input: BeadInput) {
    return (await insert(input)).bead;
  }

  async function update(id: string, input: BeadUpdate) {
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Bead not found");
    const values = pickWritable(input);
    const code = values.manufacturerCode !== undefined ? values.manufacturerCode : current.manufacturerCode;
    const brand = values.brand !== undefined ? values.brand : current.brand;
    if (code) {
      const clash = await findByCode(code, brand);
      if (clash && clash.id !== id) throw new InventoryError("duplicate", `A bead with code ${code} already exists`);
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
   * Sets or clears the bead's photo: the route's image / removeImage intents, after storing the upload.
   * The key must be under the user's own prefix. Returns the previous key so the caller can delete it.
   */
  async function setImage(id: string, imageKey: string | null) {
    assertImage(imageKey);
    const current = await getRow(id);
    if (!current) throw new InventoryError("not_found", "Bead not found");
    const [row] = await db
      .update(bead)
      .set({ imageKey })
      .where(and(own, eq(bead.id, id)))
      .returning();
    if (!row) throw new InventoryError("not_found", "Bead not found");
    return { bead: row, previousImageKey: current.imageKey };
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
    await deleteImage(userId, deleted.imageKey);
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
    const draft: BeadInput = { ...importedToBeadInput(product), ...pickWritable(edits) };
    const existing = draft.manufacturerCode ? await findByCode(draft.manufacturerCode, draft.brand) : null;
    if (existing) {
      const linked = await get(existing.id);
      return { created: false, bead: existing, linkedItemId: linked?.stock?.itemId ?? null, imageStored: false };
    }
    let imageKey: string | null = null;
    if (product.imageUrl) {
      try {
        imageKey = await deps.storeRemoteImage(userId, product.imageUrl);
      } catch (e) {
        if (!(e instanceof ImageError)) throw e;
      }
    }
    try {
      const { bead: row, linkedItemId } = await insert(draft, imageKey);
      return { created: true, bead: row, linkedItemId, imageStored: imageKey != null };
    } catch (e) {
      if (imageKey) await deleteImage(userId, imageKey);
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
    let imageKey: string | null = null;
    if (current.imageKey) {
      try {
        imageKey = await deps.copyImage(userId, current.imageKey);
      } catch (e) {
        if (!(e instanceof ImageError)) throw e;
      }
    }
    try {
      const categoryId =
        opts.categoryId !== undefined
          ? opts.categoryId
          : await suggestCategoryId(
              { categories: categoryService(db, userId) },
              { brand: current.brand, series: current.series, categoryPath: [] },
            );
      const created = await items.create({
        name: current.name,
        beadId: id,
        categoryId,
        locationId: opts.locationId ?? null,
        brand: current.brand,
        series: current.series,
        manufacturerCode: current.manufacturerCode,
        sizeLabel: current.sizeLabel,
        sizeMm: current.diameterMm,
        holeMm: current.holeMm,
        shape: current.shape,
        finish: current.finish,
        colorName: current.colorName,
        colorFamily: current.colorFamily,
        material: current.material,
        unit: current.unit,
        packageSize: current.packageSize,
        price: current.price,
        currency: current.currency,
        supplier: current.supplier,
        sourceUrl: current.sourceUrl,
        imageKey,
        quantity: opts.quantity ?? current.packageSize ?? 0,
      });
      return { created: true, item: created };
    } catch (e) {
      if (imageKey) await deleteImage(userId, imageKey);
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
    facets,
    get,
    getMany,
    usage,
    findByCode,
    create,
    update,
    setImage,
    setArchived,
    remove,
    saveImported,
    previewImport,
    addToStock,
    linkItem,
    linkCandidates,
  };
}
