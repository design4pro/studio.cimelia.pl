import { PackagePlusIcon } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher, useNavigate } from "react-router";
import { toast } from "sonner";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";
import { formatQuantity } from "~/lib/format";
import { cn } from "~/lib/utils";
import type { AddToStockResult, BeadStockView } from "./types";

/** Stock state of a catalog bead's linked item. Same colours as `StockBadge`, driven by `lowStock` instead of `minQuantity`. */
export function BeadStockBadge({ stock, link = false, className }: { stock: BeadStockView; link?: boolean; className?: string }) {
  const { t, i18n } = useTranslation();
  const label = formatQuantity(stock.quantity, stock.unit, t(`enums.unit.${stock.unit}`), i18n.language);
  const variant = stock.quantity <= 0 ? "destructive" : stock.lowStock ? "outline" : "secondary";
  const text =
    stock.quantity <= 0 ? t("item.outOfStock") : stock.lowStock ? `${label} · ${t("item.lowStock")}` : label;
  const badge = (
    <Badge
      variant={variant}
      className={cn(
        "tabular-nums",
        stock.lowStock && stock.quantity > 0 && "border-amber-500/50 text-amber-700 dark:text-amber-400",
        !link && className,
      )}
    >
      {text}
    </Badge>
  );
  if (!link) return badge;
  // The link wraps the badge so it can grow to a 44 px hit area on touch without stretching the badge itself.
  return (
    <Link
      to={`/items/${stock.itemId}`}
      aria-label={`${t("catalog.actions.openItem")}: ${text}`}
      className={cn(
        "tap-target inline-flex items-center rounded-md outline-none hover:[&>[data-slot=badge]]:bg-secondary/70 focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      {badge}
    </Link>
  );
}

const addToStockKey = (beadId: string) => `add-to-stock-${beadId}`;

/**
 * Results that already got their toast. Module-level, not a ref: the grid card and the table row each
 * mount their own `AddToStockToast` for the same fetcher, so switching views would toast the result again.
 * Browser-only in practice: it is written in an effect, which never runs during SSR.
 */
const toastedResults = new WeakSet<AddToStockResult>();

/**
 * Toast for the "Add to stock" result of one bead, with an "Open item" link. Render it in something that
 * outlives `AddToStockButton` (the card, the table row, the stock panel): after revalidation the button is
 * replaced by the stock badge, so a toast fired from the button would unmount before it shows. It reads the
 * same keyed fetcher, which keeps the fetcher and its data alive while this stays mounted. Renders nothing.
 */
export function AddToStockToast({ beadId }: { beadId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fetcher = useFetcher<AddToStockResult>({ key: addToStockKey(beadId) });

  useEffect(() => {
    const result = fetcher.data;
    if (!result || fetcher.state !== "idle" || toastedResults.has(result)) return;
    toastedResults.add(result);
    if ("error" in result) {
      toast.error(t("item.errors.invalid"));
      return;
    }
    const { itemId, created } = result;
    toast.success(created ? t("catalog.actions.addedToStock") : t("catalog.actions.alreadyInStock"), {
      action: { label: t("catalog.actions.openItem"), onClick: () => navigate(`/items/${itemId}`) },
    });
  }, [fetcher.data, fetcher.state, navigate, t]);

  return null;
}

/**
 * One-click "Add to stock". Posts `intent=addToStock&id=<beadId>` to `action` with a keyed fetcher,
 * so the page stays put. The parent renders `AddToStockToast` for the result, because after revalidation
 * it shows `BeadStockBadge` instead of this button.
 */
export function AddToStockButton({
  beadId,
  action,
  variant = "outline",
  className,
}: {
  beadId: string;
  /** Route that handles the intent. Defaults to the current route. */
  action?: string;
  variant?: "outline" | "default" | "secondary";
  className?: string;
}) {
  const { t } = useTranslation();
  const fetcher = useFetcher<AddToStockResult>({ key: addToStockKey(beadId) });
  const busy = fetcher.state !== "idle";

  return (
    <fetcher.Form method="post" action={action} className={className}>
      <input type="hidden" name="intent" value="addToStock" />
      <input type="hidden" name="id" value={beadId} />
      <Button type="submit" variant={variant} size="sm" disabled={busy} aria-busy={busy} className="tap-target w-full">
        {busy ? <Spinner data-icon="inline-start" /> : <PackagePlusIcon data-icon="inline-start" />}
        {t("catalog.actions.addToStock")}
      </Button>
    </fetcher.Form>
  );
}
