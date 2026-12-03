import {
  createContext,
  redirect,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";
import { getAuth, type AuthSession } from "./auth";

/** Session resolved once per request by the root middleware (null when signed out). */
export const sessionContext = createContext<AuthSession | null>(null);

export const sessionMiddleware: MiddlewareFunction<Response> = async ({ request, context }) => {
  const session = await getAuth().api.getSession({ headers: request.headers });
  context.set(sessionContext, session);
};

/** Guards the signed-in part of the app. */
export const requireUserMiddleware: MiddlewareFunction<Response> = async ({ request, context }) => {
  if (context.get(sessionContext)) return;
  const url = new URL(request.url);
  const next = url.pathname + url.search;
  throw redirect(next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`);
};

export function requireUser(context: Readonly<RouterContextProvider>) {
  const session = context.get(sessionContext);
  if (!session) throw redirect("/login");
  return session.user;
}

/** A base no request ever has: only used to see where a browser would take `next`. */
const NEXT_BASE = "https://app.invalid";

/**
 * Only allow same-origin relative redirects after login. `next` is resolved the way a browser resolves a
 * Location header (`\` reads as `/`, tabs and newlines are dropped), so `/\evil.example` and
 * `/<tab>/evil.example` land on another host and are refused. A path that still starts with `//` after
 * resolving (`/..//evil.example`) is refused too.
 */
export function safeNext(value: string | null | undefined, fallback = "/") {
  if (!value || !value.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(value, NEXT_BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== NEXT_BASE || url.pathname.startsWith("//")) return fallback;
  return url.pathname + url.search + url.hash;
}
