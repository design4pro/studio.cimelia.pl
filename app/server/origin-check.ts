import { MCP_PATH } from "./auth-options";

const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Refuses a write (POST, PUT, PATCH, DELETE) whose `Origin` header names another origin, with a 403.
 * SameSite=Lax cookies still go with a form POST from a same-site host (www.cimelia.pl), so resource
 * routes such as /logout and /preferences need this. A request with no Origin header passes (browsers send
 * one on every cross-origin POST). /mcp (bearer tokens, browser MCP clients) and /api/auth (Better Auth
 * checks trusted origins itself) are left alone. Returns null to go on.
 */
export function refuseCrossOriginWrite(request: Request, pathname: string): Response | null {
  if (!WRITES.has(request.method.toUpperCase())) return null;
  if (pathname === MCP_PATH || pathname.startsWith("/api/auth/")) return null;
  const origin = request.headers.get("origin");
  if (origin === null || origin === new URL(request.url).origin) return null;
  return new Response("Forbidden", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
}
