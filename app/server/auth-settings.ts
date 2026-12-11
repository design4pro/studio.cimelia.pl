import { env } from "cloudflare:workers";

/**
 * Optional Worker vars. wrangler.jsonc sets neither (docs/adr/0015), so they are not in the generated `Env` type.
 */
export interface AuthVars {
  /** "true" lets a visitor create an account. */
  SIGNUP_OPEN?: string;
  /** "off" stops the auth rate limits (app/server/auth-options.ts). For Vitest and e2e only, which send everything from one IP. */
  AUTH_RATE_LIMIT?: string;
}

export interface AuthSettings {
  signupOpen: boolean;
  rateLimit: boolean;
}

/**
 * Pure. Missing vars give the deployed behaviour: signup is open on exactly "true" only, and the rate limit is off on
 * exactly "off" only.
 */
export function parseAuthSettings(vars: AuthVars): AuthSettings {
  return { signupOpen: vars.SIGNUP_OPEN === "true", rateLimit: vars.AUTH_RATE_LIMIT !== "off" };
}

export function getAuthSettings(): AuthSettings {
  return parseAuthSettings(env as AuthVars);
}
