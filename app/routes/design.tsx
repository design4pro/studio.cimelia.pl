import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { data, redirect, useFetcher, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import type { PickerQuery } from "~/components/designer/add-color-dialogs";
import { DesignEditor } from "~/components/designer/design-editor";
import { probe } from "~/components/designer/perf-probe";
import type { PickerBead } from "~/components/designer/types";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { capMessage } from "~/lib/cap-message";
import { designErrorKey } from "~/lib/designer/error-key";
import { formObject } from "~/lib/format";
import { designSettingsSchema } from "~/lib/schemas";
import { getDb } from "~/server/db/client";
import { inventory, InventoryError } from "~/server/inventory";
import { toHttp } from "~/server/inventory-error";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.design.name ?? ""} · Cimelia` }];

/**
 * The design, its bead geometry, and the bead sizes for the picker's size filter: the user's own bead sizes
 * (archived beads included, A36) plus the design's size, so the default filter always has an option.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const [design, facets, deducted] = await Promise.all([inv.designs.get(params.id), inv.beads.facets(), inv.designs.isDeducted(params.id)]);
  if (!design) throw data(null, { status: 404 });
  const geometry = designBeadGeometry({ beadSize: design.beadSize, beadShape: design.beadShape });
  const sizes = facets.sizes.includes(design.beadSize) ? facets.sizes : [design.beadSize, ...facets.sizes];
  return { design, geometry, sizes, deducted };
}

/** Intents: `settings` (designSettingsSchema), `duplicate` (`name`; redirects to the copy), `delete` (redirects to /designs). */
export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const form = await request.formData();
  const designs = inventory(getDb(), user.id).designs;
  try {
    switch (form.get("intent")) {
      case "settings": {
        const parsed = designSettingsSchema.safeParse(formObject(form));
        if (!parsed.success) return data({ error: "invalid" }, { status: 400 });
        await designs.updateSettings(params.id, parsed.data);
        return { ok: true };
      }
      case "duplicate": {
        const name = form.get("name");
        if (typeof name !== "string") return data({ error: "invalid" }, { status: 400 });
        const copy = await designs.duplicate(params.id, name);
        return redirect(`/designs/${copy.id}`);
      }
      case "delete":
        await designs.remove(params.id);
        return redirect("/designs");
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

const errorOf = (result: unknown) =>
  result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : null;

export default function Design({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const { design, geometry, sizes, deducted } = loaderData;
  const [search] = useSearchParams();
  const navigate = useNavigate();
  // `?probe=1` turns on the R7/R10/R11 measurements (`window.__designerProbe`), as in the prototype.
  // An effect, not render: it runs right after the first commit, before any pointer input can start a
  // stroke. (The canvas's first "load" redraw happens in a child layout effect, before this.)
  const probeOn = search.get("probe") === "1";
  useEffect(() => {
    if (probeOn) probe.enable();
  }, [probeOn]);

  const pickerFetcher = useFetcher<PickerBead[]>();
  const settingsFetcher = useFetcher<typeof action>({ key: "design-settings" });
  const actionFetcher = useFetcher<typeof action>({ key: "design-actions" });

  useFetcherError(settingsFetcher);
  useFetcherError(actionFetcher);

  // The search runs on every debounced keystroke; a ref keeps `onSearch` stable for the dialog's effect.
  const load = useRef(pickerFetcher.load);
  load.current = pickerFetcher.load;
  const onSearch = useCallback(({ q, size, showArchived }: PickerQuery) => {
    const query = new URLSearchParams({ q, size });
    if (showArchived) query.set("showArchived", "1");
    void load.current(`/designs/bead-picker?${query}`);
  }, []);
  const results = pickerFetcher.data;
  const picker = useMemo(() => ({ sizes, results: results ?? [], onSearch }), [sizes, results, onSearch]);

  const onSettings = useCallback((form: FormData) => void settingsFetcher.submit(form, { method: "post" }), [settingsFetcher.submit]);
  const onDuplicate = () =>
    void actionFetcher.submit(
      { intent: "duplicate", name: t("designs.list.copyName", { name: design.name }).slice(0, 120) },
      { method: "post" },
    );
  const onDelete = () => void actionFetcher.submit({ intent: "delete" }, { method: "post" });
  const onReload = () => void navigate(`/designs/${design.id}?reload=${Date.now()}`, { replace: true });

  return (
    <DesignEditor
      // A new key on "Reload" remounts the editor, so its reducer starts again from the reloaded design.
      key={`${design.id}:${search.get("reload") ?? ""}`}
      design={design}
      geometry={geometry}
      picker={picker}
      onSettings={onSettings}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
      deducted={deducted}
      onReload={onReload}
    />
  );
}

function useFetcherError(fetcher: { state: string; data?: unknown }) {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    const error = errorOf(fetcher.data);
    if (!error) return;
    // A copy can be refused by the cap on images too (its Reference image is copied), which is also a `limit`.
    toast.error(capMessage(t, i18n.language, fetcher.data) ?? t(designErrorKey(error)));
  }, [fetcher.state, fetcher.data, t, i18n.language]);
}
