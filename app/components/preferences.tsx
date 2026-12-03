import { CheckIcon, LanguagesIcon, MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFetcher, useRouteLoaderData } from "react-router";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { LOCALES } from "~/lib/domain";
import { THEMES, type Theme } from "~/lib/theme";

const LANGUAGE_NAMES: Record<string, string> = { en: "English", pl: "Polski" };
const THEME_ICONS = { light: SunIcon, dark: MoonIcon, system: MonitorIcon } as const;

function usePreference() {
  const fetcher = useFetcher();
  return (values: Record<string, string>) =>
    fetcher.submit(values, { method: "post", action: "/preferences" });
}

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation();
  const setPreference = usePreference();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="tap-target" aria-label={t("nav.language")}>
          <LanguagesIcon data-icon="inline-start" />
          {LANGUAGE_NAMES[i18n.language] ?? i18n.language}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LOCALES.map((locale) => (
          <DropdownMenuItem
            key={locale}
            onSelect={() => {
              i18n.changeLanguage(locale);
              document.documentElement.lang = locale;
              setPreference({ locale });
            }}
          >
            {LANGUAGE_NAMES[locale]}
            {i18n.language === locale && <CheckIcon className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
}

export function ThemeSwitcher() {
  const { t } = useTranslation();
  const rootData = useRouteLoaderData("root") as { theme?: Theme } | undefined;
  const setPreference = usePreference();
  const current = rootData?.theme ?? "system";
  const Icon = THEME_ICONS[current];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="tap-target" aria-label={t("nav.theme")}>
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {THEMES.map((theme) => {
          const ItemIcon = THEME_ICONS[theme];
          return (
            <DropdownMenuItem
              key={theme}
              onSelect={() => {
                applyTheme(theme);
                setPreference({ theme });
              }}
            >
              <ItemIcon />
              {t(`nav.${theme}`)}
              {current === theme && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
