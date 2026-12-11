import { DownloadIcon, LinkIcon } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import { toast } from "sonner";
import { ItemForm, refErrors } from "~/components/item-form";
import { PageHeader } from "~/components/page-header";
import { SubmitAlert } from "~/components/submit-alert";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { capParams, capText } from "~/lib/cap-message";
import { formObject, stockLimitParams } from "~/lib/format";
import { formInput } from "~/lib/form-input";
import { itemCreateSchema } from "~/lib/schemas";
import { capOf, type UserCap } from "~/lib/user-caps";
import { getDb } from "~/server/db/client";
import { importFromUrl, ImportError, type ImportedProduct } from "~/server/import";
import { inventory, InventoryError } from "~/server/inventory";
import { INVENTORY_ERROR_STATUS } from "~/server/inventory-error";
import { importedToItemInput, saveImported, suggestCategoryId } from "~/server/inventory/import-item";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/item-new";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "newItem") }];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const [categories, locations] = await Promise.all([inv.categories.list(), inv.locations.list()]);
  return { categories, locations };
}

type ActionResult =
  | {
      intent: "import";
      ok: true;
      values: Record<string, unknown>;
      imageUrl: string | null;
      existing: { id: string; name: string; quantity: number; unit: string } | null;
      packageSize: number | null;
      unit: string;
    }
  | { intent: "import"; ok: false }
  | {
      intent: "addToExisting";
      error: "limit" | "invalid" | "unreadable_stock";
      message: "item.errors.limit" | "item.errors.unreadable_stock" | "import.addFailed" | `caps.${UserCap}`;
      /** Set when a per-user cap refused it. */
      cap?: UserCap;
    }
  | {
      intent: "create";
      values: Record<string, string>;
      errors?: Record<string, string[] | undefined>;
      duplicateId?: string;
      /** Set on 409 when a per-user cap refused it. */
      cap?: UserCap;
    };

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "import" || intent === "addToExisting") {
    let product: ImportedProduct;
    try {
      product = await importFromUrl(String(form.get("url") ?? ""));
    } catch (e) {
      if (e instanceof ImportError) return data<ActionResult>({ intent: "import", ok: false }, { status: 422 });
      throw e;
    }
    if (intent === "addToExisting") {
      let addedTo: string;
      try {
        addedTo = (await saveImported(inv, user.id, product, { packages: 1 })).item.id;
      } catch (e) {
        // The package would take the Item past the stock limit, is over it by itself, or the Item's stock is no number;
        // or a per-user cap is reached.
        if (e instanceof InventoryError && (e.code === "limit" || e.code === "invalid" || e.code === "unreadable_stock")) {
          const cap = capOf({ error: e.code, field: e.field }) ?? undefined;
          const message = cap ? (`caps.${cap}` as const) : e.code === "invalid" ? "import.addFailed" : (`item.errors.${e.code}` as const);
          return data<ActionResult>({ intent: "addToExisting", error: e.code, message, cap }, { status: INVENTORY_ERROR_STATUS[e.code] });
        }
        throw e;
      }
      throw redirect(`/items/${addedTo}?added=1`);
    }
    const existing = product.manufacturerCode ? await inv.items.findByCode(product.manufacturerCode, product.brand) : null;
    return data<ActionResult>({
      intent: "import",
      ok: true,
      values: {
        ...importedToItemInput(product),
        quantity: product.packageSize,
        categoryId: await suggestCategoryId(inv, product),
      },
      imageUrl: product.imageUrl,
      existing: existing ? { id: existing.id, name: existing.name, quantity: existing.quantity, unit: existing.unit } : null,
      packageSize: product.packageSize,
      unit: product.unit ?? "g",
    });
  }

  const values = formObject(form);
  const input = formInput(itemCreateSchema, values);
  let itemId: string;
  try {
    // The service parses first and copies the photo of an imported page only when the input is valid.
    itemId = (await inv.items.create(input, { remoteImageUrl: values.importImageUrl })).id;
  } catch (e) {
    if (e instanceof InventoryError && e.code === "duplicate") {
      const code = input.manufacturerCode?.trim();
      const existing = code ? await inv.items.findByCode(code, input.brand?.trim()) : null;
      return data<ActionResult>({ intent: "create", values, duplicateId: existing?.id }, { status: INVENTORY_ERROR_STATUS.duplicate });
    }
    if (e instanceof InventoryError && e.code === "invalid") {
      // Drop a rejected photo key so the next submit can save the item without it.
      const { imageKey: _rejected, ...rest } = values;
      return data<ActionResult>(
        { intent: "create", values: e.field === "imageKey" ? rest : values, errors: e.fields ?? refErrors(e.field) },
        { status: INVENTORY_ERROR_STATUS.invalid },
      );
    }
    const cap = e instanceof InventoryError ? capOf({ error: e.code, field: e.field }) : null;
    if (cap) return data<ActionResult>({ intent: "create", values, cap }, { status: INVENTORY_ERROR_STATUS.limit });
    throw e;
  }
  throw redirect(`/items/${itemId}?created=1`);
}

export default function NewItem({ loaderData, actionData }: Route.ComponentProps) {
  const { t, i18n } = useTranslation();
  const nav = useNavigation();
  const importing = nav.state === "submitting" && nav.formData?.get("intent") === "import";
  const imported = actionData?.intent === "import" && actionData.ok ? actionData : null;

  useEffect(() => {
    if (actionData?.intent === "addToExisting") {
      const params = actionData.cap ? capParams(actionData.cap, i18n.language) : stockLimitParams(i18n.language);
      toast.error(t(actionData.message, params));
    }
    if (actionData?.intent !== "import") return;
    if (actionData.ok) toast.success(t("import.success"));
    else toast.error(t("import.failed"));
  }, [actionData, t, i18n.language]);

  const values = actionData?.intent === "create" ? actionData.values : imported ? imported.values : { unit: "g", currency: "PLN" };
  const formKey = imported ? JSON.stringify(imported.values) : "manual";

  return (
    <>
      <PageHeader title={t("item.new")} />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LinkIcon className="size-4" />
            {t("import.title")}
          </CardTitle>
          <CardDescription>{t("import.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Form method="post" className="flex flex-col gap-4">
            <input type="hidden" name="intent" value="import" />
            <FieldGroup>
              <Field orientation="responsive">
                <FieldLabel htmlFor="url" className="sr-only">
                  {t("import.url")}
                </FieldLabel>
                <Input id="url" name="url" type="url" required placeholder="https://royal-stone.pl/pl/products/…" />
                <Button type="submit" disabled={importing}>
                  {importing ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                  {importing ? t("import.importing") : t("import.submit")}
                </Button>
              </Field>
            </FieldGroup>
          </Form>
          {imported?.existing && (
            <Alert className="mt-4">
              <AlertTitle>{imported.existing.name}</AlertTitle>
              <AlertDescription>
                {t("import.existing", { quantity: imported.existing.quantity, unit: imported.existing.unit })}
              </AlertDescription>
              <AlertAction className="flex gap-2">
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/items/${imported.existing.id}`}>{t("item.goToExisting")}</Link>
                </Button>
                <Form method="post">
                  <input type="hidden" name="intent" value="addToExisting" />
                  <input type="hidden" name="url" value={String(imported.values.sourceUrl ?? "")} />
                  <Button size="sm" type="submit">
                    {t("import.addToExisting", { size: imported.packageSize ?? 1, unit: imported.unit })}
                  </Button>
                </Form>
              </AlertAction>
            </Alert>
          )}
        </CardContent>
      </Card>

      {actionData?.intent === "create" && actionData.duplicateId !== undefined && (
        <SubmitAlert variant="destructive" answer={actionData}>
          <AlertTitle>{t("item.duplicate")}</AlertTitle>
          {actionData.duplicateId && (
            <AlertAction>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/items/${actionData.duplicateId}`}>{t("item.goToExisting")}</Link>
              </Button>
            </AlertAction>
          )}
        </SubmitAlert>
      )}

      {actionData?.intent === "create" && actionData.cap && (
        <SubmitAlert variant="destructive" answer={actionData}>
          <AlertTitle>{capText(t, i18n.language, actionData.cap)}</AlertTitle>
        </SubmitAlert>
      )}

      {imported?.imageUrl && (
        <div className="flex items-center gap-4">
          <img src={imported.imageUrl} alt="" className="size-24 rounded-md border object-cover" referrerPolicy="no-referrer" />
        </div>
      )}
      <ItemForm
        key={formKey}
        values={values}
        errors={actionData?.intent === "create" ? actionData.errors : undefined}
        categories={loaderData.categories}
        locations={loaderData.locations}
        showQuantity
        cancelHref="/"
        intent="create"
        hidden={imported?.imageUrl ? { importImageUrl: imported.imageUrl } : undefined}
      />
    </>
  );
}
