import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import type { ConnectedAppService } from "./inventory/connected-apps";

/** The two checks the hooks need, for one user. In the app: `inventory(getDb(), userId).connectedApps`. */
export type GrantChecks = (userId: string) => Pick<ConnectedAppService, "confirmGrant" | "sweep">;

const revoked = () => new APIError("BAD_REQUEST", { error: "invalid_grant", error_description: "access revoked" });
const noResource = () =>
  new APIError("BAD_REQUEST", { error: "invalid_target", error_description: "resource parameter required" });

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/**
 * The payload of a JWT, or null if `token` is not one. The token was issued by the library in this very
 * request, so its signature needs no check here.
 */
function jwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")));
    return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The token endpoint's decision on an answer that carries an access token (plan §3.8 steps 2–5).
 * Resolves when the answer may go out; throws an APIError (400) that replaces it otherwise.
 * - No access token: nothing was issued, left alone.
 * - Not a JWT: the grant has no `resource` (Q7 a) → 400 invalid_target.
 * - client_credentials: `sub` must equal `azp` (no user, no consent).
 * - Every other grant type: `sub` and `azp` must be set, and `confirmGrant` must find a consent.
 * `sub` and `azp` come from the token the library just issued, never from the request.
 */
export async function checkTokenAnswer(grantType: unknown, accessToken: string | undefined, connectedApps: GrantChecks) {
  if (accessToken === undefined) return;
  const claims = jwtPayload(accessToken);
  if (!claims) throw noResource();
  const { sub, azp } = claims;
  if (grantType === "client_credentials") {
    if (!nonEmpty(sub) || sub !== azp) throw revoked();
    return;
  }
  if (!nonEmpty(sub) || !nonEmpty(azp)) throw revoked();
  if (!(await connectedApps(sub).confirmGrant(azp))) throw revoked();
}

/**
 * `hooks.after` for Better Auth (plan §3.8): checks every token answer against the user's consent, and
 * sweeps leftover token rows when the user gives consent. A D1 error is thrown as a plain error, so the
 * client gets a 500 and no tokens or code (fail closed).
 */
export function grantHooks(connectedApps: GrantChecks): BetterAuthOptions["hooks"] {
  return {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/oauth2/token") {
        const returned: unknown = ctx.context.returned;
        // Never seen (P9): an answer the hook cannot read is refused.
        if (returned instanceof Response) throw revoked();
        const accessToken =
          returned && typeof returned === "object" && "access_token" in returned && typeof returned.access_token === "string"
            ? returned.access_token
            : undefined;
        const grantType = (ctx.body as { grant_type?: unknown } | undefined)?.grant_type;
        await checkTokenAnswer(grantType, accessToken, connectedApps);
        return;
      }
      if (ctx.path === "/oauth2/consent") {
        // The user from the server session, never from the request body.
        const session = await getSessionFromCtx(ctx);
        if (session) await connectedApps(session.user.id).sweep();
      }
    }),
  };
}
