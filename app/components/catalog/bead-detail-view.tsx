import { ArchiveIcon, ArchiveRestoreIcon, ArrowLeftIcon, ExternalLinkIcon, Grid3x3Icon, Trash2Icon } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Form, Link } from "react-router";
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
import { Alert, AlertAction, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { BeadForm } from "./bead-form";
import { BeadSwatch } from "./bead-swatch";
import { ColorPanel } from "./color-panel";
import { beadLineage } from "./format";
import { GeometryPanel } from "./geometry-panel";
import { PhotoPanel } from "./photo-panel";
import { StockPanel } from "./stock-panel";
import type { BeadDetail, ColorSampler, LinkCandidate } from "./types";

export type BeadDetailViewProps = {
  bead: BeadDetail;
  /** `isHeavyFinish(bead.finish)`. */
  heavyFinish: boolean;
  /** The user's designs that use this bead (`beads.usage`). While any does, Delete offers Archive instead. */
  usage?: { count: number; names: string[] };
  sampler: ColorSampler;
  /** `?sample=1` is in the URL. */
  autoSample?: boolean;
  linkCandidates: LinkCandidate[];
  onSearchCandidates?: (q: string) => void;
  candidatesLoading?: boolean;
  /** `update` intent result, to re-show the form with errors. */
  formValues?: Record<string, string>;
  formErrors?: Record<string, string[] | undefined>;
};

/**
 * `/catalog/:id`. Left column: colour, photo, stock. Right column: dimensions, then the details form.
 * One column below `md`, colour first.
 * Intents posted to this route: update, color, geometry, image, removeImage, addToStock, linkItem, unlinkItem,
 * archive, unarchive, delete.
 */
export function BeadDetailView({
  bead,
  heavyFinish,
  usage,
  sampler,
  autoSample,
  linkCandidates,
  onSearchCandidates,
  candidatesLoading,
  formValues,
  formErrors,
}: BeadDetailViewProps) {
  const { t } = useTranslation();
  const usageListId = useId();
  const archived = bead.archivedAt != null;
  const lineage = [beadLineage(bead), bead.manufacturerCode].filter(Boolean).join(" · ");

  return (
    <>
      <div className="flex flex-col gap-3">
        <Button variant="link" size="sm" className="w-fit px-0 text-muted-foreground" asChild>
          <Link to="/catalog">
            <ArrowLeftIcon data-icon="inline-start" />
            {t("catalog.title")}
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <BeadSwatch hex={bead.colorHex} imageKey={bead.imageKey} size="md" />
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">{bead.name}</h1>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
                {lineage && <span>{lineage}</span>}
                {archived && <Badge variant="outline">{t("catalog.archivedBadge")}</Badge>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {bead.sourceUrl && (
              <Button variant="outline" className="tap-target" asChild>
                <a href={bead.sourceUrl} target="_blank" rel="noreferrer noopener">
                  <ExternalLinkIcon data-icon="inline-start" />
                  {t("catalog.actions.openSource")}
                </a>
              </Button>
            )}
            {!archived && (
              <Form method="post">
                <Button type="submit" name="intent" value="archive" variant="outline" className="tap-target">
                  <ArchiveIcon data-icon="inline-start" />
                  {t("catalog.actions.archive")}
                </Button>
              </Form>
            )}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" className="tap-target">
                  <Trash2Icon data-icon="inline-start" />
                  {t("catalog.actions.delete")}
                </Button>
              </AlertDialogTrigger>
              {usage && usage.count > 0 ? (
                // A design uses the bead, so the server refuses delete (in_use, 409): offer Archive instead.
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("catalog.actions.inUseTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t(archived ? "catalog.actions.inUseArchivedDescription" : "catalog.actions.inUseDescription", {
                        name: bead.name,
                        count: usage.count,
                      })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <div className="flex flex-col gap-1.5">
                    <p id={usageListId} className="text-xs font-medium text-muted-foreground">
                      {t("catalog.actions.inUseDesigns")}
                    </p>
                    <ul aria-labelledby={usageListId} className="flex flex-col divide-y rounded-lg border text-sm">
                      {usage.names.map((name, i) => (
                        <li key={i} className="flex min-w-0 items-center gap-2 px-3 py-2">
                          <Grid3x3Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">{name}</span>
                        </li>
                      ))}
                      {usage.count > usage.names.length && (
                        <li className="px-3 py-1.5 text-muted-foreground">
                          {t("catalog.actions.inUseMore", { count: usage.count - usage.names.length })}
                        </li>
                      )}
                    </ul>
                  </div>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="tap-target">{t("item.cancel")}</AlertDialogCancel>
                    {!archived && (
                      // `contents`: the button, not the form, is the footer's flex item, so it spans the width on a phone like Cancel.
                      <Form method="post" className="contents">
                        <AlertDialogAction type="submit" name="intent" value="archive" className="tap-target">
                          <ArchiveIcon data-icon="inline-start" />
                          {t("catalog.actions.archive")}
                        </AlertDialogAction>
                      </Form>
                    )}
                  </AlertDialogFooter>
                </AlertDialogContent>
              ) : (
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("catalog.actions.deleteConfirm", { name: bead.name })}</AlertDialogTitle>
                    <AlertDialogDescription>{t("catalog.actions.deleteDescription")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="tap-target">{t("item.cancel")}</AlertDialogCancel>
                    <Form method="post" className="contents">
                      <AlertDialogAction type="submit" name="intent" value="delete" variant="destructive" className="tap-target">
                        {t("catalog.actions.delete")}
                      </AlertDialogAction>
                    </Form>
                  </AlertDialogFooter>
                </AlertDialogContent>
              )}
            </AlertDialog>
          </div>
        </div>
      </div>

      {archived && (
        <Alert>
          <ArchiveIcon />
          <AlertTitle>{t("catalog.actions.archivedNotice")}</AlertTitle>
          <AlertAction>
            <Form method="post">
              <Button type="submit" name="intent" value="unarchive" size="sm" className="tap-target">
                <ArchiveRestoreIcon data-icon="inline-start" />
                {t("catalog.actions.unarchive")}
              </Button>
            </Form>
          </AlertAction>
        </Alert>
      )}

      <div className="grid items-start gap-6 md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <ColorPanel
            key={`${bead.colorHex}-${bead.colorSource}`}
            hex={bead.colorHex}
            source={bead.colorSource}
            imageKey={bead.imageKey}
            beadName={bead.name}
            sampler={sampler}
            autoSample={autoSample}
          />
          <PhotoPanel imageKey={bead.imageKey} alt={bead.name} />
          <StockPanel
            beadId={bead.id}
            stock={bead.stock}
            packageSize={bead.packageSize}
            unit={bead.unit}
            linkCandidates={linkCandidates}
            onSearchCandidates={onSearchCandidates}
            candidatesLoading={candidatesLoading}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <GeometryPanel key={JSON.stringify(bead.geometry)} geometry={bead.geometry} heavyFinish={heavyFinish} />
          <BeadForm values={formValues ?? bead} errors={formErrors} intent="update" />
        </div>
      </div>
    </>
  );
}
