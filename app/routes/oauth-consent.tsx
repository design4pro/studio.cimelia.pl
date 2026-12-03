import { CheckIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Form, redirect, useNavigation } from "react-router";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { AuthShell } from "~/components/auth-shell";
import { oauthQuery } from "~/server/auth-actions";
import { callAuth, redirectTarget } from "~/server/auth-call";
import { sessionContext } from "~/server/session";
import type { Route } from "./+types/oauth-consent";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "oauthConsent") }];

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = oauthQuery(url);
  if (!query) throw redirect("/");
  if (!context.get(sessionContext)) throw redirect(`/login?${query}`);
  const client = await callAuth<{ client_name?: string; client_uri?: string; logo_uri?: string }>(request, "/oauth2/public-client", {
    query: { client_id: url.searchParams.get("client_id")! },
  });
  return {
    oauthQuery: query,
    clientName: client.ok ? (client.data.client_name ?? null) : null,
    clientUri: client.ok ? (client.data.client_uri ?? null) : null,
    scopes: (url.searchParams.get("scope") ?? "").split(" ").filter(Boolean),
  };
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const res = await callAuth(request, "/oauth2/consent", {
    body: { accept: form.get("decision") === "allow", oauth_query: String(form.get("oauthQuery") ?? "") },
  });
  if (!res.ok) return { error: res.message };
  const target = redirectTarget(res.data);
  return target ? redirect(target, { headers: res.headers }) : redirect("/");
}

const KNOWN_SCOPES = new Set(["openid", "profile", "email", "offline_access"]);

export default function OAuthConsent({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const busy = useNavigation().state === "submitting";
  const client = loaderData.clientName ?? t("consent.unknownClient");
  return (
    <AuthShell title={t("consent.title")} description={t("consent.description", { client })}>
      <Form method="post" className="flex flex-col gap-6">
        <input type="hidden" name="oauthQuery" value={loaderData.oauthQuery} />
        {actionData?.error && (
          <Alert variant="destructive">
            <AlertDescription>{actionData.error}</AlertDescription>
          </Alert>
        )}
        {loaderData.clientUri && <p className="text-sm text-muted-foreground break-all">{loaderData.clientUri}</p>}
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t("consent.scopes")}</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {loaderData.scopes.map((scope) => (
              <li key={scope} className="flex items-center gap-2">
                <CheckIcon className="size-4 text-muted-foreground" />
                {KNOWN_SCOPES.has(scope) ? t(`consent.scope.${scope}` as "consent.scope.openid") : scope}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex gap-2">
          <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1" disabled={busy}>
            {t("consent.deny")}
          </Button>
          <Button type="submit" name="decision" value="allow" className="flex-1" disabled={busy}>
            {t("consent.allow")}
          </Button>
        </div>
      </Form>
    </AuthShell>
  );
}
