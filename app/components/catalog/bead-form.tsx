import { useTranslation } from "react-i18next";
import { Form, Link, useNavigation } from "react-router";
import { OptionSelect } from "~/components/option-select";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { BEAD_UNITS, COLOR_FAMILIES, CURRENCIES, FINISHES, SHAPES } from "~/lib/domain";
import { formatDecimalInput } from "./format";

export type BeadFormProps = {
  /** Field values keyed like `beadCreateSchema` (name, brand, series, manufacturerCode, shape, sizeLabel, …). */
  values: Record<string, unknown>;
  /** `z.flattenError(...).fieldErrors` from the action. */
  errors?: Record<string, string[] | undefined>;
  /** Hidden `intent`: "create", "saveImport" or "update". */
  intent: string;
  /** Extra hidden fields, e.g. `{ url }` for saveImport. */
  hidden?: Record<string, string>;
  cancelHref?: string;
  /** Disables the whole form, e.g. while an import is being fetched. */
  disabled?: boolean;
};

/**
 * Bead fields in four groups: identity, bead, purchase, notes. Colour and geometry are not here:
 * they are edited on the detail page, where the defaults are visible.
 * Two columns when the form itself is wide enough (container query), one otherwise.
 */
export function BeadForm({ values, errors, intent, hidden, cancelHref, disabled }: BeadFormProps) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const busy = navigation.state === "submitting" && navigation.formData?.get("intent") === intent;
  // Numbers from the loader show with the user's decimal separator; strings sent back by the action stay as typed.
  const v = (k: string) => {
    const value = values[k];
    if (value == null) return "";
    return typeof value === "number" ? formatDecimalInput(value, i18n.language) : String(value);
  };
  const invalid = (k: string) => !!errors?.[k]?.length;
  // The routes send "duplicate" for a brand + code clash; zod messages are not shown (they are English).
  const errorText = (k: string) => (errors?.[k]?.includes("duplicate") ? t("catalog.errors.duplicate") : t("errors.invalid"));

  const text = (k: string, label: string, opts: { hint?: string; type?: string; decimal?: boolean; required?: boolean } = {}) => (
    <Field data-invalid={invalid(k)}>
      <FieldLabel htmlFor={`bead-${k}`}>{label}</FieldLabel>
      <Input
        id={`bead-${k}`}
        name={k}
        type={opts.type ?? "text"}
        inputMode={opts.decimal ? "decimal" : undefined}
        required={opts.required}
        defaultValue={v(k)}
        aria-invalid={invalid(k)}
        className="pointer-coarse:h-11"
      />
      {opts.hint && <FieldDescription>{opts.hint}</FieldDescription>}
      {invalid(k) && <FieldError>{errorText(k)}</FieldError>}
    </Field>
  );
  const select = (k: string, label: string, options: { value: string; label: string }[], none = true) => (
    <Field>
      <FieldLabel htmlFor={`bead-${k}`}>{label}</FieldLabel>
      <OptionSelect
        id={`bead-${k}`}
        name={k}
        defaultValue={v(k) || (none ? null : options[0]?.value)}
        options={options}
        noneLabel={none ? t("item.none") : undefined}
      />
    </Field>
  );

  return (
    <Form method="post" className="@container flex flex-col gap-6">
      <input type="hidden" name="intent" value={intent} />
      {Object.entries(hidden ?? {}).map(([k, val]) => (
        <input key={k} type="hidden" name={k} value={val} />
      ))}
      <fieldset disabled={disabled || busy} className="grid min-w-0 gap-4 @3xl:grid-cols-2 @3xl:gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("catalog.form.identity")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {text("name", t("item.fields.name"), { required: true })}
              <div className="grid gap-4 @sm:grid-cols-2">
                {text("brand", t("item.fields.brand"))}
                {text("series", t("item.fields.series"))}
              </div>
              {text("manufacturerCode", t("item.fields.manufacturerCode"))}
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("catalog.form.bead")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid gap-4 @sm:grid-cols-2">
                {text("sizeLabel", t("item.fields.sizeLabel"), { hint: t("item.fields.sizeLabelHint") })}
                {select(
                  "shape",
                  t("item.fields.shape"),
                  SHAPES.map((s) => ({ value: s, label: t(`enums.shape.${s}`) })),
                )}
                {select(
                  "finish",
                  t("item.fields.finish"),
                  FINISHES.map((f) => ({ value: f, label: t(`enums.finish.${f}`) })),
                )}
                {text("colorName", t("item.fields.colorName"))}
                {select(
                  "colorFamily",
                  t("item.fields.colorFamily"),
                  COLOR_FAMILIES.map((c) => ({ value: c, label: t(`enums.colorFamily.${c}`) })),
                )}
                {text("material", t("item.fields.material"))}
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("catalog.form.purchase")}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid grid-cols-[1fr_7rem] gap-4">
                {text("packageSize", t("item.fields.packageSize"), { decimal: true })}
                {select(
                  "unit",
                  t("item.fields.unit"),
                  BEAD_UNITS.map((u) => ({ value: u, label: t(`enums.unit.${u}`) })),
                  false,
                )}
                {text("price", t("item.fields.price"), { decimal: true })}
                {select(
                  "currency",
                  t("item.fields.currency"),
                  CURRENCIES.map((c) => ({ value: c, label: c })),
                  false,
                )}
              </div>
              {text("supplier", t("item.fields.supplier"))}
              {text("sourceUrl", t("item.fields.sourceUrl"), { type: "url" })}
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("catalog.form.notes")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Field>
              <FieldLabel htmlFor="bead-notes" className="sr-only">
                {t("item.fields.notes")}
              </FieldLabel>
              <Textarea id="bead-notes" name="notes" rows={5} defaultValue={v("notes")} />
            </Field>
          </CardContent>
        </Card>
      </fieldset>
      <div className="flex justify-end gap-2">
        {cancelHref && (
          <Button variant="outline" className="tap-target" asChild>
            <Link to={cancelHref}>{t("item.cancel")}</Link>
          </Button>
        )}
        <Button type="submit" className="tap-target" disabled={disabled || busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {t("catalog.actions.save")}
        </Button>
      </div>
    </Form>
  );
}
