import { ChevronRightIcon, InfoIcon, ShoppingCartIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { countParams, formatNumber } from "~/lib/format";
import type { AddShortfallsResult } from "~/server/inventory/shopping";

/**
 * The shopping-list button of the bead list (ticket #36): puts the design's Shortfalls on the shopping list through
 * `/designs/:id/shopping` and then says what happened: how many beads went on the list, and which colours did not and why
 * (a custom colour has no catalog bead to buy; a gram bead with no beads per gram has no amount to work out).
 * It is its own component, so the Deduction's buttons (ticket #34) sit beside it in the list's `actions` slot.
 * The answer stays short, because in the side column it shares the height with the list: one line, and the colours
 * that were not added behind a "Not added (n)" disclosure.
 */
export function ShoppingActions({ designId }: { designId: string }) {
  const { t, i18n } = useTranslation();
  const fetcher = useFetcher<AddShortfallsResult | { error: string }>({ key: `shopping-add-${designId}` });
  const busy = fetcher.state !== "idle";
  const result = fetcher.data && "added" in fetcher.data ? fetcher.data : null;
  const failed = fetcher.state === "idle" && fetcher.data != null && result === null;

  return (
    <div className="flex flex-col">
      <fetcher.Form method="post" action={`/designs/${designId}/shopping`}>
        <Button type="submit" variant="outline" className="tap-target w-full" disabled={busy}>
          <ShoppingCartIcon data-icon="inline-start" />
          {busy ? t("shoppingList.add.adding") : t("shoppingList.add.button")}
        </Button>
      </fetcher.Form>

      {/* Always in the page (a live region must exist before its text changes); the gap above it only once it has text. */}
      <div role="status" className="flex flex-col gap-1 text-sm not-empty:mt-2">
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
              <details className="group">
                <summary className="-mx-1 flex tap-target cursor-pointer list-none items-center gap-1 rounded-md px-1 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                  <ChevronRightIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
                  />
                  {t("shoppingList.add.notAdded")}
                  <span className="font-normal text-muted-foreground tabular-nums">
                    ({formatNumber(result.notAdded.length, i18n.language, 0)})
                  </span>
                </summary>
                <ul className="mt-1 flex max-h-32 flex-col gap-1.5 overflow-y-auto text-muted-foreground">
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
              </details>
            )}
          </>
        )}
      </div>
    </div>
  );
}
