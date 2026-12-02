import { CheckCircle2Icon, ExternalLinkIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ItemThumb } from "~/components/item-thumb";
import { PageHeader } from "~/components/page-header";
import { StockBadge } from "~/components/stock-badge";
import { Button } from "~/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "~/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { formatNumber } from "~/lib/format";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/low-stock";

export const meta: Route.MetaFunction = () => [{ title: "Low stock · Cimelia" }];

export async function loader({ context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const { items } = await inventory(getDb(), user.id).items.search({ lowStock: true, sort: "quantity", limit: 200, offset: 0 });
  return { items };
}

export default function LowStock({ loaderData }: Route.ComponentProps) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <PageHeader title={t("lowStock.title")} description={t("lowStock.description")} />
      {loaderData.items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CheckCircle2Icon />
            </EmptyMedia>
            <EmptyTitle>{t("lowStock.emptyTitle")}</EmptyTitle>
            <EmptyDescription>{t("lowStock.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12" />
                <TableHead>{t("item.fields.name")}</TableHead>
                <TableHead>{t("item.stock")}</TableHead>
                <TableHead className="text-right">{t("item.fields.minQuantity")}</TableHead>
                <TableHead className="text-right">{t("lowStock.toBuy")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loaderData.items.map((item) => {
                const min = item.minQuantity ?? 0;
                const toBuy = Math.max(0, min * 2 - item.quantity);
                const packs = item.packageSize ? Math.ceil(toBuy / item.packageSize) : null;
                const unit = t(`enums.unit.${item.unit}`);
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <ItemThumb imageKey={item.imageKey} alt="" className="size-9" />
                    </TableCell>
                    <TableCell className="font-medium">
                      <Link to={`/items/${item.id}`} className="hover:underline">
                        {item.name}
                      </Link>
                      <div className="text-xs font-normal text-muted-foreground">{item.manufacturerCode}</div>
                    </TableCell>
                    <TableCell>
                      <StockBadge quantity={item.quantity} minQuantity={item.minQuantity} unit={item.unit} />
                    </TableCell>
                    <TableCell className="text-right">
                      {formatNumber(min, i18n.language)} {unit}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {formatNumber(toBuy, i18n.language)} {unit}
                      {packs != null && <span className="text-muted-foreground"> ({packs}×)</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {item.sourceUrl && (
                        <Button variant="ghost" size="icon-sm" asChild>
                          <a href={item.sourceUrl} target="_blank" rel="noreferrer noopener" aria-label={t("item.openSource")}>
                            <ExternalLinkIcon />
                          </a>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
