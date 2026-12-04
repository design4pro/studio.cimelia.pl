import i18next from "i18next";
import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { HydratedRouter } from "react-router/dom";
import { DEFAULT_LOCALE, isLocale } from "./lib/domain";
import { STAGING_ATTR, StagingContext } from "./lib/staging";
import resources from "./locales";

async function main() {
  // Both locales are small, so they ship in the bundle; <html lang> is the server's choice.
  const lang = document.documentElement.lang;
  await i18next.use(initReactI18next).init({
    resources,
    lng: isLocale(lang) ? lang : DEFAULT_LOCALE,
    fallbackLng: DEFAULT_LOCALE,
    interpolation: { escapeValue: false },
  });

  // The server's choice too (app/lib/staging.ts); constant for the life of the page.
  const isStaging = document.documentElement.hasAttribute(STAGING_ATTR);

  startTransition(() => {
    hydrateRoot(
      document,
      <StagingContext value={isStaging}>
        <I18nextProvider i18n={i18next}>
          <StrictMode>
            <HydratedRouter />
          </StrictMode>
        </I18nextProvider>
      </StagingContext>,
    );
  });
}

main().catch(console.error);
