import { and, asc, eq, sql } from "drizzle-orm";
import type { Locale } from "~/lib/domain";
import { categoryInputSchema, type CategoryInput } from "~/lib/schemas";
import type { Db } from "../db/client";
import { category, item } from "../db/schema";
import { InventoryError } from "./items";
import { parseInput } from "./parse";

export function slugify(value: string) {
  return (
    value
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/ł/g, "l")
      .replace(/Ł/g, "L")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "category"
  );
}

type Seed = { name: string; children?: string[] };
const DEFAULT_CATEGORIES: Record<Locale, Seed[]> = {
  en: [
    { name: "Beads", children: ["Toho Round", "Toho Cube", "Toho Treasure", "Toho Bugle", "Miyuki Delica"] },
    { name: "Threads" },
    { name: "Cords & wires" },
    { name: "Findings" },
    { name: "Tools" },
  ],
  pl: [
    { name: "Koraliki", children: ["Toho Round", "Toho Cube", "Toho Treasure", "Toho Bugle", "Miyuki Delica"] },
    { name: "Nici" },
    { name: "Linki i druty" },
    { name: "Półfabrykaty" },
    { name: "Narzędzia" },
  ],
};

export async function seedDefaultCategories(db: Db, userId: string, locale: Locale) {
  const existing = await db.select({ id: category.id }).from(category).where(eq(category.userId, userId)).limit(1);
  if (existing.length) return;
  const rows: (typeof category.$inferInsert)[] = [];
  DEFAULT_CATEGORIES[locale].forEach((seed, i) => {
    const parentId = crypto.randomUUID();
    rows.push({ id: parentId, userId, name: seed.name, slug: slugify(seed.name), position: i });
    seed.children?.forEach((child, j) => rows.push({ userId, parentId, name: child, slug: slugify(child), position: j }));
  });
  await db.insert(category).values(rows);
}

export function categoryService(db: Db, userId: string) {
  const own = eq(category.userId, userId);

  async function list() {
    const rows = await db
      .select({
        id: category.id,
        name: category.name,
        slug: category.slug,
        parentId: category.parentId,
        position: category.position,
        itemCount: sql<number>`(select count(*) from ${item} where ${item.categoryId} = "category"."id" and ${item.archivedAt} is null)`,
      })
      .from(category)
      .where(own)
      .orderBy(asc(category.position), asc(category.name));
    return rows;
  }

  async function uniqueSlug(name: string, ignoreId?: string) {
    const base = slugify(name);
    const taken = new Set(
      (await db.select({ slug: category.slug, id: category.id }).from(category).where(own))
        .filter((r) => r.id !== ignoreId)
        .map((r) => r.slug),
    );
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    return slug;
  }

  /** The parent must be one of the user's own categories, and not the category itself. */
  async function assertParent(parentId: string | null | undefined, selfId?: string) {
    if (!parentId) return null;
    if (parentId === selfId) throw new InventoryError("invalid", "A category cannot be its own parent", "parentId");
    const [parent] = await db
      .select({ id: category.id })
      .from(category)
      .where(and(own, eq(category.id, parentId)));
    if (!parent) throw new InventoryError("invalid", "Parent category not found", "parentId");
    return parent.id;
  }

  /** Walks the ancestors of the proposed parent; reaching `id` means the move would make a cycle. */
  async function assertNoCycle(id: string, parentId: string | null) {
    if (!parentId) return;
    const parentOf = new Map(
      (await db.select({ id: category.id, parentId: category.parentId }).from(category).where(own)).map((c) => [c.id, c.parentId]),
    );
    // `seen` stops the walk on a cycle that is already stored (it never reaches `id`, so it would loop).
    const seen = new Set<string>();
    for (let cur: string | null | undefined = parentId; cur && !seen.has(cur); cur = parentOf.get(cur)) {
      if (cur === id) throw new InventoryError("invalid", "A category cannot be moved under its own descendant", "parentId");
      seen.add(cur);
    }
  }

  return {
    list,
    async create(raw: CategoryInput) {
      const input = parseInput(categoryInputSchema, raw);
      const parentId = await assertParent(input.parentId);
      const [row] = await db
        .insert(category)
        .values({ userId, name: input.name, parentId, slug: await uniqueSlug(input.name) })
        .returning();
      return row;
    },
    async update(id: string, raw: CategoryInput) {
      const input = parseInput(categoryInputSchema, raw);
      const parentId = await assertParent(input.parentId, id);
      await assertNoCycle(id, parentId);
      const [row] = await db
        .update(category)
        .set({ name: input.name, parentId, slug: await uniqueSlug(input.name, id) })
        .where(and(own, eq(category.id, id)))
        .returning();
      if (!row) throw new InventoryError("not_found", "Category not found");
      return row;
    },
    async remove(id: string) {
      // Children move up to the deleted category's parent; items become uncategorized.
      const [row] = await db
        .select()
        .from(category)
        .where(and(own, eq(category.id, id)));
      if (!row) throw new InventoryError("not_found", "Category not found");
      await db.batch([
        db
          .update(category)
          .set({ parentId: row.parentId })
          .where(and(own, eq(category.parentId, id))),
        db.delete(category).where(and(own, eq(category.id, id))),
      ]);
    },
    /** The category plus all of its descendants, for filtering. */
    async descendantIds(id: string) {
      const all = await db.select({ id: category.id, parentId: category.parentId }).from(category).where(own);
      const ids = new Set([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of all) {
          if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
            ids.add(c.id);
            grew = true;
          }
        }
      }
      return [...ids];
    },
  };
}
