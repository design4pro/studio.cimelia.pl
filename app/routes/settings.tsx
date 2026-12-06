import { CheckIcon, CopyIcon, PlugIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { data, Form } from "react-router";
import { LanguageSwitcher } from "~/components/preferences";
import { PageHeader } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { useFormatDate } from "~/hooks/use-format-date";
import { connectedAppRevokeSchema } from "~/lib/schemas";
import { MCP_PATH } from "~/server/auth-options";
import { callAuth } from "~/server/auth-call";
import { getDb } from "~/server/db/client";
import { getHostConfig } from "~/server/hosts";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/settings";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "settings") }];

type Consent = { id: string; clientId: string; scopes: string[] | string; createdAt: string };

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const consents = await callAuth<Consent[]>(request, "/oauth2/get-consents");
  const list = consents.ok && Array.isArray(consents.data) ? consents.data : [];
  const apps = await Promise.all(
    list.map(async (c) => {
      const client = await callAuth<{ client_name?: string }>(request, "/oauth2/public-client", { query: { client_id: c.clientId } });
      return {
        id: c.id,
        name: client.ok ? (client.data.client_name ?? c.clientId) : c.clientId,
        scopes: Array.isArray(c.scopes) ? c.scopes : String(c.scopes).split(" "),
        createdAt: c.createdAt,
      };
    }),
  );
  // The main host's /mcp, not the request host's: only the main host's MCP URL matches the OAuth resource.
  const mcpUrl = `${getHostConfig().canonicalOrigin}${MCP_PATH}`;
  return { user: { name: user.name, email: user.email }, mcpUrl, apps };
}

/** Disconnect: ends one connected app's access for the signed-in user (plan oauth-revoke-tokens §3.4). */
export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const form = await request.formData();
  const input = connectedAppRevokeSchema.safeParse({ intent: form.get("intent"), id: form.get("id") });
  if (!input.success) return data({ error: "invalid" as const }, { status: 400 });
  try {
    await inventory(getDb(), user.id).connectedApps.revoke(input.data.id);
  } catch (e) {
    if (e instanceof InventoryError && e.code === "not_found") {
      const { status, body } = toHttp(e);
      return data(body as { error: "not_found" }, { status });
    }
    throw e;
  }
  return { ok: true as const };
}

function CopyField({ id, value }: { id: string; value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <InputGroup>
      <InputGroupInput id={id} readOnly value={value} className="font-mono text-xs" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-label={t("settings.copy")}
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? t("settings.copied") : t("settings.copy")}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

export default function Settings({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const formatDate = useFormatDate();
  const { user, mcpUrl, apps } = loaderData;
  const revokeFailed = actionData != null && "error" in actionData;
  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("settings.profile")}</CardTitle>
            <CardDescription>
              {user.name} · {user.email}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Field orientation="horizontal">
              <FieldLabel>{t("settings.language")}</FieldLabel>
              <LanguageSwitcher />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlugIcon className="size-4" />
              {t("settings.mcp")}
            </CardTitle>
            <CardDescription>{t("settings.mcpDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="mcp-url">{t("settings.mcpUrl")}</FieldLabel>
                <CopyField id="mcp-url" value={mcpUrl} />
                <FieldDescription>{t("settings.claudeAi")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="mcp-cc">{t("settings.claudeCode")}</FieldLabel>
                <CopyField id="mcp-cc" value={`claude mcp add --transport http cimelia ${mcpUrl}`} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("settings.connectedApps")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col">
            {apps.length === 0 && <p className="text-sm text-muted-foreground">{t("settings.noConnectedApps")}</p>}
            {apps.map((app) => (
              <div key={app.id} className="flex items-center gap-4 border-b py-3 last:border-b-0">
                <div className="flex flex-col">
                  <span className="font-medium">{app.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t("settings.grantedOn", { date: formatDate(app.createdAt, false) })} · {app.scopes.join(", ")}
                  </span>
                </div>
                <Form method="post" className="ml-auto">
                  <input type="hidden" name="id" value={app.id} />
                  <Button type="submit" name="intent" value="revoke" variant="outline" size="sm">
                    {t("settings.revoke")}
                  </Button>
                </Form>
              </div>
            ))}
            {revokeFailed && <FieldError className="pt-3">{t("settings.revokeFailed")}</FieldError>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
