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

/** Only allow same-origin relative redirects after login. */
export function safeNext(value: string | null | undefined, fallback = "/") {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}
