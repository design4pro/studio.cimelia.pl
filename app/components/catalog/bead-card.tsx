import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { cn } from "~/lib/utils";
import { AddToStockButton, AddToStockToast, BeadStockBadge } from "./bead-stock";
import { BeadSwatch } from "./bead-swatch";
import type { BeadListItem } from "./types";

/**
 * Catalog grid card, read like a paint chip: colour first, then code, name, size and finish.
 * The whole card opens the bead (stretched link); the stock badge and "Add to stock" sit above that link.
 */
export function BeadCard({ bead, addToStockAction }: { bead: BeadListItem; addToStockAction?: string }) {
  const { t } = useTranslation();
  const archived = bead.archivedAt != null;
  const detail = [bead.sizeLabel, bead.finish && t(`enums.finish.${bead.finish}`)].filter(Boolean).join(" · ");
  return (
    <Card
      className={cn(
        "relative h-full gap-0 py-0 transition-[box-shadow,background-color] has-[[data-card-link]:hover]:ring-foreground/25",
        archived && "bg-muted/50",
      )}
    >
      <div className="relative">
        <BeadSwatch
          hex={bead.colorHex}
          imageKey={bead.imageKey}
          className={cn("aspect-[4/3] rounded-none", archived && "opacity-45 saturate-50")}
        />
        {archived && (
          <Badge variant="outline" className="absolute top-2 left-2 bg-background/90">
            {t("catalog.archivedBadge")}
          </Badge>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-col gap-0.5">
          {bead.manufacturerCode && (
            <span className="truncate text-xs font-medium tracking-wide text-muted-foreground tabular-nums">
              {bead.manufacturerCode}
            </span>
          )}
          <Link
            to={`/catalog/${bead.id}`}
            data-card-link
            className="line-clamp-2 text-sm leading-snug font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {bead.name}
          </Link>
          {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
        </div>
        <div className="relative z-10 mt-auto flex">
          <AddToStockToast beadId={bead.id} />
          {bead.stock ? (
            <BeadStockBadge stock={bead.stock} link />
          ) : (
            <AddToStockButton beadId={bead.id} action={addToStockAction} className="w-full" />
          )}
        </div>
      </div>
    </Card>
  );
}
