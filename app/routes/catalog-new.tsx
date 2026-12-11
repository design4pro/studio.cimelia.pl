import { data, redirect } from "react-router";
import { BeadNewView, type ImportPreview, type NewBeadActionData } from "~/components/catalog/bead-new-view";
import { formObject } from "~/lib/format";
import { formInput } from "~/lib/form-input";
import { beadCreateSchema, beadUpdateSchema } from "~/lib/schemas";
import { capOf } from "~/lib/user-caps";
import { getDb } from "~/server/db/client";
import { importFromUrl, ImportError, type ImportedProduct } from "~/server/import";
import { inventory, InventoryError, type Inventory } from "~/server/inventory";
import { INVENTORY_ERROR_STATUS } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/catalog-new";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "newBead") }];

async function buildPreview(inv: Inventory, url: string, product: ImportedProduct): Promise<ImportPreview> {
  const { draft, existingBead, matchingItem } = await inv.beads.previewImport(product);
  return {
    url,
    imageUrl: product.imageUrl,
    draft,
    existingBead: existingBead ? { id: existingBead.id, name: existingBead.name, archived: existingBead.archivedAt != null } : null,
    matchingItem: matchingItem ? { id: matchingItem.id, name: matchingItem.name } : null,
  };
}

/** The bead that blocks a create or save (same brand + code), for the 409 alert's link. */
async function duplicateOf(inv: Inventory, code: string | null | undefined, brand: string | null | undefined) {
  const existing = code ? await inv.beads.findByCode(code, brand) : null;
  return existing ? { id: existing.id, archived: existing.archivedAt != null } : null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "import" || intent === "saveImport") {
    const url = String(form.get("url") ?? "").trim();
    let product: ImportedProduct;
    try {
      // saveImport fetches the page again, so the photo URL never comes from the form.
      product = await importFromUrl(url);
    } catch (e) {
      if (e instanceof ImportError) {
        const error = e.status === undefined ? { code: e.code } : { code: e.code, status: e.status };
        return data<NewBeadActionData>({ intent, ok: false, url, error }, { status: 422 });
      }
      throw e;
    }
    if (intent === "import") {
      return data<NewBeadActionData>({ intent, ok: true, preview: await buildPreview(inv, url, product) });
    }

    const values = formObject(form);
    // The form's fields are edits over what the page says; the module parses them and the merged bead.
    const edits = formInput(beadUpdateSchema, values);
    let saved: Awaited<ReturnType<Inventory["beads"]["saveImported"]>>;
    try {
      saved = await inv.beads.saveImported(product, edits);
    } catch (e) {
      if (e instanceof InventoryError && e.code === "invalid" && e.fields) {
        return data<NewBeadActionData>(
          { intent, values, errors: e.fields, preview: await buildPreview(inv, url, product) },
          { status: INVENTORY_ERROR_STATUS.invalid },
        );
      }
      if (e instanceof InventoryError && e.code === "duplicate") {
        return data<NewBeadActionData>(
          {
            intent,
            values,
            duplicate: await duplicateOf(inv, edits.manufacturerCode?.trim(), edits.brand?.trim()),
            preview: await buildPreview(inv, url, product),
          },
          { status: INVENTORY_ERROR_STATUS.duplicate },
        );
      }
      const cap = e instanceof InventoryError ? capOf({ error: e.code, field: e.field }) : null;
      if (cap) {
        return data<NewBeadActionData>(
          { intent, values, cap, preview: await buildPreview(inv, url, product) },
          { status: INVENTORY_ERROR_STATUS.limit },
        );
      }
      throw e;
    }
    if (!saved.created) {
      return data<NewBeadActionData>(
        {
          intent,
          values,
          duplicate: { id: saved.bead.id, archived: saved.bead.archivedAt != null },
          preview: await buildPreview(inv, url, product),
        },
        { status: INVENTORY_ERROR_STATUS.duplicate },
      );
    }
    // No stored photo means nothing to sample: say so with a toast on the bead page instead (§3.8 "Image not stored").
    const photoFailed = product.imageUrl != null && !saved.imageStored;
    throw redirect(`/catalog/${saved.bead.id}${photoFailed ? "?photo=failed" : "?sample=1"}`);
  }

  if (intent === "create") {
    const values = formObject(form);
    const input = formInput(beadCreateSchema, values);
    let id: string;
    try {
      id = (await inv.beads.create(input)).id;
    } catch (e) {
      if (e instanceof InventoryError && e.code === "invalid" && e.fields) {
        return data<NewBeadActionData>({ intent, values, errors: e.fields }, { status: INVENTORY_ERROR_STATUS.invalid });
      }
      if (e instanceof InventoryError && e.code === "duplicate") {
        return data<NewBeadActionData>(
          { intent, values, duplicate: await duplicateOf(inv, input.manufacturerCode?.trim(), input.brand?.trim()) },
          { status: INVENTORY_ERROR_STATUS.duplicate },
        );
      }
      const cap = e instanceof InventoryError ? capOf({ error: e.code, field: e.field }) : null;
      if (cap) return data<NewBeadActionData>({ intent, values, cap }, { status: INVENTORY_ERROR_STATUS.limit });
      throw e;
    }
    throw redirect(`/catalog/${id}`);
  }

  return data({ error: "invalid" }, { status: 400 });
}

export default function CatalogNew({ actionData }: Route.ComponentProps) {
  return <BeadNewView actionData={actionData && "intent" in actionData ? actionData : undefined} />;
}
