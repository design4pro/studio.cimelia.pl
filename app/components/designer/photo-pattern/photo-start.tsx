import { useCallback, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { encodeGrid } from "~/lib/beading/grid";
import { framePhoto } from "~/lib/beading/photo-frame";
import { SYMBOLS } from "~/lib/beading/palette";
import type { PhotoStitch } from "~/lib/beading/photo-pattern";
import { planPatternSize, SIZE_PRESETS, type PatternSizeChoice, type SizePreset } from "~/lib/beading/photo-size";
import { DESIGN_BEADS, type DesignBeadKey } from "~/lib/beading/sizing";
import { stitchRules } from "~/lib/beading/stitches";
import type { CandidateBeads } from "~/routes/design-candidates";
import { PatternPreview } from "./pattern-preview";
import { PatternSettings } from "./pattern-settings";
import { PhotoFraming } from "./photo-framing";
import { holdPhoto } from "./photo-handoff";
import { PhotoSource } from "./photo-source";
import { usePhotoPattern } from "./use-photo-pattern";

const PRESETS = Object.keys(SIZE_PRESETS) as SizePreset[];
const isWholeNumber = (text: string) => /^\d+$/.test(text.trim());

/**
 * Start from a photo on /designs/new (spec #60, ticket #67): Photo to pattern for a Design that does not exist yet, so
 * the grid takes the framed photo's shape at a preset or a typed width. `active` is false while the page makes an empty
 * grid; the photo and the settings are kept.
 */
export function usePhotoStart({ stitch, bead, active }: { stitch: PhotoStitch; bead: DesignBeadKey; active: boolean }) {
  const [choice, setChoice] = useState<PatternSizeChoice>("balanced");
  /** Names this page's photo to the editor. Sent only with a pattern, which is made in the browser. */
  const [offer] = useState(Date.now);
  /** The width field once the user types in it; null shows the planned width. */
  const [typed, setTyped] = useState<string | null>(null);
  const loadCandidates = useCallback(
    async (inStockOnly: boolean) => {
      if (!active) return [];
      const response = await fetch(`/designs/candidates?bead=${bead}${inStockOnly ? "&inStock=1" : ""}`);
      if (!response.ok) throw new Error(`Candidates: ${response.status}`);
      return ((await response.json()) as CandidateBeads).beads;
    },
    [active, bead],
  );
  const target = {
    stitch,
    ...DESIGN_BEADS[bead],
    size: (aspect: number) => planPatternSize({ aspect, stitch, bead, choice }),
  };
  const wizard = usePhotoPattern({ target, loadCandidates });
  const widthInvalid = typed !== null && !isWholeNumber(typed);
  const pattern = wizard.status === "ready" ? wizard.pattern : null;

  /** The form's `pattern` field: the grid and the palette, or null while there is nothing to create from. */
  const field = useMemo(
    () =>
      pattern &&
      JSON.stringify({
        grid: encodeGrid(pattern.grid),
        palette: pattern.palette.map(({ id }, i) => ({ kind: "bead", beadId: id, symbol: SYMBOLS[i] })),
      }),
    [pattern],
  );

  return {
    wizard,
    target,
    choice,
    typed,
    widthInvalid,
    pickPreset: (preset: SizePreset) => {
      setChoice(preset);
      setTyped(null);
    },
    /** A width that is not a number keeps the last pattern on screen and blocks Create. */
    typeWidth: (text: string) => {
      setTyped(text);
      if (isWholeNumber(text)) setChoice({ cols: Number(text) });
    },
    ready: pattern && field && !widthInvalid ? { cols: pattern.grid.cols, rows: pattern.grid.rows, field } : null,
    offer,
    /** Call when the Design is sent: keeps the photo, as framed, for the editor's offer to store it. */
    hold: () => {
      if (wizard.photo) holdPhoto(offer, framePhoto(wizard.photo, wizard.framing));
    },
  };
}

/** The photo, its framing and preview, the size and the pattern settings. */
export function PhotoStartFields({ start }: { start: ReturnType<typeof usePhotoStart> }) {
  const { t } = useTranslation();
  const widthId = useId();
  const errorId = useId();
  const { wizard, target, choice, typed, widthInvalid } = start;
  const { size } = wizard;

  return (
    <FieldGroup>
      <div className="flex flex-col gap-3">
        <FieldDescription>{t("designs.photoPattern.description")}</FieldDescription>
        <PhotoSource hasPhoto={!!wizard.photo} opening={wizard.opening} error={wizard.openError} onPick={wizard.openPhoto} />
      </div>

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
          stitch={target.stitch}
          beadSize={target.beadSize}
          beadShape={target.beadShape}
        />
      </div>

      <FieldSet className="min-w-0">
        <FieldLegend variant="label">{t("designs.photoPattern.size")}</FieldLegend>
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={1}
          value={typeof choice === "string" && typed === null ? choice : ""}
          onValueChange={(v) => v && start.pickPreset(v as SizePreset)}
          aria-label={t("designs.photoPattern.size")}
          className="grid w-full grid-cols-2 sm:grid-cols-4"
        >
          {PRESETS.map((preset) => (
            <ToggleGroupItem key={preset} value={preset} className="w-full pointer-coarse:min-h-11">
              {t(`designs.photoPattern.presets.${preset}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Field data-invalid={widthInvalid || undefined}>
          <FieldLabel htmlFor={widthId}>{t("designs.photoPattern.width")}</FieldLabel>
          <Input
            id={widthId}
            inputMode="numeric"
            autoComplete="off"
            value={typed ?? (size ? String(size.cols) : "")}
            onChange={(e) => start.typeWidth(e.target.value)}
            aria-invalid={widthInvalid || undefined}
            aria-describedby={widthInvalid ? errorId : undefined}
            className="max-w-32 tabular-nums pointer-coarse:h-11"
          />
          {widthInvalid && <FieldError id={errorId}>{t("designs.photoPattern.widthInvalid")}</FieldError>}
        </Field>
        {size?.clamped && !widthInvalid && (
          <FieldDescription role="status">
            {t(`designs.photoPattern.clamped.${size.clamped}`, {
              cols: size.cols,
              rows: stitchRules(target.stitch, size.cols, size.rows).chartRowCount,
            })}
          </FieldDescription>
        )}
      </FieldSet>

      <PatternSettings settings={wizard.settings} onChange={wizard.changeSettings} />
    </FieldGroup>
  );
}
