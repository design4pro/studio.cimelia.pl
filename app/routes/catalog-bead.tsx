import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { data, redirect, useFetcher, useSearchParams } from "react-router";
import { toast } from "sonner";
import { BeadDetailView } from "~/components/catalog/bead-detail-view";
import type { ColorSampler, LinkCandidate } from "~/components/catalog/types";
import { isHeavyFinish } from "~/lib/beading/geometry";
import { capMessage } from "~/lib/cap-message";
import { formInput } from "~/lib/form-input";
import { formObject } from "~/lib/format";
import { beadUpdateSchema, swatchMadeSchema } from "~/lib/schemas";
import { IMAGE_BODY_LIMIT } from "~/server/body-limit";
import { getDb } from "~/server/db/client";
import { ImageError, MAX_IMAGE_BYTES } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { INVENTORY_ERROR_STATUS, toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/catalog-bead";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.bead.name ?? ""} · Cimelia` }];

const COLOR_FIELDS = ["colorHex", "colorSource"] as const;
const GEOMETRY_FIELDS = ["diameterMm", "lengthMm", "holeMm", "beadsPerGram"] as const;

/** The named fields of a form, so an intent changes only those. */
function pickFields(form: FormData, fields: readonly string[]) {
  const values = formObject(form);
  return Object.fromEntries(fields.flatMap((f) => (f in values ? [[f, values[f]]] : [])));
}

/** Browser only and loaded on first use, so `sample-image.client` never enters the server bundle. */
const sampler: ColorSampler = (src) => import("~/lib/beading/sample-image.client").then((m) => m.sampleImageColor(src));

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const bead = await inv.beads.get(params.id);
  if (!bead) throw data(null, { status: 404 });
  const [linkCandidates, usage] = await Promise.all([inv.beads.linkCandidates(), inv.beads.usage(params.id)]);
  return { bead, heavyFinish: isHeavyFinish(bead.finish), linkCandidates, usage };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  // Backstop: workers/app.ts already answers 413 before React Router runs (~/server/body-limit).
  // If a request reaches the action anyway, refuse before buffering, as routes/item.tsx does.
  if (Number(request.headers.get("content-length")) > IMAGE_BODY_LIMIT) {
    return data({ error: "invalid" }, { status: 400 });
  }
  const form = await request.formData();
  const intent = form.get("intent");
  try {
    switch (intent) {
      case "update": {
        const values = formObject(form);
        try {
          await inv.beads.update(params.id, formInput(beadUpdateSchema, values));
        } catch (e) {
          if (e instanceof InventoryError && e.code === "invalid" && e.fields)
            return data({ errors: e.fields, values }, { status: INVENTORY_ERROR_STATUS.invalid });
          if (e instanceof InventoryError && e.code === "duplicate") {
            return data({ errors: { manufacturerCode: ["duplicate"] }, values }, { status: INVENTORY_ERROR_STATUS.duplicate });
          }
          throw e;
        }
        return { ok: true };
      }
      case "color": {
        await inv.beads.update(params.id, formInput(beadUpdateSchema, pickFields(form, COLOR_FIELDS)));
        return { ok: true };
      }
      case "geometry": {
        // An empty field stores null ("use default"); "2,5" and "2.5" both read as 2.5 (formInput).
        await inv.beads.update(params.id, formInput(beadUpdateSchema, pickFields(form, GEOMETRY_FIELDS)));
        return { ok: true };
      }
      case "image": {
        const file = form.get("image");
        if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMAGE_BYTES) return data({ error: "invalid" }, { status: 400 });
        await inv.beads.replaceImage(params.id, await file.arrayBuffer());
        return { ok: true };
      }
      case "removeImage": {
        await inv.beads.removeImage(params.id);
        return { ok: true };
      }
      case "addToStock": {
        const { item, created } = await inv.beads.addToStock(params.id);
        return { itemId: item.id, created };
      }
      case "linkItem": {
        const itemId = form.get("itemId");
        if (typeof itemId !== "string" || !itemId) return data({ error: "invalid" }, { status: 400 });
        await inv.beads.linkItem(params.id, itemId);
        return { ok: true };
      }
      case "unlinkItem":
        await inv.beads.linkItem(params.id, null);
        return { ok: true };
      case "archive":
      case "unarchive":
        await inv.beads.setArchived(params.id, intent === "archive");
        return { ok: true };
      case "swatch": {
        const parsed = swatchMadeSchema.safeParse(formObject(form));
        if (!parsed.success) return data({ error: "invalid" }, { status: 400 });
        await inv.beads.setSwatchMade(params.id, parsed.data.made);
        return { ok: true };
      }
      case "delete":
        await inv.beads.remove(params.id);
        throw redirect("/catalog");
      default:
        return data({ error: "invalid" }, { status: 400 });
    }
  } catch (e) {
    // `in_use`: a design uses the bead, so delete is refused (409); the page offers Archive instead.
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return data(body, { status });
    }
    if (e instanceof ImageError) return data({ error: "invalid" }, { status: 400 });
    throw e;
  }
}

type ActionResult = Awaited<ReturnType<typeof action>>;
const errorOf = (result: unknown) =>
  result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : null;

export default function CatalogBead({ loaderData, actionData }: Route.ComponentProps) {
  const { t, i18n } = useTranslation();
  const { bead, heavyFinish, linkCandidates, usage } = loaderData;
  const [search, setSearch] = useSearchParams();
  const candidates = useFetcher<LinkCandidate[]>();
  const imageFetcher = useFetcher<ActionResult>({ key: "bead-image" });
  const colorFetcher = useFetcher<ActionResult>({ key: "bead-color" });
  const linkFetcher = useFetcher<ActionResult>({ key: "bead-link-item" });
  const swatchFetcher = useFetcher<ActionResult>({ key: "bead-swatch" });

  // Shop import saved the bead but could not copy the photo (catalog-new redirects with ?photo=failed).
  const photoNoticeShown = useRef(false);
  useEffect(() => {
    if (search.get("photo") !== "failed" || photoNoticeShown.current) return;
    photoNoticeShown.current = true;
    toast.warning(t("catalog.new.savedWithoutPhoto"));
    setSearch(
      (p) => {
        p.delete("photo");
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [search, setSearch, t]);

  // Errors from the panels' fetchers and from the header forms, shown as toasts like on the item page.
  useFetcherError(imageFetcher);
  useFetcherError(colorFetcher);
  useFetcherError(linkFetcher);
  useFetcherError(swatchFetcher);
  useEffect(() => {
    const error = errorOf(actionData);
    if (error) toast.error(capMessage(t, i18n.language, actionData) ?? t(`catalog.errors.${error}` as "catalog.errors.invalid"));
  }, [actionData, t, i18n.language]);

  const formResult = actionData && "values" in actionData ? actionData : null;

  return (
    <BeadDetailView
      key={bead.id}
      bead={bead}
      heavyFinish={heavyFinish}
      usage={usage}
      sampler={sampler}
      autoSample={search.get("sample") === "1"}
      linkCandidates={candidates.data ?? linkCandidates}
      onSearchCandidates={(q) => candidates.load(`/catalog/link-candidates?q=${encodeURIComponent(q)}`)}
      candidatesLoading={candidates.state === "loading"}
      formValues={formResult?.values}
      formErrors={formResult?.errors}
    />
  );
}

function useFetcherError(fetcher: { state: string; data?: unknown }) {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    const error = errorOf(fetcher.data);
    if (error) toast.error(capMessage(t, i18n.language, fetcher.data) ?? t(`catalog.errors.${error}` as "catalog.errors.invalid"));
  }, [fetcher.state, fetcher.data, t, i18n.language]);
}
