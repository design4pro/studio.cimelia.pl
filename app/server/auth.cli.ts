// Used only by `pnpm auth:generate` to produce the Drizzle auth schema.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { buildAuthOptions } from "./auth-options";

export const auth = betterAuth(
  buildAuthOptions({
    database: drizzleAdapter({} as never, { provider: "sqlite" }),
    baseURL: "http://localhost:5173",
  }),
);
