import { ArchiveIcon, ArchiveRestoreIcon, ExternalLinkIcon, ImageUpIcon, PackagePlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { data, Form, useFetcher, useSearchParams } from "react-router";
import { toast } from "sonner";
import { AdjustStockDialog } from "~/components/adjust-stock-dialog";
import { CatalogBeadChip } from "~/components/catalog/catalog-bead-chip";
import { ItemForm, refErrors } from "~/components/item-form";
import { ItemThumb } from "~/components/item-thumb";
import { StockBadge } from "~/components/stock-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader } from "~/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "~/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { MOVEMENT_REASONS } from "~/lib/domain";
import { useFormatDate } from "~/hooks/use-format-date";
import { formatNumber, formObject, formatPrice } from "~/lib/format";
import { isImageTooLarge, MAX_IMAGE_MB } from "~/lib/images";
import { adjustStockSchema, itemUpdateSchema } from "~/lib/schemas";
import { IMAGE_BODY_LIMIT } from "~/server/body-limit";
import { getDb } from "~/server/db/client";
import { deleteImage, ImageError, MAX_IMAGE_BYTES, storeImage } from "~/server/images";
import { inventory, InventoryError } from "~/server/inventory";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/item";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.item.name ?? ""} · Cimelia` }];

export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const item = await inv.items.get(params.id);
  if (!item) throw data(null, { status: 404 });
  const [history, categories, locations, linkedBead] = await Promise.all([
    inv.items.movements(item.id, 100),
    inv.categories.list(),
    inv.locations.list(),
    item.beadId ? inv.beads.get(item.beadId) : null,
  ]);
  const bead = linkedBead
    ? {
        id: linkedBead.id,
        name: linkedBead.name,
        colorHex: linkedBead.colorHex,
        imageKey: linkedBead.imageKey,
        manufacturerCode: linkedBead.manufacturerCode,
      }
    : null;
  return { item, history, categories, locations, bead };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  // Backstop: workers/app.ts already answers 413 before React Router runs (~/server/body-limit).
  // If a request reaches the action anyway, refuse before buffering (400, pinned by test/images.test.ts).
  if (Number(request.headers.get("content-length")) > IMAGE_BODY_LIMIT) {
    return data({ error: "invalid" }, { status: 400 });
  }
  const form = await request.formData();
  const intent = form.get("intent");
  try {
    switch (intent) {
      case "adjust": {
        const amount = Number(String(form.get("amount") ?? "").replace(",", "."));
        const sign = form.get("direction") === "remove" ? -1 : 1;
        const parsed = adjustStockSchema.safeParse({
          delta: Number.isFinite(amount) ? sign * Math.abs(amount) : NaN,
          reason: form.get("reason"),
          note: form.get("note"),
        });
        if (!parsed.success || !MOVEMENT_REASONS.includes(parsed.data.reason)) return data({ error: "invalid" }, { status: 400 });
        await inv.items.adjustStock(params.id, parsed.data);
        return { ok: true, toast: "saved" };
      }
      case "update": {
        const values = formObject(form);
        const parsed = itemUpdateSchema.safeParse(values);
        if (!parsed.success) return data({ errors: parsed.error.flatten().fieldErrors, values }, { status: 400 });
        try {
          await inv.items.update(params.id, parsed.data);
        } catch (e) {
          if (e instanceof InventoryError && e.code === "invalid") {
            // Drop a rejected photo key so the form doesn't send it again.
            const { imageKey: _rejected, ...rest } = values;
            return data({ errors: refErrors(e.field), values: e.field === "imageKey" ? rest : values }, { status: 400 });
          }
          throw e;
        }
        return { ok: true, toast: "saved" };
      }
      case "archive":
      case "unarchive":
        await inv.items.setArchived(params.id, intent === "archive");
        return { ok: true, toast: "saved" };
      case "image": {
        const file = form.get("image");
        if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMAGE_BYTES) return data({ error: "invalid" }, { status: 400 });
        const existing = await inv.items.get(params.id);
        if (!existing) throw new InventoryError("not_found", "Item not found");
        const key = await storeImage(user.id, await file.arrayBuffer());
        await inv.items.update(params.id, { imageKey: key });
        await deleteImage(user.id, existing.imageKey);
        return { ok: true, toast: "saved" };
      }
      case "removeImage": {
        const existing = await inv.items.get(params.id);
        if (!existing) throw new InventoryError("not_found", "Item not found");
        await inv.items.update(params.id, { imageKey: null });
        await deleteImage(user.id, existing.imageKey);
        return { ok: true, toast: "saved" };
      }
      default:
        return data({ error: "invalid" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof InventoryError) return data({ error: e.code }, { status: e.code === "not_found" ? 404 : 400 });
    if (e instanceof ImageError) return data({ error: "invalid" }, { status: 400 });
    throw e;
  }
}

export default function ItemPage({ loaderData, actionData }: Route.ComponentProps) {
  const { t, i18n } = useTranslation();
  const { item, history, categories, locations, bead } = loaderData;
  const formatDate = useFormatDate();
  const [params, setParams] = useSearchParams();
  const imageFetcher = useFetcher();
  const fileRef = useRef<HTMLInputElement>(null);
  const locale = i18n.language;
  const unitLabel = t(`enums.unit.${item.unit}`);

  const announced = useRef(false);
  useEffect(() => {
    if ((params.get("created") || params.get("added")) && !announced.current) {
      announced.current = true;
      toast.success(t("item.saved"));
      setParams({}, { replace: true });
    }
  }, [params, setParams, t]);
  useEffect(() => {
    if (actionData && "toast" in actionData) toast.success(t("item.saved"));
    if (actionData && "error" in actionData && actionData.error) toast.error(t(`item.errors.${actionData.error}` as "item.errors.invalid"));
  }, [actionData, t]);
  // Photo upload and removal go through imageFetcher, whose result actionData never sees.
  const imageResult = imageFetcher.data as { error?: string } | undefined;
  useEffect(() => {
    if (imageResult?.error) toast.error(t(`item.errors.${imageResult.error}` as "item.errors.invalid"));
  }, [imageResult, t]);

  const facts = [
    [t("item.fields.manufacturerCode"), item.manufacturerCode],
    [
      t("item.fields.sizeLabel"),
      [item.sizeLabel, item.sizeMm != null && `${formatNumber(item.sizeMm, locale)} mm`].filter(Boolean).join(" · "),
    ],
    [t("item.fields.holeMm"), item.holeMm != null ? `${formatNumber(item.holeMm, locale)} mm` : null],
    [t("item.fields.shape"), item.shape && t(`enums.shape.${item.shape}`)],
    [t("item.fields.finish"), item.finish && t(`enums.finish.${item.finish}`)],
    [t("item.fields.colorName"), item.colorName],
    [
      t("item.fields.price"),
      item.price != null
        ? t("item.perPackage", {
            price: formatPrice(item.price, item.currency, locale),
            size: formatNumber(item.packageSize ?? 1, locale),
            unit: unitLabel,
          })
        : null,
    ],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <>
      <div className="flex flex-col gap-6 md:flex-row">
        <div className="flex w-full flex-col gap-2 md:w-56">
          <ItemThumb imageKey={item.imageKey} alt={item.name} className="w-full" />
          <imageFetcher.Form method="post" encType="multipart/form-data" className="flex gap-2">
            <input type="hidden" name="intent" value="image" />
            <input
              ref={fileRef}
              type="file"
              name="image"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              className="hidden"
              onChange={(e) => {
                const input = e.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                // The Worker refuses an oversize body outright, so stop it here with a message instead.
                if (isImageTooLarge(file)) {
                  toast.error(t("item.errors.imageTooLarge", { mb: MAX_IMAGE_MB }));
                  input.value = "";
                  return;
                }
                imageFetcher.submit(input.form);
              }}
            />
            <Button type="button" variant="outline" size="sm" className="flex-1" onClick={() => fileRef.current?.click()}>
              <ImageUpIcon data-icon="inline-start" />
              {t("item.uploadImage")}
            </Button>
            {item.imageKey && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("item.removeImage")}
                onClick={() => imageFetcher.submit({ intent: "removeImage" }, { method: "post" })}
              >
                <Trash2Icon />
              </Button>
            )}
          </imageFetcher.Form>
        </div>
        <div className="flex flex-1 flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{item.name}</h1>
              <div className="flex flex-wrap items-center gap-2">
                <StockBadge quantity={item.quantity} minQuantity={item.minQuantity} unit={item.unit} />
                {item.archivedAt && <Badge variant="outline">{t("item.archived")}</Badge>}
                {bead && <CatalogBeadChip bead={bead} />}
                {item.tags.map((tag) => (
                  <Badge key={tag} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <AdjustStockDialog itemName={item.name} unit={item.unit} packageSize={item.packageSize}>
                <Button>
                  <PackagePlusIcon data-icon="inline-start" />
                  {t("item.adjust")}
                </Button>
              </AdjustStockDialog>
              {item.sourceUrl && (
                <Button variant="outline" asChild>
                  <a href={item.sourceUrl} target="_blank" rel="noreferrer noopener">
                    <ExternalLinkIcon data-icon="inline-start" />
                    {t("item.openSource")}
                  </a>
                </Button>
              )}
              {item.archivedAt ? (
                <Form method="post">
                  <Button type="submit" name="intent" value="unarchive" variant="outline">
                    <ArchiveRestoreIcon data-icon="inline-start" />
                    {t("item.unarchive")}
                  </Button>
                </Form>
              ) : (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline">
                      <ArchiveIcon data-icon="inline-start" />
                      {t("item.archive")}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t("item.archiveConfirmTitle")}</AlertDialogTitle>
                      <AlertDialogDescription>{t("item.archiveConfirmDescription")}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel className="tap-target">{t("item.cancel")}</AlertDialogCancel>
                      {/* `contents`: the button, not the form, is the footer's flex item, so it spans the width on a phone like Cancel. */}
                      <Form method="post" className="contents">
                        <AlertDialogAction type="submit" name="intent" value="archive" className="tap-target">
                          {t("item.archive")}
                        </AlertDialogAction>
                      </Form>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
          <Card>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {facts.map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>

      <Tabs defaultValue="history">
        <TabsList>
          <TabsTrigger value="history">{t("item.history")}</TabsTrigger>
          <TabsTrigger value="edit">{t("item.edit")}</TabsTrigger>
        </TabsList>
        <TabsContent value="history">
          {history.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyDescription>{t("item.noHistory")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("item.reason")}</TableHead>
                    <TableHead className="text-right">{t("item.delta")}</TableHead>
                    <TableHead className="text-right">{t("item.stock")}</TableHead>
                    <TableHead>{t("item.note")}</TableHead>
                    <TableHead className="text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>{t(`enums.reason.${m.reason}`)}</TableCell>
                      <TableCell
                        className={m.delta > 0 ? "text-right text-emerald-600 dark:text-emerald-400" : "text-right text-destructive"}
                      >
                        {m.delta > 0 ? "+" : ""}
                        {formatNumber(m.delta, locale)} {unitLabel}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatNumber(m.quantityAfter, locale)} {unitLabel}
                      </TableCell>
                      <TableCell className="max-w-64 truncate text-muted-foreground">{m.note}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{formatDate(m.occurredAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
        <TabsContent value="edit">
          <ItemForm
            key={item.updatedAt.toString()}
            values={actionData && "values" in actionData ? actionData.values : { ...item, tags: item.tags }}
            errors={actionData && "errors" in actionData ? actionData.errors : undefined}
            categories={categories}
            locations={locations}
            showQuantity={false}
            cancelHref={`/items/${item.id}`}
            intent="update"
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
