import { data } from "react-router";
import { isLocale } from "~/lib/domain";
import { isTheme, themeCookie } from "~/lib/theme";
import { localeCookie } from "~/middleware/i18next";
import { callAuth } from "~/server/auth-call";
import { sessionContext } from "~/server/session";
import type { Route } from "./+types/preferences";

/** Saves language/theme: cookies for everyone, plus user.locale when signed in. */
export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const locale = form.get("locale");
  const theme = form.get("theme");
  const headers = new Headers();
  if (isLocale(locale)) {
    headers.append("Set-Cookie", await localeCookie.serialize(locale));
    if (context.get(sessionContext)) {
      const res = await callAuth(request, "/update-user", { body: { locale } });
      if (res.ok) for (const c of res.headers.getSetCookie()) headers.append("Set-Cookie", c);
    }
  }
  if (isTheme(theme)) headers.append("Set-Cookie", await themeCookie.serialize(theme));
  return data({ ok: true }, { headers });
}
