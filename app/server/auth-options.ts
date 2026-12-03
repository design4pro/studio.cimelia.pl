import type { BetterAuthOptions } from "better-auth";
import { jwt } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";

export const MCP_PATH = "/mcp";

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
}

/** Shared Better Auth options, used by the Worker and the schema generator. */
export function buildAuthOptions({ database, baseURL, trustedOrigins, secret, databaseHooks }: AuthConfig) {
  const base = baseURL.replace(/\/$/, "");
  return {
    appName: "Cimelia Studio",
    baseURL: base,
    trustedOrigins: trustedOrigins ? [...trustedOrigins] : undefined,
    secret,
    database,
    emailAndPassword: { enabled: true, autoSignIn: true, minPasswordLength: 8 },
    user: {
      additionalFields: {
        locale: { type: "string", required: false, defaultValue: "en", input: true },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    advanced: {
      // Cookies stay on the app host only (inventory.cimelia.pl, later studio.cimelia.pl); never shared with the Shopify apex.
      crossSubDomainCookies: { enabled: false },
    },
    databaseHooks,
    // The OAuth provider serves its own discovery routes; /mcp is the protected resource.
    disabledPaths: ["/token"],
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
