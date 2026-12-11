import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { data, useFetcher } from "react-router";
import { toast } from "sonner";
import { DesignListView } from "~/components/designer/design-list-view";
import type { DesignListItem } from "~/components/designer/types";
import { capMessage } from "~/lib/cap-message";
import { designErrorKey } from "~/lib/designer/error-key";
import { designFilterSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/designs";
import { pageTitle } from "~/lib/page-title";

export const meta: Route.MetaFunction = ({ matches }) => [{ title: pageTitle(matches, "designs") }];

export async function loader({ request, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = designFilterSchema.safeParse(params);
  const filter = parsed.success ? parsed.data : designFilterSchema.parse({});
  const service = inventory(getDb(), user.id).designs;
  // The collection match is exact and case-sensitive (probe R21); the menu lists the collections that exist.
  const [{ designs, total }, collections] = await Promise.all([service.list(filter), service.collections()]);
  return { designs, total, limit: filter.limit, collections, collection: filter.collection ?? null };
}

/** Intents: `duplicate` (`id`, `name`) and `delete` (`id`). Anything else is 400. */
export async function action({ request, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const form = await request.formData();
  const intent = form.get("intent");
  const id = form.get("id");
  if (typeof id !== "string" || !id) return data({ error: "invalid" }, { status: 400 });
  const designs = inventory(getDb(), user.id).designs;
  try {
    switch (intent) {
      case "duplicate": {
        const name = form.get("name");
        if (typeof name !== "string") return data({ error: "invalid" }, { status: 400 });
        const copy = await designs.duplicate(id, name);
        return { ok: true, id: copy.id };
      }
      case "delete":
        await designs.remove(id);
        return { ok: true };
      default:
        return data({ error: "invalid" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof InventoryError) {
      const { status, body } = toHttp(e);
      return data(body, { status });
    }
    throw e;
  }
}

export default function Designs({ loaderData }: Route.ComponentProps) {
  const { t, i18n } = useTranslation();
  const fetcher = useFetcher<typeof action>();

  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || !("error" in fetcher.data)) return;
    const { error } = fetcher.data;
    // A copy can be refused by the cap on images too (its Reference image is copied), which is also a `limit`.
    toast.error(capMessage(t, i18n.language, fetcher.data) ?? t(designErrorKey(error)));
  }, [fetcher.state, fetcher.data, t, i18n.language]);

  const onDuplicate = (d: DesignListItem) =>
    fetcher.submit({ intent: "duplicate", id: d.id, name: t("designs.list.copyName", { name: d.name }).slice(0, 120) }, { method: "post" });
  const onDelete = (d: DesignListItem) => fetcher.submit({ intent: "delete", id: d.id }, { method: "post" });

  return <DesignListView {...loaderData} onDuplicate={onDuplicate} onDelete={onDelete} />;
}
