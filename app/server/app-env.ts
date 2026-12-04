import { env } from "cloudflare:workers";
import { verifyAccessJwt, type AccessConfig } from "./access-jwt";

/**
 * Which deployment this is (plan docs/plans/studio-staging.md §3.4, D17). The only place staging differs from
 * production at the HTTP level. Set by `APP_ENV` in wrangler.jsonc `vars`; staging also needs the Access vars.
 */
export type AppEnv = { kind: "production" } | { kind: "staging"; access: AccessConfig };

export class AppEnvError extends Error {
  override name = "AppEnvError";
}

const TEAM_DOMAIN = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
/** Local Access stub only (e2e/staging). T1 and the deploy identity check forbid it in wrangler.jsonc. */
const LOOPBACK_STUB = /^127\.0\.0\.1:\d{1,5}$/;

/** Pure. Anything but exactly "production" or a complete "staging" throws, missing included (fail closed). */
export function parseAppEnv(vars: { APP_ENV?: string; ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string }): AppEnv {
  const kind = vars.APP_ENV;
  if (kind === "production") return { kind };
  if (kind !== "staging") throw new AppEnvError(`APP_ENV: must be "production" or "staging" (${JSON.stringify(kind)})`);

  const teamDomain = vars.ACCESS_TEAM_DOMAIN;
  if (teamDomain === undefined || !(TEAM_DOMAIN.test(teamDomain) || LOOPBACK_STUB.test(teamDomain))) {
    throw new AppEnvError(
      `ACCESS_TEAM_DOMAIN: must be <team>.cloudflareaccess.com (${JSON.stringify(teamDomain)})`,
    );
  }
  const aud = vars.ACCESS_AUD;
  if (aud === undefined || !/^\S+$/.test(aud)) {
    throw new AppEnvError(`ACCESS_AUD: must be the Access application's AUD tag (${JSON.stringify(aud)})`);
  }
  return { kind, access: { teamDomain, aud } };
}

let cached: AppEnv | undefined;

/** parseAppEnv(env), cached per isolate like getHostConfig(). A bad config throws on every request. */
export function getAppEnv(): AppEnv {
  cached ??= parseAppEnv(env);
  return cached;
}

/**
 * The paths of the Access Bypass app "Studio staging machine paths" (plan §3.7). MCP clients call them without a
 * browser. A path matches itself and its subpaths. Keep both lists equal (T9); a new entry needs a security review.
 */
export const ACCESS_BYPASS_PATHS: readonly string[] = Object.freeze([
  "/mcp",
  "/.well-known",
  "/api/auth/oauth2/token",
  "/api/auth/oauth2/register",
  "/api/auth/oauth2/revoke",
  "/api/auth/jwks",
  "/robots.txt",
]);

function isBypassPath(pathname: string) {
  return ACCESS_BYPASS_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const NOINDEX = "noindex, nofollow";
const ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

/**
 * Production: returns next()'s Response untouched (the same object); no check, no header.
 * Staging, in order: GET/HEAD /robots.txt → 200 disallow-all; a path outside ACCESS_BYPASS_PATHS without a valid
 * Access JWT → 403 text/plain; otherwise next(). Every staging response carries X-Robots-Tag. Never reads a body.
 *
 * The path is `new URL(request.url).pathname`, the same parse workers/app.ts and the router use, so dot segments
 * and backslashes are resolved before the bypass decision (D17): Access's own path matching does not matter.
 */
export async function withAppEnv(
  request: Request,
  appEnv: AppEnv,
  next: () => Promise<Response>,
  verify: typeof verifyAccessJwt = verifyAccessJwt,
): Promise<Response> {
  if (appEnv.kind === "production") return next();

  const { pathname } = new URL(request.url);
  if (pathname === "/robots.txt" && (request.method === "GET" || request.method === "HEAD")) {
    return new Response(request.method === "HEAD" ? null : ROBOTS_TXT, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": NOINDEX },
    });
  }
  if (!isBypassPath(pathname) && !(await verify(request, appEnv.access))) {
    return new Response("Forbidden: a valid Cloudflare Access token is required.\n", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": NOINDEX },
    });
  }
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set("X-Robots-Tag", NOINDEX);
  return out;
}
