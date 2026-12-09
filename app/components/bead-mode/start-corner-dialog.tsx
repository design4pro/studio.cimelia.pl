import { TriangleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { FieldDescription, FieldLegend, FieldSet } from "~/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import type { Corner, StartMethod } from "~/lib/beading/stitches";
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
  /** The stitch's Start methods (`beadMode(...).methods`); the choice is shown when there is more than one. */
  methods: readonly StartMethod[];
  /** The Start method Progress reads as (the saved one, else the stitch's default); undefined when the stitch has none. */
  method: StartMethod | undefined;
  /**
   * Progress exists (a step taken or a Done line). Picking another corner or method then shows a warning and the
   * confirm button reads "Change and reset", because the place and the Done lines go back to the start.
   */
  hasProgress: boolean;
  /** First open of Bead Mode for this design: the confirm button reads "Start beading". */
  firstOpen: boolean;
  /**
   * Called with the picked corner and method when either differs from the current one (or on first open, always); the
   * dialog then closes. The method is undefined for a stitch that has none.
   */
  onConfirm: (corner: Corner, method: StartMethod | undefined) => void;
};

/**
 * Start setup: the Start corner and, for peyote and brick, the Start method (ADR 0010). The valid corners sit where
 * they are on the chart, in a 2 × 2 grid (an invalid corner leaves its place empty), each with a glyph of the chart and
 * a dot in that corner. The method choice follows them, with a line on what the picked method does to the first Lines.
 */
export function StartCornerDialog({
  open,
  onOpenChange,
  corners,
  corner,
  methods,
  method,
  hasProgress,
  firstOpen,
  onConfirm,
}: StartCornerDialogProps) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Corner>(corner);
  const [pickedMethod, setPickedMethod] = useState<StartMethod | undefined>(method);
  useEffect(() => {
    if (open) {
      setPicked(corner);
      setPickedMethod(method);
    }
  }, [open, corner, method]);

  const changed = picked !== corner || pickedMethod !== method;
  const resets = changed && hasProgress && !firstOpen;
  const confirm = () => {
    if (changed || firstOpen) onConfirm(picked, pickedMethod);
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
        </FieldSet>

        {pickedMethod && methods.length > 1 && (
          <FieldSet className="min-w-0 gap-2">
            <FieldLegend variant="label">{t("beadMode.setup.methodLegend")}</FieldLegend>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={2}
              value={pickedMethod}
              onValueChange={(v) => v && setPickedMethod(v as StartMethod)}
              aria-label={t("beadMode.setup.methodLegend")}
              className="grid w-full grid-cols-2"
            >
              {methods.map((m) => (
                <ToggleGroupItem
                  key={m}
                  value={m}
                  className="h-auto min-h-11 w-full min-w-0 px-2 py-2 leading-tight whitespace-normal data-[state=on]:border-foreground data-[state=on]:bg-muted"
                >
                  {t(`designs.startMethod.${m}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription className="text-xs">{t(`designs.wordChart.methodHint.${pickedMethod}`)}</FieldDescription>
          </FieldSet>
        )}

        {resets && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertTitle>{t("beadMode.setup.resetTitle")}</AlertTitle>
            <AlertDescription>{t("beadMode.setup.resetDescription")}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          {!firstOpen && (
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("beadMode.setup.cancel")}
            </Button>
          )}
          <Button type="button" variant={resets ? "destructive" : "default"} onClick={confirm}>
            {firstOpen ? t("beadMode.setup.start") : resets ? t("beadMode.setup.changeAndReset") : t("beadMode.setup.change")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
