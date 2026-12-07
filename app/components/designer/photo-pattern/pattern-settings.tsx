import { MinusIcon, PlusIcon } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "~/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "~/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "~/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { MAX_COLORS } from "~/lib/beading/grid";
import { parsePaletteLimit, type PhotoSettings } from "./use-photo-pattern";

/** Bead source, Palette limit and dithering. */
export function PatternSettings({ settings, onChange }: { settings: PhotoSettings; onChange: (patch: Partial<PhotoSettings>) => void }) {
  const { t } = useTranslation();
  const limitId = useId();
  const errorId = useId();
  const ditheringId = useId();
  const limit = parsePaletteLimit(settings.paletteLimit);
  const step = (dir: 1 | -1) => {
    const n = Math.round(Number(settings.paletteLimit)) || 0;
    onChange({ paletteLimit: String(Math.min(MAX_COLORS, Math.max(1, n + dir))) });
  };

  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend variant="label">{t("designs.photoPattern.source")}</FieldLegend>
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={1}
          value={settings.inStockOnly ? "inStock" : "all"}
          onValueChange={(v) => v && onChange({ inStockOnly: v === "inStock" })}
          aria-label={t("designs.photoPattern.source")}
          className="grid w-full grid-cols-2"
        >
          <ToggleGroupItem value="all" className="w-full pointer-coarse:min-h-11">
            {t("designs.photoPattern.sourceAll")}
          </ToggleGroupItem>
          <ToggleGroupItem value="inStock" className="w-full pointer-coarse:min-h-11">
            {t("designs.photoPattern.sourceInStock")}
          </ToggleGroupItem>
        </ToggleGroup>
      </FieldSet>
      <Field data-invalid={!limit || undefined}>
        <FieldLabel htmlFor={limitId}>{t("designs.photoPattern.paletteLimit")}</FieldLabel>
        <InputGroup className="pointer-coarse:h-11">
          <InputGroupAddon>
            <InputGroupButton size="icon-xs" aria-label={t("designs.photoPattern.decrease")} onClick={() => step(-1)}>
              <MinusIcon />
            </InputGroupButton>
          </InputGroupAddon>
          <InputGroupInput
            id={limitId}
            inputMode="numeric"
            autoComplete="off"
            value={settings.paletteLimit}
            onChange={(e) => onChange({ paletteLimit: e.target.value })}
            aria-invalid={!limit || undefined}
            aria-describedby={limit ? undefined : errorId}
            className="text-center tabular-nums"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-xs" aria-label={t("designs.photoPattern.increase")} onClick={() => step(1)}>
              <PlusIcon />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {!limit && <FieldError id={errorId}>{t("designs.photoPattern.paletteLimitInvalid", { max: MAX_COLORS })}</FieldError>}
      </Field>
      <Field orientation="horizontal" className="pointer-coarse:min-h-11">
        <Checkbox id={ditheringId} checked={settings.dithering} onCheckedChange={(c) => onChange({ dithering: c === true })} />
        <div className="flex min-w-0 flex-col gap-1">
          <FieldLabel htmlFor={ditheringId} className="font-normal">
            {t("designs.photoPattern.dithering")}
          </FieldLabel>
          <FieldDescription className="text-xs">{t("designs.photoPattern.ditheringHint")}</FieldDescription>
        </div>
      </Field>
    </FieldGroup>
  );
}
