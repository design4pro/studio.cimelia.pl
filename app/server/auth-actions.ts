import { data, redirect } from "react-router";
import { getLocale } from "~/middleware/i18next";
import { callAuth, redirectTarget } from "./auth-call";
import { safeNext, sessionContext } from "./session";
import type { RouterContextProvider } from "react-router";

const KNOWN_ERRORS = new Set([
  "INVALID_EMAIL_OR_PASSWORD",
  "USER_ALREADY_EXISTS",
  "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
  "PASSWORD_TOO_SHORT",
  "INVALID_EMAIL",
]);

/** Query string of an OAuth authorization in progress (signed by Better Auth), if any. */
export function oauthQuery(url: URL) {
  return url.searchParams.has("sig") && url.searchParams.has("client_id") ? url.search.slice(1) : null;
}

export function authPageLoader(request: Request, context: Readonly<RouterContextProvider>) {
  const url = new URL(request.url);
  const query = oauthQuery(url);
  if (context.get(sessionContext) && !query) throw redirect(safeNext(url.searchParams.get("next")));
  return { next: url.searchParams.get("next") ?? "", oauthQuery: query ?? "" };
}

export async function authPageAction(request: Request, context: Readonly<RouterContextProvider>, mode: "signin" | "signup") {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const oauth = String(form.get("oauthQuery") ?? "") || undefined;
  const body =
    mode === "signup"
      ? { name: String(form.get("name") ?? "").trim() || email, email, password, locale: getLocale(context), oauth_query: oauth }
      : { email, password, rememberMe: true, oauth_query: oauth };
  const res = await callAuth(request, mode === "signup" ? "/sign-up/email" : "/sign-in/email", { body });
  if (!res.ok) {
    // The rate limiter answers 429 with a message and no code.
    if (res.status === 429) return data({ error: "TOO_MANY_REQUESTS" }, { status: 429 });
    return data({ error: KNOWN_ERRORS.has(res.code) ? res.code : "generic" }, { status: 400 });
  }
  const target = redirectTarget(res.data) ?? safeNext(String(form.get("next") ?? ""));
  return redirect(target, { headers: res.headers });
}
