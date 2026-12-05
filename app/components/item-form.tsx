import { useTranslation } from "react-i18next";
import { Form, Link, useNavigation } from "react-router";
import { AlertCircleIcon } from "lucide-react";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { COLOR_FAMILIES, CURRENCIES, FINISHES, SHAPES, UNITS } from "~/lib/domain";
import { categoryOptions, OptionSelect } from "./option-select";

type Values = Record<string, unknown>;

/** Error code an action puts in `errors[field]` when a referenced record (category, location, photo) is gone. */
export const NOT_FOUND = "notFound";

/**
 * The `errors` object for a missing reference reported by the service layer (`InventoryError.field`).
 * Without a field the error goes under `form` and shows as a form-level alert.
 */
export function refErrors(field: string | undefined): Record<string, string[]> {
  return { [field ?? "form"]: [NOT_FOUND] };
}

const notFoundMessage = {
  categoryId: "errors.categoryNotFound",
  locationId: "errors.locationNotFound",
  imageKey: "errors.imageNotFound",
} as const;
type Ref = { id: string; name: string; parentId?: string | null };

export function ItemForm({
  values,
  errors,
  categories,
  locations,
  showQuantity,
  cancelHref,
  intent,
  hidden,
}: {
  values: Values;
  errors?: Record<string, string[] | undefined>;
  categories: (Ref & { parentId: string | null })[];
  locations: Ref[];
  showQuantity: boolean;
  cancelHref: string;
  intent?: string;
  hidden?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const busy = useNavigation().state === "submitting";
  const v = (k: string) => {
    const x = values[k];
    return x == null ? "" : Array.isArray(x) ? x.join(", ") : String(x);
  };
  const err = (k: string) => {
    if (!errors?.[k]?.length) return null;
    const missing = errors[k]?.includes(NOT_FOUND) && notFoundMessage[k as keyof typeof notFoundMessage];
    return <FieldError>{t(missing || "errors.invalid")}</FieldError>;
  };
  // On the edit page the photo is already on the item, so the user has to remove it themselves.
  const imageNotFound = intent === "update" ? "errors.imageNotFoundEdit" : "errors.imageNotFound";
  const formError = errors?.imageKey?.length
    ? t(errors.imageKey.includes(NOT_FOUND) ? imageNotFound : "errors.invalid")
    : errors?.form?.length
      ? t("errors.saveFailed")
      : null;
  const text = (k: string, opts: { hint?: string; type?: string; inputMode?: "decimal"; required?: boolean } = {}) => (
    <Field data-invalid={!!errors?.[k]}>
      <FieldLabel htmlFor={k}>{t(`item.fields.${k}` as "item.fields.name")}</FieldLabel>
      <Input
        id={k}
        name={k}
        type={opts.type ?? "text"}
        inputMode={opts.inputMode}
        required={opts.required}
        defaultValue={v(k)}
        aria-invalid={!!errors?.[k]}
      />
      {opts.hint && <FieldDescription>{opts.hint}</FieldDescription>}
      {err(k)}
    </Field>
  );
  const select = (k: string, options: { value: string; label: string }[], none = true) => (
    <Field data-invalid={!!errors?.[k]}>
      <FieldLabel htmlFor={k}>{t(`item.fields.${k.replace(/Id$/, "")}` as "item.fields.name")}</FieldLabel>
      <OptionSelect
        id={k}
        name={k}
        defaultValue={v(k) || (none ? null : options[0]?.value)}
        options={options}
        noneLabel={none ? t("item.none") : undefined}
        invalid={!!errors?.[k]}
      />
      {err(k)}
    </Field>
  );
  const num = (k: string, hint?: string) => text(k, { inputMode: "decimal", hint });

  return (
    <Form method="post" className="flex flex-col gap-6">
      {intent && <input type="hidden" name="intent" value={intent} />}
      {Object.entries(hidden ?? {}).map(([k, val]) => (
        <input key={k} type="hidden" name={k} value={val} />
      ))}
      {values.imageKey ? <input type="hidden" name="imageKey" value={String(values.imageKey)} /> : null}
      {formError && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("item.sections.basics")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {text("name", { required: true })}
              <div className="grid gap-4 sm:grid-cols-2">
                {select("categoryId", categoryOptions(categories))}
                {select(
                  "locationId",
                  locations.map((l) => ({ value: l.id, label: l.name })),
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {text("brand")}
                {text("series")}
                {text("manufacturerCode")}
                {text("sku")}
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("item.sections.bead")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-3">
                {text("sizeLabel", { hint: t("item.fields.sizeLabelHint") })}
                {num("sizeMm")}
                {num("holeMm")}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {select(
                  "shape",
                  SHAPES.map((s) => ({ value: s, label: t(`enums.shape.${s}`) })),
                )}
                {text("material")}
                {text("colorName")}
                {select(
                  "colorFamily",
                  COLOR_FAMILIES.map((c) => ({ value: c, label: t(`enums.colorFamily.${c}`) })),
                )}
                {select(
                  "finish",
                  FINISHES.map((f) => ({ value: f, label: t(`enums.finish.${f}`) })),
                )}
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("item.sections.stock")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                {select(
                  "unit",
                  UNITS.map((u) => ({ value: u, label: t(`enums.unit.${u}`) })),
                  false,
                )}
                {num("packageSize")}
                {showQuantity && num("quantity")}
                {num("minQuantity", t("item.fields.minQuantityHint"))}
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("item.sections.purchase")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                {num("price")}
                {select(
                  "currency",
                  CURRENCIES.map((c) => ({ value: c, label: c })),
                  false,
                )}
              </div>
              {text("supplier")}
              {text("sourceUrl", { type: "url" })}
            </FieldGroup>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("item.sections.notes")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {text("tags", { hint: t("item.fields.tagsHint") })}
              <Field>
                <FieldLabel htmlFor="notes">{t("item.fields.notes")}</FieldLabel>
                <Textarea id="notes" name="notes" rows={4} defaultValue={v("notes")} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" asChild>
          <Link to={cancelHref}>{t("item.cancel")}</Link>
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {t("item.save")}
        </Button>
      </div>
    </Form>
  );
}
