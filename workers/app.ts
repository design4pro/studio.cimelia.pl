import { createRequestHandler } from "react-router";
import { getAppEnv, withAppEnv } from "~/server/app-env";
import { getAuth } from "~/server/auth";
import { MCP_PATH } from "~/server/auth-options";
import { checkBodySize } from "~/server/body-limit";
import { getHostConfig, hostRedirect } from "~/server/hosts";
import { handleMcp } from "~/server/mcp/handler";
import { refuseCrossOriginWrite } from "~/server/origin-check";
import { Program } from "ogl";
console.log(Program);

const requestHandler = createRequestHandler(() => import("virtual:react-router/server-build"), import.meta.env.MODE);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id, DPoP",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

function withCors(res: Response) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}

async function handle(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  const isMcp = pathname === MCP_PATH;
  const isWellKnown = pathname.startsWith("/.well-known/");

  // Old hosts (REDIRECT_HOSTS) get a 308 to the main origin before anything reads the body or checks auth.
  const moved = hostRedirect(request, getHostConfig());
  if (moved) return isMcp || isWellKnown ? withCors(moved) : moved;

  // A write from another origin (a same-site host still sends Lax cookies) is refused outside /mcp and /api/auth.
  const crossOrigin = refuseCrossOriginWrite(request, pathname);
  if (crossOrigin) return isWellKnown ? withCors(crossOrigin) : crossOrigin;

  // Browser-based MCP clients (e.g. MCP Inspector) call discovery and /mcp cross-origin.
  if ((isMcp || isWellKnown) && request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  // Refuse an oversize or unsized body before any handler can buffer it (formData(), json()).
  const refused = checkBodySize(request, pathname);
  if (refused) return isMcp || isWellKnown ? withCors(refused) : refused;

  if (isMcp) return withCors(await handleMcp(request));
  if (isWellKnown) return withCors(await getAuth().handler(request));
  if (pathname.startsWith("/api/auth/")) return getAuth().handler(request);

  return requestHandler(request);
}

export default {
  // Outermost (plan docs/plans/studio-staging.md §3.4): on staging every answer below, redirects, 403s, CORS and
  // /mcp included, gets X-Robots-Tag, and paths outside the Access bypass list need a valid Access JWT.
  // On production withAppEnv returns handle()'s Response untouched.
  async fetch(request) {
    return withAppEnv(request, getAppEnv(), () => handle(request));
  },
} satisfies ExportedHandler<Env>;
