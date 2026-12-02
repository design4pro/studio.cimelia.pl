import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Badge } from "~/components/ui/badge";
import { BeadSwatch } from "./bead-swatch";

/** For the item page (`routes/item.tsx`): "Catalog bead" chip with the bead's swatch, linking to `/catalog/:id`. */
export function CatalogBeadChip({
  bead,
}: {
  bead: { id: string; name: string; colorHex: string | null; imageKey: string | null; manufacturerCode: string | null };
}) {
  const { t } = useTranslation();
  return (
    <Badge variant="outline" className="h-7 gap-2 pr-2.5 pl-1" asChild>
      <Link to={`/catalog/${bead.id}`} title={bead.name}>
        <BeadSwatch hex={bead.colorHex} imageKey={bead.imageKey} size="xs" />
        {t("item.catalogBead")}
        {bead.manufacturerCode && <span className="text-muted-foreground tabular-nums">{bead.manufacturerCode}</span>}
      </Link>
    </Badge>
  );
}
