import { useTranslation } from "react-i18next";
import { AuthForm } from "~/components/auth-form";
import { AuthShell } from "~/components/auth-shell";
import { authPageAction, authPageLoader } from "~/server/auth-actions";
import { getAuthSettings } from "~/server/auth-settings";
import type { Route } from "./+types/login";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "login") }];

export const loader = ({ request, context }: Route.LoaderArgs) => ({
  ...authPageLoader(request, context),
  signupOpen: getAuthSettings().signupOpen,
});
export const action = ({ request, context }: Route.ActionArgs) => authPageAction(request, context, "signin");

export default function Login({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const qs = loaderData.oauthQuery ? `?${loaderData.oauthQuery}` : loaderData.next ? `?next=${encodeURIComponent(loaderData.next)}` : "";
  return (
    <AuthShell title={t("auth.signInTitle")} description={t("app.tagline")}>
      <AuthForm
        mode="signin"
        error={actionData?.error ? t(`auth.errors.${actionData.error}` as "auth.errors.generic") : null}
        hidden={{ next: loaderData.next, oauthQuery: loaderData.oauthQuery }}
        switchHref={loaderData.signupOpen ? `/signup${qs}` : undefined}
      />
    </AuthShell>
  );
}
