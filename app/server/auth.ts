import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { isLocale } from "~/lib/domain";
import { buildAuthOptions } from "./auth-options";
import { getDb } from "./db/client";
import * as schema from "./db/schema";
import { seedDefaultCategories } from "./inventory/categories";

function createAuth() {
  const db = getDb();
  return betterAuth(
    buildAuthOptions({
      database: drizzleAdapter(db, { provider: "sqlite", schema }),
      baseURL: env.BETTER_AUTH_URL,
      secret: env.BETTER_AUTH_SECRET,
      databaseHooks: {
        user: {
          create: {
            after: async (user) => {
              const locale = (user as { locale?: unknown }).locale;
              await seedDefaultCategories(db, user.id, isLocale(locale) ? locale : "en");
            },
          },
        },
      },
    }),
  );
}

export type Auth = ReturnType<typeof createAuth>;
let cached: Auth | undefined;

export function getAuth(): Auth {
  cached ??= createAuth();
  return cached;
}

export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
export type SessionUser = AuthSession["user"];
