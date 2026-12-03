// Browser tab titles for route `meta` exports. `meta` runs outside React, so it cannot use the i18next
// hook: it reads the locale the root loader returned (`matches`, id "root") and looks the title up in the
// bundled resources. Falls back to the default locale when the root data is missing (e.g. an error page).
import { DEFAULT_LOCALE, isLocale, type Locale } from "~/lib/domain";
import resources from "~/locales";

export type PageTitleKey = keyof (typeof resources)["en"]["translation"]["pageTitles"];

type MetaMatch = { id: string; loaderData?: unknown } | undefined;

export function metaLocale(matches: readonly MetaMatch[]): Locale {
  const root = matches.find((m) => m?.id === "root")?.loaderData as { locale?: unknown } | undefined;
  const locale = root?.locale;
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
}

export function pageTitle(matches: readonly MetaMatch[], key: PageTitleKey): string {
  return resources[metaLocale(matches)].translation.pageTitles[key];
}
