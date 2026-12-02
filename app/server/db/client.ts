import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function createDb(d1: D1Database) {
  return drizzle(d1, { schema });
}
export type Db = ReturnType<typeof createDb>;

let cached: Db | undefined;
export function getDb(): Db {
  cached ??= createDb(env.DB);
  return cached;
}
