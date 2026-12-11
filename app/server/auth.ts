import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { isLocale } from "~/lib/domain";
import { buildAuthOptions } from "./auth-options";
import { getAuthSettings } from "./auth-settings";
import { getDb } from "./db/client";
import { getHostConfig } from "./hosts";
import * as schema from "./db/schema";
import { inventory } from "./inventory";
import { seedDefaultCategories } from "./inventory/categories";
import { grantHooks } from "./oauth-grant-hooks";

function createAuth() {
  const db = getDb();
  const hosts = getHostConfig();
  return betterAuth(
    buildAuthOptions({
      database: drizzleAdapter(db, { provider: "sqlite", schema }),
      baseURL: hosts.canonicalOrigin,
      trustedOrigins: hosts.extraTrustedOrigins,
      secret: env.BETTER_AUTH_SECRET,
      ...getAuthSettings(),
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
      // Token answers and consents are checked against the user's connected apps (plan oauth-revoke-tokens §3.8).
      // These reads go to the D1 primary: never move them to withSession unless it starts with "first-primary".
      hooks: grantHooks((userId) => inventory(db, userId).connectedApps),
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
