import { and, asc, eq, sql } from "drizzle-orm";
import { locationInputSchema, type LocationInput } from "~/lib/schemas";
import type { Db } from "../db/client";
import { item, location } from "../db/schema";
import { InventoryError } from "./items";
import { parseInput } from "./parse";

export function locationService(db: Db, userId: string) {
  const own = eq(location.userId, userId);
  return {
    list() {
      return db
        .select({
          id: location.id,
          name: location.name,
          description: location.description,
          itemCount: sql<number>`(select count(*) from ${item} where ${item.locationId} = "location"."id" and ${item.archivedAt} is null)`,
        })
        .from(location)
        .where(own)
        .orderBy(asc(location.name));
    },
    async create(raw: LocationInput) {
      const input = parseInput(locationInputSchema, raw);
      const [row] = await db
        .insert(location)
        .values({ userId, name: input.name, description: input.description ?? null })
        .returning();
      return row;
    },
    async update(id: string, raw: LocationInput) {
      const input = parseInput(locationInputSchema, raw);
      const [row] = await db
        .update(location)
        .set({ name: input.name, description: input.description ?? null })
        .where(and(own, eq(location.id, id)))
        .returning();
      if (!row) throw new InventoryError("not_found", "Location not found");
      return row;
    },
    async remove(id: string) {
      const res = await db
        .delete(location)
        .where(and(own, eq(location.id, id)))
        .returning({ id: location.id });
      return res.length > 0;
    },
  };
}
