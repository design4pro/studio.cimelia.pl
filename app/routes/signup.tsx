import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AuthForm } from "~/components/auth-form";
import { AuthShell } from "~/components/auth-shell";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { authPageAction, authPageLoader } from "~/server/auth-actions";
import { getAuthSettings } from "~/server/auth-settings";
import type { Route } from "./+types/signup";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "signup") }];

export const loader = ({ request, context }: Route.LoaderArgs) => ({
  ...authPageLoader(request, context),
  signupOpen: getAuthSettings().signupOpen,
});
export const action = ({ request, context }: Route.ActionArgs) => authPageAction(request, context, "signup");

export default function Signup({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const qs = loaderData.oauthQuery ? `?${loaderData.oauthQuery}` : loaderData.next ? `?next=${encodeURIComponent(loaderData.next)}` : "";
  if (!loaderData.signupOpen) {
    return (
      <AuthShell title={t("auth.signupClosedTitle")} description={t("app.tagline")}>
        <div className="flex flex-col gap-6">
          <Alert>
            <AlertDescription>{t("auth.signupClosed")}</AlertDescription>
          </Alert>
          <Button asChild>
            <Link to={`/login${qs}`}>{t("auth.signIn")}</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("auth.signUpTitle")} description={t("app.tagline")}>
      <AuthForm
        mode="signup"
        error={actionData?.error ? t(`auth.errors.${actionData.error}` as "auth.errors.generic") : null}
        hidden={{ next: loaderData.next, oauthQuery: loaderData.oauthQuery }}
        switchHref={`/login${qs}`}
      />
    </AuthShell>
  );
}
