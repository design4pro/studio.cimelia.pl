import { and, asc, eq, sql } from "drizzle-orm";
import type { Locale } from "~/lib/domain";
import { categoryInputSchema, type CategoryInput } from "~/lib/schemas";
import type { Db } from "../db/client";
import { category, item } from "../db/schema";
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

  async function assertParent(parentId: string | null | undefined, selfId?: string) {
    if (!parentId) return null;
    if (parentId === selfId) throw new Error("A category cannot be its own parent");
    const [parent] = await db
      .select()
      .from(category)
      .where(and(own, eq(category.id, parentId)));
    if (!parent) throw new Error("Parent category not found");
    return parent.id;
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
      const [row] = await db
        .update(category)
        .set({ name: input.name, parentId, slug: await uniqueSlug(input.name, id) })
        .where(and(own, eq(category.id, id)))
        .returning();
      return row ?? null;
    },
    async remove(id: string) {
      // Children move up to the deleted category's parent; items become uncategorized.
      const [row] = await db
        .select()
        .from(category)
        .where(and(own, eq(category.id, id)));
      if (!row) return false;
      await db.batch([
        db
          .update(category)
          .set({ parentId: row.parentId })
          .where(and(own, eq(category.parentId, id))),
        db.delete(category).where(and(own, eq(category.id, id))),
      ]);
      return true;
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
