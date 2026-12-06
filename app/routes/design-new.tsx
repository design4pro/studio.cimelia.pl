import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { data, redirect } from "react-router";
import { toast } from "sonner";
import { DesignNewView } from "~/components/designer/design-new-view";
import { formObject } from "~/lib/format";
import { designCreateSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { INVENTORY_ERROR_STATUS } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-new";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "newDesign") }];

/** Intent `create`: designCreateSchema → designs.create → the editor. "16,5" parses as 16.5. */
export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const form = await request.formData();
  if (form.get("intent") !== "create") return data({ errors: { form: ["invalid"] } }, { status: 400 });
  const parsed = designCreateSchema.safeParse(formObject(form));
  if (!parsed.success) return data({ errors: parsed.error.flatten().fieldErrors as Record<string, string[] | undefined> }, { status: 400 });
  try {
    const created = await inventory(getDb(), user.id).designs.create(parsed.data);
    return redirect(`/designs/${created.id}`);
  } catch (e) {
    if (e instanceof InventoryError && e.code === "invalid") {
      return data(
        { errors: { [e.field ?? "form"]: ["invalid"] } as Record<string, string[] | undefined> },
        { status: INVENTORY_ERROR_STATUS.invalid },
      );
    }
    if (e instanceof InventoryError && e.code === "limit") {
      return data({ errors: { form: ["limit"] } as Record<string, string[] | undefined> }, { status: INVENTORY_ERROR_STATUS.limit });
    }
    throw e;
  }
}

export default function DesignNew({ actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  // The limit is not about one field, so it shows as a toast; each submission brings a new actionData.
  useEffect(() => {
    if (actionData?.errors?.form?.includes("limit")) toast.error(t("designs.errors.limit"));
  }, [actionData, t]);
  return <DesignNewView errors={actionData?.errors} />;
}
