import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  data,
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { Button } from "./components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./components/ui/empty";
import { StagingBadge } from "./components/staging-badge";
import { Toaster } from "./components/ui/sonner";
import { TooltipProvider } from "./components/ui/tooltip";
import { STAGING_ATTR, useIsStaging } from "./lib/staging";
import { isTheme, themeCookie, themeScript, type Theme } from "./lib/theme";
import { getLocale, i18nextMiddleware, localeCookie } from "./middleware/i18next";
import { sessionMiddleware } from "./server/session";

export const middleware: Route.MiddlewareFunction[] = [sessionMiddleware, i18nextMiddleware];

export async function loader({ request, context }: Route.LoaderArgs) {
  const locale = getLocale(context);
  const cookieHeader = request.headers.get("Cookie");
  const storedTheme = await themeCookie.parse(cookieHeader);
  const theme: Theme = isTheme(storedTheme) ? storedTheme : "system";
  const headers = new Headers();
  // Remember the detected language for the login pages too.
  if ((await localeCookie.parse(cookieHeader)) !== locale) {
    headers.append("Set-Cookie", await localeCookie.serialize(locale));
  }
  return data({ locale, theme }, { headers });
}

export function Layout({ children }: { children: React.ReactNode }) {
  const loaderData = useRouteLoaderData<typeof loader>("root");
  const { i18n } = useTranslation();
  // From the document renderer, not the loader: an unknown URL runs no loader (app/lib/staging.ts).
  const isStaging = useIsStaging();
  const theme = loaderData?.theme ?? "system";
  return (
    <html
      lang={loaderData?.locale ?? i18n.language}
      data-theme={theme}
      className={theme === "dark" ? "dark" : undefined}
      {...(isStaging ? { [STAGING_ATTR]: "" } : {})}
      suppressHydrationWarning
    >
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {/* Staging only. Also the marker the staging seed checks for (plan §3.8). */}
        {isStaging && <meta name="robots" content="noindex, nofollow" />}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <Meta />
        <Links />
      </head>
      <body className="min-h-svh bg-background text-foreground antialiased">
        <TooltipProvider>
          {children}
          {isStaging && <StagingBadge />}
        </TooltipProvider>
        <Toaster theme={theme} position="bottom-right" />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData: { locale } }: Route.ComponentProps) {
  const { i18n } = useTranslation();
  useEffect(() => {
    if (i18n.language !== locale) i18n.changeLanguage(locale);
  }, [locale, i18n]);
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const { t } = useTranslation();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const details = import.meta.env.DEV && error instanceof Error ? error.stack : undefined;
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{notFound ? t("errors.notFoundTitle") : t("errors.genericTitle")}</EmptyTitle>
          <EmptyDescription>{notFound ? t("errors.notFound") : t("errors.generic")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to="/">{t("errors.backHome")}</Link>
          </Button>
          {details && <pre className="max-w-2xl overflow-x-auto text-left text-xs">{details}</pre>}
        </EmptyContent>
      </Empty>
    </main>
  );
}
