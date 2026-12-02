import "i18next";
import { createCookie } from "react-router";
import { initReactI18next } from "react-i18next";
import { createI18nextMiddleware } from "remix-i18next";
import { DEFAULT_LOCALE, isLocale, LOCALES } from "~/lib/domain";
import resources from "~/locales";
import { sessionContext } from "~/server/session";

export const localeCookie = createCookie("lng", {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  maxAge: 60 * 60 * 24 * 365,
});

export const [i18nextMiddleware, getLocale, getInstance] = createI18nextMiddleware({
  detection: {
    supportedLanguages: [...LOCALES],
    fallbackLanguage: DEFAULT_LOCALE,
    cookie: localeCookie,
    order: ["custom", "cookie", "header"],
    // A signed-in user's saved preference wins over cookie and browser language.
    async findLocale({ context }) {
      const locale = (context.get(sessionContext)?.user as { locale?: string } | undefined)?.locale;
      return isLocale(locale) ? locale : null;
    },
  },
  i18next: { resources, fallbackLng: DEFAULT_LOCALE, interpolation: { escapeValue: false } },
  plugins: [initReactI18next],
});

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: (typeof resources)["en"];
  }
}
