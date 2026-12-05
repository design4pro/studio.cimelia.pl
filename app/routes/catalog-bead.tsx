import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { data, redirect, useFetcher, useSearchParams } from "react-router";
import { toast } from "sonner";
import { BeadDetailView } from "~/components/catalog/bead-detail-view";
import type { ColorSampler, LinkCandidate } from "~/components/catalog/types";
import { isHeavyFinish } from "~/lib/beading/geometry";
import { formObject } from "~/lib/format";
import { beadUpdateSchema } from "~/lib/schemas";
import { IMAGE_BODY_LIMIT } from "~/server/body-limit";
import { getDb } from "~/server/db/client";
import { deleteImage, ImageError, MAX_IMAGE_BYTES, storeImage } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/catalog-bead";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.bead.name ?? ""} · Cimelia` }];

const GEOMETRY_FIELDS = ["diameterMm", "lengthMm", "holeMm", "beadsPerGram"] as const;
const colorSchema = beadUpdateSchema.pick({ colorHex: true, colorSource: true });
const geometrySchema = beadUpdateSchema.pick({ diameterMm: true, lengthMm: true, holeMm: true, beadsPerGram: true });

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
        const parsed = beadUpdateSchema.safeParse(values);
        if (!parsed.success) return data({ errors: parsed.error.flatten().fieldErrors, values }, { status: 400 });
        try {
          await inv.beads.update(params.id, parsed.data);
        } catch (e) {
          if (e instanceof InventoryError && e.code === "duplicate") {
            return data({ errors: { manufacturerCode: ["duplicate"] }, values }, { status: 409 });
          }
          throw e;
        }
        return { ok: true };
      }
      case "color": {
        const parsed = colorSchema.safeParse(formObject(form));
        if (!parsed.success) return data({ error: "invalid" }, { status: 400 });
        await inv.beads.update(params.id, parsed.data);
        return { ok: true };
      }
      case "geometry": {
        // An empty field stores null ("use default"); "2,5" and "2.5" both parse (optPositive).
        const values = Object.fromEntries(GEOMETRY_FIELDS.map((f) => [f, form.get(f) ?? undefined]));
        const parsed = geometrySchema.safeParse(values);
        if (!parsed.success) return data({ error: "invalid" }, { status: 400 });
        await inv.beads.update(params.id, parsed.data);
        return { ok: true };
      }
      case "image": {
        const file = form.get("image");
        if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMAGE_BYTES) return data({ error: "invalid" }, { status: 400 });
        const existing = await inv.beads.get(params.id);
        if (!existing) throw new InventoryError("not_found", "Bead not found");
        const key = await storeImage(user.id, await file.arrayBuffer());
        try {
          await inv.beads.setImage(params.id, key);
        } catch (e) {
          await deleteImage(user.id, key);
          throw e;
        }
        await deleteImage(user.id, existing.imageKey);
        return { ok: true };
      }
      case "removeImage": {
        const existing = await inv.beads.get(params.id);
        if (!existing) throw new InventoryError("not_found", "Bead not found");
        await inv.beads.setImage(params.id, null);
        await deleteImage(user.id, existing.imageKey);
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
      case "delete":
        await inv.beads.remove(params.id);
        throw redirect("/catalog");
      default:
        return data({ error: "invalid" }, { status: 400 });
    }
  } catch (e) {
    // `in_use`: a design uses the bead, so delete is refused (409); the page offers Archive instead.
    if (e instanceof InventoryError)
      return data({ error: e.code }, { status: e.code === "not_found" ? 404 : e.code === "in_use" ? 409 : 400 });
    if (e instanceof ImageError) return data({ error: "invalid" }, { status: 400 });
    throw e;
  }
}

type ActionResult = Awaited<ReturnType<typeof action>>;
const errorOf = (result: unknown) =>
  result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : null;

export default function CatalogBead({ loaderData, actionData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const { bead, heavyFinish, linkCandidates, usage } = loaderData;
  const [search, setSearch] = useSearchParams();
  const candidates = useFetcher<LinkCandidate[]>();
  const imageFetcher = useFetcher<ActionResult>({ key: "bead-image" });
  const colorFetcher = useFetcher<ActionResult>({ key: "bead-color" });
  const linkFetcher = useFetcher<ActionResult>({ key: "bead-link-item" });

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
  useEffect(() => {
    const error = errorOf(actionData);
    if (error) toast.error(t(`catalog.errors.${error}` as "catalog.errors.invalid"));
  }, [actionData, t]);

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
  const { t } = useTranslation();
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    const error = errorOf(fetcher.data);
    if (error) toast.error(t(`catalog.errors.${error}` as "catalog.errors.invalid"));
  }, [fetcher.state, fetcher.data, t]);
}
