import { TriangleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { FieldDescription, FieldLegend, FieldSet } from "~/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { Corner } from "~/lib/beading/stitches";
import { cn } from "~/lib/utils";
import { CornerGlyph } from "./corner-glyph";

/** Every corner in reading order of the 2 × 2 picker, with its place in it. */
const PLACES: readonly { corner: Corner; cell: string }[] = [
  { corner: "top-left", cell: "col-start-1 row-start-1" },
  { corner: "top-right", cell: "col-start-2 row-start-1" },
  { corner: "bottom-left", cell: "col-start-1 row-start-2" },
  { corner: "bottom-right", cell: "col-start-2 row-start-2" },
];

export type StartCornerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The stitch's valid Start corners (`beadMode(...).corners`); only these are offered. */
  corners: readonly Corner[];
  /** The current Start corner; the picker opens on it. */
  corner: Corner;
  /**
   * Progress exists (a step taken or a Done line). Picking another corner then shows a warning and the confirm
   * button reads "Change and reset", because the place and the Done lines go back to the start.
   */
  hasProgress: boolean;
  /** First open of Bead Mode for this design: the confirm button reads "Start beading". */
  firstOpen: boolean;
  /** Peyote: show the hint that Rows 1 and 2 are one Line. */
  peyote: boolean;
  /** Called with the picked corner when it differs from `corner` (or on first open, always); the dialog then closes. */
  onConfirm: (corner: Corner) => void;
};

/**
 * Start-corner setup. The valid corners sit where they are on the chart, in a 2 × 2 grid (an invalid corner leaves
 * its place empty), each with a glyph of the chart and a dot in that corner.
 */
export function StartCornerDialog({
  open,
  onOpenChange,
  corners,
  corner,
  hasProgress,
  firstOpen,
  peyote,
  onConfirm,
}: StartCornerDialogProps) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Corner>(corner);
  useEffect(() => {
    if (open) setPicked(corner);
  }, [open, corner]);

  const changed = picked !== corner;
  const resets = changed && hasProgress && !firstOpen;
  const confirm = () => {
    if (changed || firstOpen) onConfirm(picked);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-4 overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("beadMode.setup.title")}</DialogTitle>
          <DialogDescription>{t("beadMode.setup.description")}</DialogDescription>
        </DialogHeader>

        <FieldSet className="min-w-0 gap-2">
          <FieldLegend variant="label" className="sr-only">
            {t("beadMode.setup.legend")}
          </FieldLegend>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={2}
            value={picked}
            onValueChange={(v) => v && setPicked(v as Corner)}
            aria-label={t("beadMode.setup.legend")}
            className="grid w-full grid-cols-2 grid-rows-2"
          >
            {PLACES.filter((p) => corners.includes(p.corner)).map(({ corner: c, cell }) => (
              <ToggleGroupItem
                key={c}
                value={c}
                className={cn(
                  cell,
                  "h-auto min-h-16 w-full min-w-0 flex-col gap-1.5 px-2 py-3 whitespace-normal",
                  "data-[state=on]:border-foreground data-[state=on]:bg-muted",
                )}
              >
                <CornerGlyph corner={c} className="size-7" />
                <span className="text-center leading-tight">{t(`designs.corner.${c}`)}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {peyote && <FieldDescription className="text-xs">{t("beadMode.setup.peyoteHint")}</FieldDescription>}
        </FieldSet>

        {resets && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>{t("beadMode.setup.resetTitle")}</AlertTitle>
            <AlertDescription>{t("beadMode.setup.resetDescription")}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          {!firstOpen && (
            <Button type="button" variant="outline" className="tap-target" onClick={() => onOpenChange(false)}>
              {t("beadMode.setup.cancel")}
            </Button>
          )}
          <Button type="button" variant={resets ? "destructive" : "default"} className="tap-target" onClick={confirm}>
            {firstOpen ? t("beadMode.setup.start") : resets ? t("beadMode.setup.changeAndReset") : t("beadMode.setup.change")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
