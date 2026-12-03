import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { MCP_PATH } from "../auth-options";
import { getAuth } from "../auth";
import { getDb } from "../db/client";
import { getHostConfig } from "../hosts";
import { buildMcpServer } from "./server";

/** POST /mcp — the bearer token's subject is the user whose inventory the tools act on. */
export function handleMcp(request: Request) {
  const base = getHostConfig().canonicalOrigin;
  const protectedHandler = requireMcpAuth(
    getAuth(),
    async (req, claims) => {
      const userId = claims.sub;
      if (!userId) return new Response("Token has no subject", { status: 401 });
      const handler = createMcpHandler(() => buildMcpServer(getDb(), userId, base), { legacy: "stateless" });
      return handler.fetch(req);
    },
    { resource: `${base}${MCP_PATH}` },
  );
  return protectedHandler(request);
}
