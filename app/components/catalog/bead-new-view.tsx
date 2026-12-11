import { ArrowLeftIcon, CircleAlertIcon, DownloadIcon, LinkIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Form, Link, useNavigation, useSearchParams } from "react-router";
import { PageHeader } from "~/components/page-header";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { SubmitAlert } from "~/components/submit-alert";
import { capText } from "~/lib/cap-message";
import type { UserCap } from "~/lib/user-caps";
import type { ImportErrorCode } from "~/server/import";
import { BeadForm } from "./bead-form";

export type ImportPreview = {
  url: string;
  /** Shop image URL. Shown as a plain <img> preview only; it is never sampled or sent back. */
  imageUrl: string | null;
  /** `previewImport(...).draft`: prefilled bead fields. */
  draft: Record<string, unknown>;
  existingBead: { id: string; name: string; archived: boolean } | null;
  matchingItem: { id: string; name: string } | null;
};

/** Why a shop page could not be read (`ImportError.code`, plan §3.13); `status` only for `http_status`. */
export type ImportFailure = { code: ImportErrorCode; status?: number };

/** What the `/catalog/new` action returns. */
export type NewBeadActionData =
  | { intent: "import"; ok: true; preview: ImportPreview }
  | { intent: "import" | "saveImport"; ok: false; url: string; error: ImportFailure }
  | {
      intent: "create" | "saveImport";
      values: Record<string, string>;
      errors?: Record<string, string[] | undefined>;
      /** Set on 409: the bead that already has this brand + code. */
      duplicate?: { id: string; archived: boolean } | null;
      /** Set on 409 when a per-user cap refused it. */
      cap?: UserCap;
      /** saveImport only: send the preview back on 400/409 so the photo, notices and form stay on screen. */
      preview?: ImportPreview;
    };

/** The shop photo preview loads only from an http(s) URL (never `data:`, `javascript:` or a relative path). */
function isHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

const MANUAL_DEFAULTS = { unit: "g", currency: "PLN" };

/** `/catalog/new`: two tabs, "From shop link" (default) and "By hand" (`?tab=manual`). */
export function BeadNewView({ actionData }: { actionData?: NewBeadActionData }) {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const fetching = navigation.state === "submitting" && navigation.formData?.get("intent") === "import";

  const saveResult = actionData && "values" in actionData ? actionData : null;
  const importError = actionData && "ok" in actionData && !actionData.ok ? actionData : null;
  const preview = actionData?.intent === "import" && actionData.ok ? actionData.preview : (saveResult?.preview ?? null);
  const importFailed = importError != null;
  const defaultTab = saveResult?.intent === "create" || params.get("tab") === "manual" ? "manual" : "shop";
  const lastUrl = importError ? importError.url : (preview?.url ?? "");

  const duplicateAlert = saveResult?.duplicate !== undefined && (
    <SubmitAlert variant="destructive" answer={saveResult}>
      <CircleAlertIcon />
      <AlertTitle>{t("catalog.new.duplicate")}</AlertTitle>
      {saveResult.duplicate?.archived && <AlertDescription>{t("catalog.new.existsArchived")}</AlertDescription>}
      {saveResult.duplicate && (
        <AlertAction>
          <Button size="sm" variant="outline" asChild>
            <Link to={`/catalog/${saveResult.duplicate.id}`}>{t("catalog.new.openExisting")}</Link>
          </Button>
        </AlertAction>
      )}
    </SubmitAlert>
  );

  const capAlert = saveResult?.cap && (
    <SubmitAlert variant="destructive" answer={saveResult}>
      <CircleAlertIcon />
      <AlertTitle>{capText(t, i18n.language, saveResult.cap)}</AlertTitle>
    </SubmitAlert>
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        <Button variant="link" size="sm" className="w-fit px-0 text-muted-foreground" asChild>
          <Link to="/catalog">
            <ArrowLeftIcon data-icon="inline-start" />
            {t("catalog.title")}
          </Link>
        </Button>
        <PageHeader title={t("catalog.new.title")} />
      </div>

      <Tabs defaultValue={defaultTab} className="gap-6">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="shop" className="tap-target flex-1 sm:flex-none">
            <LinkIcon data-icon="inline-start" />
            {t("catalog.new.fromShop")}
          </TabsTrigger>
          <TabsTrigger value="manual" className="tap-target flex-1 sm:flex-none">
            {t("catalog.new.manual")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="shop" className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("import.title")}</CardTitle>
              <CardDescription>{t("import.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Form method="post">
                <input type="hidden" name="intent" value="import" />
                <FieldGroup>
                  <Field data-invalid={importFailed}>
                    <FieldLabel htmlFor="catalog-url">{t("catalog.new.urlLabel")}</FieldLabel>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="catalog-url"
                        name="url"
                        type="url"
                        required
                        readOnly={fetching}
                        defaultValue={lastUrl}
                        key={lastUrl}
                        placeholder="https://royal-stone.pl/pl/products/…"
                        aria-invalid={importFailed}
                        aria-describedby={importFailed ? "catalog-url-error" : undefined}
                        className="pointer-coarse:h-11"
                      />
                      <Button type="submit" disabled={fetching}>
                        {fetching ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                        {fetching ? t("catalog.new.fetching") : t("catalog.new.fetch")}
                      </Button>
                    </div>
                    {importError && (
                      <FieldError id="catalog-url-error">
                        {t(`catalog.new.importErrors.${importError.error.code}`, {
                          status: importError.error.status,
                          defaultValue: t("catalog.new.importFailed"),
                        })}
                      </FieldError>
                    )}
                  </Field>
                </FieldGroup>
              </Form>
            </CardContent>
          </Card>

          {preview?.existingBead ? (
            <Alert>
              <CircleAlertIcon />
              <AlertTitle>{preview.existingBead.archived ? t("catalog.new.existsArchived") : t("catalog.new.exists")}</AlertTitle>
              <AlertDescription>{preview.existingBead.name}</AlertDescription>
              <AlertAction>
                <Button size="sm" asChild>
                  <Link to={`/catalog/${preview.existingBead.id}`}>{t("catalog.new.openExisting")}</Link>
                </Button>
              </AlertAction>
            </Alert>
          ) : preview ? (
            <>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                {isHttpUrl(preview.imageUrl) && (
                  <img
                    src={preview.imageUrl}
                    alt=""
                    className="size-24 shrink-0 rounded-lg border object-cover"
                    referrerPolicy="no-referrer"
                  />
                )}
                {preview.matchingItem && (
                  <Alert className="flex-1">
                    <LinkIcon />
                    <AlertDescription>{t("catalog.new.willLink", { name: preview.matchingItem.name })}</AlertDescription>
                  </Alert>
                )}
              </div>
              {saveResult?.intent === "saveImport" && duplicateAlert}
              {saveResult?.intent === "saveImport" && capAlert}
              <BeadForm
                key={preview.url}
                values={saveResult?.intent === "saveImport" ? saveResult.values : preview.draft}
                errors={saveResult?.intent === "saveImport" ? saveResult.errors : undefined}
                intent="saveImport"
                hidden={{ url: preview.url }}
                cancelHref="/catalog"
                disabled={fetching}
              />
            </>
          ) : null}
        </TabsContent>

        <TabsContent value="manual" className="flex flex-col gap-6">
          {saveResult?.intent === "create" && duplicateAlert}
          {saveResult?.intent === "create" && capAlert}
          <BeadForm
            values={saveResult?.intent === "create" ? saveResult.values : MANUAL_DEFAULTS}
            errors={saveResult?.intent === "create" ? saveResult.errors : undefined}
            intent="create"
            cancelHref="/catalog"
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
