import { ChevronRightIcon, InfoIcon, ShoppingCartIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import type { BeadUnit } from "~/lib/domain";
import { countParams, formatNumber, formatQuantity } from "~/lib/format";
import type { AddShortfallsResult } from "~/server/inventory/shopping";

/**
 * The shopping-list button of the bead list (ticket #36): puts the design's Shortfalls on the shopping list through
 * `/designs/:id/shopping` and then says what happened: how many beads went on the list, and which colours did not and why
 * (a custom colour has no catalog bead to buy; a gram bead with no beads per gram has no amount to work out), and which
 * rows had the old amount replaced because the unit changed.
 * It is its own component, so the Deduction's buttons (ticket #34) sit beside it in the list's `actions` slot.
 * The answer stays short, because in the side column it shares the height with the list: one line, and the colours
 * that were not added, or replaced, behind a disclosure each.
 */
export function ShoppingActions({ designId }: { designId: string }) {
  const { t, i18n } = useTranslation();
  const fetcher = useFetcher<AddShortfallsResult | { error: string }>({ key: `shopping-add-${designId}` });
  const busy = fetcher.state !== "idle";
  const result = fetcher.data && "added" in fetcher.data ? fetcher.data : null;
  const failed = fetcher.state === "idle" && fetcher.data != null && result === null;
  const unitLabel = (unit: BeadUnit) => t(`enums.unit.${unit}`);

  return (
    <div className="flex flex-col">
      {/* The route only takes `application/json` (the cross-site guard), so the button sends `{}`, not a form. */}
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={() => fetcher.submit({}, { method: "post", action: `/designs/${designId}/shopping`, encType: "application/json" })}
      >
        <ShoppingCartIcon data-icon="inline-start" />
        {busy ? t("shoppingList.add.adding") : t("shoppingList.add.button")}
      </Button>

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
              <Disclosure title={t("shoppingList.add.notAdded")} count={result.notAdded.length}>
                {result.notAdded.map((row) => (
                  <Note key={`${row.code ?? ""}:${row.label}`} label={row.label} code={row.code}>
                    {t(`shoppingList.add.reason.${row.reason}`)}
                  </Note>
                ))}
              </Disclosure>
            )}
            {result.replaced.length > 0 && (
              <Disclosure title={t("shoppingList.add.replaced")} count={result.replaced.length}>
                {result.replaced.map((row) => (
                  <Note key={row.beadId} label={row.label} code={row.code}>
                    {t("shoppingList.add.replacedNote", {
                      was: formatQuantity(row.was.quantity, row.was.unit, unitLabel(row.was.unit), i18n.language),
                      now: formatQuantity(row.now.quantity, row.now.unit, unitLabel(row.now.unit), i18n.language),
                    })}
                  </Note>
                ))}
              </Disclosure>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** A closed list under the answer: its title and how many rows, so a long list takes one line until it is opened. */
function Disclosure({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const { i18n } = useTranslation();
  return (
    <details className="group">
      <summary className="-mx-1 flex tap-target cursor-pointer list-none items-center gap-1 rounded-md px-1 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
        {title}
        <span className="font-normal text-muted-foreground tabular-nums">({formatNumber(count, i18n.language, 0)})</span>
      </summary>
      <ul className="mt-1 flex max-h-32 flex-col gap-1.5 overflow-y-auto text-muted-foreground">{children}</ul>
    </details>
  );
}

function Note({ label, code, children }: { label: string; code: string | null; children: ReactNode }) {
  return (
    <li className="flex items-start gap-1.5">
      <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span>
        <span className="font-medium text-foreground">{label}</span>
        {code && <span className="font-mono text-xs"> {code}</span>}
        {": "}
        {children}
      </span>
    </li>
  );
}
