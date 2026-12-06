import { InfoIcon, ShoppingCartIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { countParams } from "~/lib/format";
import type { AddShortfallsResult } from "~/server/inventory/shopping";

/**
 * The shopping-list button of the bead list (ticket #36): puts the design's Shortfalls on the shopping list through
 * `/designs/:id/shopping` and then says what happened: how many beads went on the list, and which colours did not and why
 * (a custom colour has no catalog bead to buy; a gram bead with no beads per gram has no amount to work out).
 * It is its own component, so the Deduction's buttons (ticket #34) sit beside it in the list's `actions` slot.
 */
export function ShoppingActions({ designId }: { designId: string }) {
  const { t, i18n } = useTranslation();
  const fetcher = useFetcher<AddShortfallsResult | { error: string }>({ key: `shopping-add-${designId}` });
  const busy = fetcher.state !== "idle";
  const result = fetcher.data && "added" in fetcher.data ? fetcher.data : null;
  const failed = fetcher.state === "idle" && fetcher.data != null && result === null;

  return (
    <div className="flex flex-col gap-2">
      <fetcher.Form method="post" action={`/designs/${designId}/shopping`}>
        <Button type="submit" variant="outline" className="tap-target w-full" disabled={busy}>
          <ShoppingCartIcon data-icon="inline-start" />
          {busy ? t("shoppingList.add.adding") : t("shoppingList.add.button")}
        </Button>
      </fetcher.Form>

      <div role="status" className="flex flex-col gap-2 text-sm">
        {failed && <p className="text-destructive">{t("shoppingList.add.failed")}</p>}
        {result && (
          <>
            <p>
              {result.added.length > 0
                ? t("shoppingList.add.added", countParams(result.added.length, i18n.language))
                : result.notAdded.length > 0
                  ? t("shoppingList.add.noneAdded")
                  : t("shoppingList.add.nothingShort")}
              {result.added.length > 0 && (
                <>
                  {" "}
                  <Link to="/shopping-list" className="underline underline-offset-2">
                    {t("shoppingList.add.open")}
                  </Link>
                </>
              )}
            </p>
            {result.notAdded.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="font-medium">{t("shoppingList.add.notAdded")}</p>
                <ul className="flex max-h-32 flex-col gap-1.5 overflow-y-auto text-muted-foreground">
                  {result.notAdded.map((row) => (
                    <li key={`${row.code ?? ""}:${row.label}`} className="flex items-start gap-1.5">
                      <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        <span className="font-medium text-foreground">{row.label}</span>
                        {row.code && <span className="font-mono text-xs"> {row.code}</span>}
                        {": "}
                        {t(`shoppingList.add.reason.${row.reason}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
