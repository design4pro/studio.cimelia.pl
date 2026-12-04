import type { EntryContext, RouterContextProvider } from "react-router";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";
import { createInstance, type i18n } from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { DEFAULT_LOCALE } from "./lib/domain";
import { StagingContext } from "./lib/staging";
import resources from "./locales";
import { getInstance } from "./middleware/i18next";
import { getAppEnv } from "./server/app-env";

/**
 * Used when the request has no i18next instance. When no route matches (an unknown URL), React Router skips
 * the root middleware, so i18nextMiddleware never sets its context and getInstance throws. The 404 page then
 * renders in the default language. Same resources and options as the middleware; built once.
 */
let fallbackI18n: i18n | undefined;
function i18nFor(loadContext: RouterContextProvider): i18n {
  try {
    return getInstance(loadContext);
  } catch (error) {
    // Only the missing-context error from React Router's context.get; anything else is a real failure.
    if (!(error instanceof Error && error.message.includes("No value found for context"))) throw error;
    if (!fallbackI18n) {
      fallbackI18n = createInstance({
        resources,
        lng: DEFAULT_LOCALE,
        fallbackLng: DEFAULT_LOCALE,
        interpolation: { escapeValue: false },
        initAsync: false,
      });
      fallbackI18n.use(initReactI18next);
      void fallbackI18n.init();
    }
    return fallbackI18n;
  }
}

export const streamTimeout = 5_000;

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  loadContext: RouterContextProvider,
) {
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, { status: responseStatusCode, headers: responseHeaders });
  }

  let shellRendered = false;
  const userAgent = request.headers.get("user-agent");

  const body = await renderToReadableStream(
    <StagingContext value={getAppEnv().kind === "staging"}>
      <I18nextProvider i18n={i18nFor(loadContext)}>
        <ServerRouter context={routerContext} url={request.url} />
      </I18nextProvider>
    </StagingContext>,
    {
      signal: AbortSignal.timeout(streamTimeout + 1000),
      onError(error: unknown) {
        responseStatusCode = 500;
        if (shellRendered) console.error(error);
      },
    },
  );
  shellRendered = true;

  if ((userAgent && isbot(userAgent)) || routerContext.isSpaMode) {
    await body.allReady;
  }

  responseHeaders.set("Content-Type", "text/html");
  return new Response(body, { headers: responseHeaders, status: responseStatusCode });
}
