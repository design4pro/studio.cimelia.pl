import { PlusIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { data, Form, Link } from "react-router";
import { ConfirmDelete } from "~/components/confirm-delete";
import { PageHeader } from "~/components/page-header";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { formInput } from "~/lib/form-input";
import { formObject } from "~/lib/format";
import { locationInputSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/locations";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "locations") }];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  return { locations: await inventory(getDb(), user.id).locations.list() };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const locs = inventory(getDb(), user.id).locations;
  const values = formObject(await request.formData());
  try {
    if (values.intent === "delete") {
      await locs.remove(values.id);
      return { ok: true };
    }
    await locs.create(formInput(locationInputSchema, values));
    return { ok: true };
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return data(body, { status });
    }
    throw e;
  }
}

export default function Locations({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const { locations } = loaderData;
  return (
    <>
      <PageHeader title={t("locations.title")} description={t("locations.description")} />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardContent className="flex flex-col">
            {locations.length === 0 && <p className="text-sm text-muted-foreground">{t("locations.empty")}</p>}
            {locations.map((loc) => (
              <div key={loc.id} className="flex items-center gap-2 border-b py-2 last:border-b-0">
                <div className="flex flex-col">
                  <Link to={`/?locationId=${loc.id}`} className="font-medium hover:underline">
                    {loc.name}
                  </Link>
                  {loc.description && <span className="text-sm text-muted-foreground">{loc.description}</span>}
                </div>
                <Badge variant="secondary">{t("categories.items", { count: loc.itemCount })}</Badge>
                <div className="ml-auto">
                  <ConfirmDelete id={loc.id} label={t("locations.delete")} description={t("locations.deleteConfirm", { name: loc.name })} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlusIcon className="size-4" />
              {t("locations.add")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Form method="post" key={locations.length}>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="loc-name">{t("locations.name")}</FieldLabel>
                  <Input id="loc-name" name="name" required />
                </Field>
                <Field>
                  <FieldLabel htmlFor="loc-description">{t("locations.descriptionField")}</FieldLabel>
                  <Input id="loc-description" name="description" />
                </Field>
                <Field orientation="horizontal">
                  <Button type="submit">{t("locations.add")}</Button>
                </Field>
              </FieldGroup>
            </Form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
