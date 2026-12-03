import { requireMcpAuth } from "@better-auth/mcp";
import { createResourceServerChallenge } from "@better-auth/oauth-provider";
import { APIError } from "better-auth/api";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { MCP_PATH } from "../auth-options";
import { getAuth } from "../auth";
import { getDb } from "../db/client";
import { getHostConfig } from "../hosts";
import { inventory } from "../inventory";
import { buildMcpServer } from "./server";

/** The options `requireMcpAuth` and our 401 share, so both always name the same resource. */
export interface McpAuthOptions {
  resource: string;
}

/** The claims the consent check needs, from a verified access token. Null if any is missing or malformed. */
export function readGrantClaims(claims: Record<string, unknown>): { sub: string; azp: string; iat: number } | null {
  const { sub, azp, iat } = claims;
  if (typeof sub !== "string" || sub === "") return null;
  if (typeof azp !== "string" || azp === "") return null;
  if (typeof iat !== "number" || !Number.isFinite(iat)) return null;
  return { sub, azp, iat };
}

/**
 * A 401 shaped like the library's own (`toChallengeResponse` in @better-auth/mcp, not exported):
 * the RFC 9728 challenge headers, Bearer or DPoP picked from the request, and a JSON-RPC error body.
 * `message` is set so the body carries the description (probe P7).
 */
export function unauthorized(request: Request, mcpAuth: McpAuthOptions, description: string) {
  const error = new APIError("UNAUTHORIZED", { message: description, error: "invalid_token", error_description: description });
  const challenge = createResourceServerChallenge(error, mcpAuth.resource, { request });
  if (!challenge) throw error;
  const headers = new Headers(challenge.headers);
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: challenge.message }, id: null }), {
    status: challenge.statusCode,
    headers,
  });
}

/**
 * What runs after `requireMcpAuth` has verified the token: the consent check, then the MCP server for the
 * token's user. `claims` are the verified claims, never the request body (plan oauth-revoke-tokens §3.5).
 */
export function afterTokenCheck(mcpAuth: McpAuthOptions, base: string) {
  return async (req: Request, claims: Record<string, unknown>) => {
    const grant = readGrantClaims(claims);
    if (!grant) return unauthorized(req, mcpAuth, "token is missing required claims");
    let granted: boolean;
    // Only the consent read is inside this try: an error thrown by a tool must never become a 503.
    try {
      granted = await inventory(getDb(), grant.sub).connectedApps.isGranted(grant.azp, grant.iat);
    } catch (e) {
      console.error(JSON.stringify({ event: "mcp_consent_check_failed", error: e instanceof Error ? e.message : String(e) }));
      return Response.json({ error: "temporarily_unavailable" }, { status: 503 });
    }
    if (!granted) return unauthorized(req, mcpAuth, "access revoked");
    const handler = createMcpHandler(() => buildMcpServer(getDb(), grant.sub, base), { legacy: "stateless" });
    return handler.fetch(req);
  };
}

/**
 * POST /mcp — the bearer token's subject is the user whose inventory the tools act on. A token works only
 * while its user has a consent for its client that is not newer than the token.
 */
export function handleMcp(request: Request) {
  const base = getHostConfig().canonicalOrigin;
  const mcpAuth: McpAuthOptions = { resource: `${base}${MCP_PATH}` };
  return requireMcpAuth(getAuth(), afterTokenCheck(mcpAuth, base), mcpAuth)(request);
}
