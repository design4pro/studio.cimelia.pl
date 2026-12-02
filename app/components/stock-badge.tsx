import { useTranslation } from "react-i18next";
import { Badge } from "~/components/ui/badge";
import type { Unit } from "~/lib/domain";
import { formatQuantity } from "~/lib/format";

export function StockBadge({ quantity, minQuantity, unit }: { quantity: number; minQuantity: number | null; unit: Unit }) {
  const { t, i18n } = useTranslation();
  const label = formatQuantity(quantity, unit, t(`enums.unit.${unit}`), i18n.language);
  if (quantity <= 0) return <Badge variant="destructive">{t("item.outOfStock")}</Badge>;
  if (minQuantity != null && quantity <= minQuantity)
    return (
      <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">
        {label} · {t("item.lowStock")}
      </Badge>
    );
  return <Badge variant="secondary">{label}</Badge>;
}
