import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge } from "~/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { cn } from "~/lib/utils";
import { AddToStockButton, AddToStockToast, BeadStockBadge } from "./bead-stock";
import { BeadSwatch } from "./bead-swatch";
import { dimensionsText, geometryValue } from "./format";
import type { BeadListItem } from "./types";

/**
 * Catalog table. The first column (swatch + name) sticks to the left edge,
 * so on a phone the table scrolls sideways and the bead stays identifiable.
 */
export function BeadTable({ beads, addToStockAction }: { beads: BeadListItem[]; addToStockAction?: string }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const sticky =
    "sticky left-0 z-10 bg-background shadow-[1px_0_0_var(--color-border)] [tr:hover_&]:bg-[color-mix(in_oklch,var(--color-muted)_50%,var(--color-background))]";
  return (
    <div className="rounded-md border">
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead className={cn(sticky, "min-w-40 sm:min-w-52")}>{t("catalog.columns.name")}</TableHead>
            <TableHead>{t("catalog.columns.code")}</TableHead>
            <TableHead>{t("catalog.columns.brand")}</TableHead>
            <TableHead>{t("catalog.columns.size")}</TableHead>
            <TableHead>{t("catalog.columns.finish")}</TableHead>
            <TableHead className="text-right">{t("catalog.columns.dimensions")}</TableHead>
            <TableHead className="text-right">{t("catalog.columns.beadsPerGram")}</TableHead>
            <TableHead className="text-right">{t("catalog.columns.stock")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {beads.map((bead) => {
            const archived = bead.archivedAt != null;
            return (
              <TableRow key={bead.id} className={cn(archived && "text-muted-foreground")}>
                <TableCell className={cn(sticky, "max-w-44 whitespace-normal sm:max-w-72")}>
                  <div className="flex items-center gap-3">
                    <BeadSwatch
                      hex={bead.colorHex}
                      imageKey={bead.imageKey}
                      size="sm"
                      className={cn(archived && "opacity-45 saturate-50")}
                    />
                    <div className="flex min-w-0 flex-col">
                      <Link to={`/catalog/${bead.id}`} className="line-clamp-2 leading-snug font-medium hover:underline sm:line-clamp-1">
                        {bead.name}
                      </Link>
                      {archived && (
                        <Badge variant="outline" className="mt-0.5">
                          {t("catalog.archivedBadge")}
                        </Badge>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="font-medium">{bead.manufacturerCode}</TableCell>
                <TableCell>{bead.brand}</TableCell>
                <TableCell>{bead.sizeLabel}</TableCell>
                <TableCell>{bead.finish && t(`enums.finish.${bead.finish}`)}</TableCell>
                <TableCell className="text-right">{dimensionsText(bead.geometry, locale)}</TableCell>
                <TableCell className="text-right">{geometryValue(bead.geometry, "beadsPerGram", locale)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end">
                    <AddToStockToast beadId={bead.id} />
                    {bead.stock ? (
                      <BeadStockBadge stock={bead.stock} link />
                    ) : (
                      <AddToStockButton beadId={bead.id} action={addToStockAction} />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
