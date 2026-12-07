import { ImageIcon } from "lucide-react";
import { useCallback, useId, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import type { PhotoStitch } from "~/lib/beading/photo-pattern";
import { beadPaletteEntry } from "~/lib/designer/bead-entry";
import { patternRefusal, type EditorState, type PatternMode, type PatternResult } from "~/lib/designer/editor-state";
import type { BeadShapeForDesign } from "~/lib/domain";
import type { CandidateBeads } from "~/routes/design-candidates";
import { PatternPreview } from "./pattern-preview";
import { PatternSettings } from "./pattern-settings";
import { PhotoFraming } from "./photo-framing";
import { PhotoSource } from "./photo-source";
import { usePhotoPattern } from "./use-photo-pattern";

type PhotoPatternDialogProps = {
  designId: string;
  stitch: PhotoStitch;
  beadSize: string;
  beadShape: BeadShapeForDesign;
  /** The editor's document: its size is the pattern's size. */
  doc: EditorState["doc"];
  /** The Design's Reference image, offered as the photo; null when it has none. */
  referenceUrl: string | null;
  onApply: (mode: PatternMode, pattern: PatternResult) => void;
  onClose: () => void;
  /** The control that opened the dialog; focus goes back to it on close (the dialog has no `DialogTrigger`). */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

const MODES: [PatternMode, "designs.photoPattern.modeReplace" | "designs.photoPattern.modeFill"][] = [
  ["replace", "designs.photoPattern.modeReplace"],
  ["fill", "designs.photoPattern.modeFill"],
];

/** The stored Reference image as a file. Its placement is not part of it, so the wizard ignores it (decision 9). */
async function fetchPicture(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Reference image: ${response.status}`);
  return response.blob();
}

/**
 * Photo to pattern into the open Design (spec #60, ticket #66): pick, frame, set, compare, then Accept as one undo
 * step. Render it only while open, so each opening starts empty. Cancel changes nothing.
 */
export function PhotoPatternDialog({
  designId,
  stitch,
  beadSize,
  beadShape,
  doc,
  referenceUrl,
  onApply,
  onClose,
  returnFocusRef,
}: PhotoPatternDialogProps) {
  const { t } = useTranslation();
  const modeId = useId();
  const [mode, setMode] = useState<PatternMode>("replace");
  const loadCandidates = useCallback(
    async (inStockOnly: boolean) => {
      const response = await fetch(`/designs/${designId}/candidates${inStockOnly ? "?inStock=1" : ""}`);
      if (!response.ok) throw new Error(`Candidates: ${response.status}`);
      return ((await response.json()) as CandidateBeads).beads;
    },
    [designId],
  );
  const { cols, rows } = doc.grid;
  const wizard = usePhotoPattern({ target: { stitch, beadSize, beadShape, size: () => ({ cols, rows }) }, loadCandidates });

  const result: PatternResult | null =
    wizard.status === "ready" && wizard.pattern
      ? { grid: wizard.pattern.grid, palette: wizard.pattern.palette.map(beadPaletteEntry) }
      : null;
  const refusal = result && patternRefusal({ doc }, mode, result);

  const returnFocus = (event: Event) => {
    const el = returnFocusRef?.current;
    if (!el?.isConnected) return;
    event.preventDefault();
    el.focus();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* The body scrolls between a fixed header and footer, so Accept stays in view on a short screen. */}
      <DialogContent onCloseAutoFocus={returnFocus} className="flex max-h-[min(56rem,calc(100dvh-2rem))] flex-col sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle>{t("designs.photoPattern.title")}</DialogTitle>
          <DialogDescription>{t("designs.photoPattern.description")}</DialogDescription>
        </DialogHeader>

        <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-1">
          <PhotoSource hasPhoto={!!wizard.photo} opening={wizard.opening} error={wizard.openError} onPick={wizard.openPhoto}>
            {referenceUrl && (
              <Button type="button" variant="outline" onClick={() => void wizard.openPhoto(() => fetchPicture(referenceUrl))}>
                <ImageIcon data-icon="inline-start" />
                {t("designs.photoPattern.useReference")}
              </Button>
            )}
          </PhotoSource>

          <div className={wizard.photo ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
            {wizard.photo && (
              <PhotoFraming
                photo={wizard.photo}
                framing={wizard.framing}
                shape={wizard.shape}
                onTurn={wizard.turn}
                onFlip={wizard.flip}
                onShape={wizard.pickShape}
                onCrop={wizard.setCrop}
              />
            )}
            <PatternPreview
              pattern={wizard.pattern}
              status={wizard.status}
              inStockOnly={wizard.settings.inStockOnly}
              stitch={stitch}
              beadSize={beadSize}
              beadShape={beadShape}
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <PatternSettings settings={wizard.settings} onChange={wizard.changeSettings} />
            <FieldSet className="self-start">
              <FieldLegend variant="label">{t("designs.photoPattern.mode")}</FieldLegend>
              <RadioGroup value={mode} onValueChange={(v) => setMode(v as PatternMode)} aria-label={t("designs.photoPattern.mode")}>
                {MODES.map(([value, label]) => (
                  <Field key={value} orientation="horizontal" className="pointer-coarse:min-h-11">
                    <RadioGroupItem id={`${modeId}-${value}`} value={value} />
                    <FieldLabel htmlFor={`${modeId}-${value}`} className="font-normal">
                      {t(label)}
                    </FieldLabel>
                  </Field>
                ))}
              </RadioGroup>
              {doc.mask && <FieldDescription className="text-xs">{t("designs.photoPattern.lockedHint")}</FieldDescription>}
            </FieldSet>
          </div>
        </div>

        {/* Outside the scrolling body, next to the Accept it disables, so the reason is always in view. */}
        {refusal === "palette-full" && <FieldError>{t("designs.palette.patternFull")}</FieldError>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("designs.settings.cancel")}
          </Button>
          <Button
            type="button"
            disabled={!result || !!refusal}
            onClick={() => {
              if (!result) return;
              onApply(mode, result);
              onClose();
            }}
          >
            {t("designs.photoPattern.accept")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
