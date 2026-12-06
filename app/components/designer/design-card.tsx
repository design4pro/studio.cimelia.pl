import { CopyIcon, EllipsisIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useFormatDate } from "~/hooks/use-format-date";
import { formatNumber } from "~/lib/format";
import { designBeadKey } from "~/lib/beading/sizing";
import { stitchRules } from "~/lib/beading/stitches";
import { toDesignStitch } from "~/lib/domain";
import { DesignPreview } from "./design-preview";
import type { DesignListItem } from "./types";

/**
 * One design on `/designs`: the bracelet preview first, then name, stitch and beads, size, and when it was edited.
 * The whole card opens the editor (stretched link); the menu sits above that link.
 * `onDuplicate` / `onDelete` are where the route posts `intent=duplicate` / `intent=delete` (plan §3.12).
 */
export function DesignCard({
  design,
  onDuplicate,
  onDelete,
}: {
  design: DesignListItem;
  onDuplicate: (design: DesignListItem) => void;
  onDelete: (design: DesignListItem) => void;
}) {
  const { t, i18n } = useTranslation();
  const formatDate = useFormatDate();
  const [confirm, setConfirm] = useState(false);
  const href = `/designs/${design.id}`;
  const beadKey = designBeadKey(design.beadSize, design.beadShape);
  const bead = beadKey ? t(`designs.bead.${beadKey}`) : design.beadSize;
  const stitch = toDesignStitch(design.stitch);
  // Rows as a beader counts them (peyote: 2 per grid row); null for a strand, which shows no size.
  const rules = stitchRules(stitch, design.cols, design.rows);
  const chartRows = rules.kind === "grid" ? rules.chartRowCount : null;
  const length = formatNumber(design.finishedLengthMm / 10, i18n.language, 1);

  return (
    <Card className="relative h-full gap-0 overflow-hidden py-0 transition-shadow has-[[data-card-link]:hover]:ring-foreground/25">
      <div className="flex aspect-[2/1] items-center justify-center bg-canvas p-4">
        <DesignPreview preview={design.preview} stitch={stitch} round={design.beadShape === "round"} />
      </div>
      <div className="flex flex-1 items-start gap-2 p-3 pr-1.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Link
            to={href}
            data-card-link
            className="line-clamp-2 text-sm leading-snug font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {design.name}
          </Link>
          <span className="truncate text-xs text-muted-foreground">
            {t(`designs.stitch.${stitch}`)} · {bead}
          </span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {chartRows != null && <>{t("designs.list.size", { cols: design.cols, rows: chartRows })} · </>}
            {t("designs.list.length", { length })}
          </span>
          <span className="mt-1.5 truncate text-xs text-muted-foreground">
            {t("designs.list.updated", { date: formatDate(design.updatedAt, false) })}
          </span>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="tap-target relative z-10 shrink-0"
              aria-label={`${t("designs.list.actions")}: ${design.name}`}
            >
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link to={href}>
                  <ExternalLinkIcon />
                  {t("designs.list.open")}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onDuplicate(design)}>
                <CopyIcon />
                {t("designs.list.duplicate")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}>
                <Trash2Icon />
                {t("designs.list.delete")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("designs.list.deleteConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("designs.list.deleteDescription", { name: design.name })}
              {design.deducted && <span className="mt-2 block text-foreground">{t("deduction.deleteWarning")}</span>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap-target">{t("designs.new.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="tap-target" onClick={() => onDelete(design)}>
              {t("designs.list.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
