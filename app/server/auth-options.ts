import type { BetterAuthOptions } from "better-auth";
import { jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";

export const MCP_PATH = "/mcp";

/**
 * Sign-in, signup, password change and email change, each: 3 requests per visitor IP, counted until 10 s pass without
 * an allowed one.
 */
const SIGN_IN_LIMIT = { window: 10, max: 3 };

/** OAuth client registration, which needs no session: 5 per visitor IP, counted until a minute passes without an allowed one. */
const REGISTER_LIMIT = { window: 60, max: 5 };

/**
 * Fetches an MCP client's Client ID Metadata Document. Workers' fetch cannot
 * reach private networks, so a plain HTTPS fetch without redirects is enough.
 */
async function fetchClientMetadataResource(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.protocol !== "https:") throw new Error("Client metadata must be served over HTTPS");
  return fetch(url, { ...init, redirect: "manual" });
}

export interface AuthConfig {
  database: BetterAuthOptions["database"];
  baseURL: string;
  /** Origins trusted besides baseURL's own (exact https origins, from app/server/hosts.ts). */
  trustedOrigins?: readonly string[];
  secret?: string;
  databaseHooks?: BetterAuthOptions["databaseHooks"];
  /** Request hooks; the Worker passes `grantHooks` (app/server/oauth-grant-hooks.ts). The schema generator passes none. */
  hooks?: BetterAuthOptions["hooks"];
  /** Whether the email signup endpoint creates accounts. Closed unless the caller opens it (app/server/auth-settings.ts). */
  signupOpen?: boolean;
  /** Whether the rate limits of `rateLimit` below apply. On unless the caller switches it off (test setups only). */
  rateLimit?: boolean;
}

/** Shared Better Auth options, used by the Worker and the schema generator. */
export function buildAuthOptions(config: AuthConfig) {
  const { database, baseURL, trustedOrigins, secret, databaseHooks, hooks, signupOpen = false, rateLimit = true } = config;
  const base = baseURL.replace(/\/$/, "");
  return {
    appName: "Cimelia Studio",
    baseURL: base,
    trustedOrigins: trustedOrigins ? [...trustedOrigins] : undefined,
    secret,
    database,
    // Email signup is the only way a user row is made: no social provider and no plugin that creates users.
    emailAndPassword: { enabled: true, autoSignIn: true, minPasswordLength: 8, disableSignUp: !signupOpen },
    user: {
      additionalFields: {
        locale: { type: "string", required: false, defaultValue: "en", input: true },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    // Counted in D1, so the limit holds across isolates (docs/adr/0015). Only the paths named here are limited: "**"
    // turns the library's other limits off, those on the OAuth token and authorize endpoints MCP clients call included.
    // The first matching key wins, so "**" stays last.
    rateLimit: {
      enabled: rateLimit,
      storage: "database",
      customRules: {
        "/sign-in/email": SIGN_IN_LIMIT,
        "/sign-up/email": SIGN_IN_LIMIT,
        "/change-password": SIGN_IN_LIMIT,
        "/change-email": SIGN_IN_LIMIT,
        "/oauth2/register": REGISTER_LIMIT,
        "**": false,
      },
    },
    advanced: {
      // Cookies stay on the host that set them (host-only, no Domain attribute); never shared with the Shopify apex.
      crossSubDomainCookies: { enabled: false },
      // "CF-Connecting-IP provides the client IP address connecting to Cloudflare to the origin web server"
      // (https://developers.cloudflare.com/fundamentals/reference/http-headers/). Unverified: that Cloudflare replaces a
      // value the client sends; that page does not say so. X-Forwarded-For keeps what the client sent (same page).
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    databaseHooks,
    hooks,
    // The OAuth provider serves its own discovery routes; /mcp is the protected resource.
    // delete-consent deletes only the consent row and leaves the tokens working; Settings ends a grant with
    // connectedApps.revoke instead. update-consent is unused (plan oauth-revoke-tokens §3.9).
    disabledPaths: ["/token", "/oauth2/delete-consent", "/oauth2/update-consent"],
    plugins: [
      jwt(),
      mcp({
        loginPage: "/login",
        consentPage: "/oauth/consent",
        resource: `${base}${MCP_PATH}`,
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        scopes: ["openid", "profile", "email", "offline_access"],
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
  } satisfies BetterAuthOptions;
}
