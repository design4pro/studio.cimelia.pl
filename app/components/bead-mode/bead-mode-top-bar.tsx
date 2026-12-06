import { ArrowLeftIcon, EllipsisVerticalIcon, RotateCcwIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { SaveStatusIndicator } from "~/components/designer/save-status";
import type { SaveStatus } from "~/components/designer/types";
import { Button } from "~/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "~/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import type { Corner } from "~/lib/beading/stitches";
import { cn } from "~/lib/utils";
import { CornerGlyph } from "./corner-glyph";

export type BeadModeTopBarProps = {
  /** Where Back goes: the design's page. */
  backTo: string;
  name: string;
  /** Shown under the name, e.g. "Peyote · 11/0 cylinder". */
  meta?: string;
  saveStatus?: SaveStatus;
  /** Start corner button: shown only when the stitch has more than one corner. */
  corner: Corner;
  cornerPickable: boolean;
  onCornerClick: () => void;
  onResetClick: () => void;
  /** Rotate, flip and the chart/word/split view (ticket #32) go here, before the corner button. */
  viewControls?: ReactNode;
};

/**
 * Bead Mode's top bar: Back to the design, the design's name, the save status, then the view controls (later), the
 * Start corner and a "⋯" menu with Reset progress. Every control is 44 × 44 px on touch (`tap-target`).
 */
export function BeadModeTopBar({
  backTo,
  name,
  meta,
  saveStatus,
  corner,
  cornerPickable,
  onCornerClick,
  onResetClick,
  viewControls,
}: BeadModeTopBarProps) {
  const { t } = useTranslation();
  const cornerName = t(`designs.corner.${corner}`);
  const saveProblem = saveStatus === "offline" || saveStatus === "error" || saveStatus === "conflict";
  return (
    <header className="flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:px-3">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="tap-target shrink-0" asChild>
            <Link to={backTo} aria-label={t("beadMode.back")}>
              <ArrowLeftIcon />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("beadMode.back")}</TooltipContent>
      </Tooltip>

      {/* The save status sits on the second line, after "Bead Mode", so the view controls never squeeze the name. On a
          phone a problem (offline, not saved) takes that whole line: its words matter more than the mode's name. */}
      <div className="flex min-w-0 flex-1 flex-col px-1">
        <h1 className="truncate text-sm font-medium">{name}</h1>
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <p className={cn("min-w-0 shrink-[2] truncate", saveProblem && "hidden sm:block")}>
            {t("beadMode.title")}
            {meta && <span className="hidden sm:inline"> · {meta}</span>}
          </p>
          {saveStatus && <SaveStatusIndicator status={saveStatus} className="shrink" />}
        </div>
      </div>

      {viewControls}

      {cornerPickable && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="tap-target shrink-0 gap-2"
              onClick={onCornerClick}
              aria-label={`${t("beadMode.corner.button")}: ${cornerName}`}
            >
              <CornerGlyph corner={corner} />
              <span className="hidden md:inline">{cornerName}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("beadMode.corner.button")}</TooltipContent>
        </Tooltip>
      )}

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="tap-target shrink-0" aria-label={t("beadMode.more")}>
            <EllipsisVerticalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuGroup>
            {cornerPickable && (
              <DropdownMenuItem onSelect={onCornerClick}>
                <CornerGlyph corner={corner} />
                {t("beadMode.corner.button")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onSelect={onResetClick}>
              <RotateCcwIcon />
              {t("beadMode.reset.menu")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
