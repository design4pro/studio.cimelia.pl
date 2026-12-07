import { BlendIcon, LockIcon, LockOpenIcon, Maximize2Icon, Minimize2Icon, MoveIcon } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Slider } from "~/components/ui/slider";
import { Toggle } from "~/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { scaleReference, type ReferenceSettings } from "~/lib/beading/reference-image";
import type { ReferenceAdjust } from "./use-reference-placement";

/** What one press of "smaller" or "larger" does to the picture. */
const SCALE_STEP = 1.1;

export type ReferenceBarProps = {
  settings: ReferenceSettings;
  /** The drawing in mm: the buttons scale the picture about its middle. */
  layout: { width: number; height: number };
  /** "Move image" is on: a drag moves the picture and the wheel scales it. */
  moving: boolean;
  /** The picture is being replaced or removed. */
  busy: boolean;
  onMoving: (on: boolean) => void;
  onLocked: (locked: boolean) => void;
  onAdjust: ReferenceAdjust;
};

/**
 * The Reference image's controls, a row above the grid while the design has a picture (spec #60, decision 12). A locked
 * picture can't be moved or scaled; its opacity can still change.
 */
export function ReferenceBar({ settings, layout, moving, busy, onMoving, onLocked, onAdjust }: ReferenceBarProps) {
  const { t } = useTranslation();
  const whyId = useId();
  const fixed = busy || settings.locked;
  // Spread, so an unlocked bar leaves the tooltip's own `aria-describedby` on the scale buttons.
  const why = settings.locked ? { "aria-describedby": whyId } : {};
  const opacity = Math.round(settings.opacity * 100);
  const scale = (factor: number) => onAdjust((s) => scaleReference(s, factor, { x: layout.width / 2, y: layout.height / 2 }));

  return (
    <fieldset
      aria-label={t("designs.editor.reference.label")}
      className="flex min-w-0 shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1 sm:gap-2 sm:px-3"
    >
      <Toggle pressed={moving} onPressedChange={onMoving} disabled={fixed} aria-label={t("designs.editor.reference.move")} {...why}>
        <MoveIcon />
        <span className="hidden sm:inline">{t("designs.editor.reference.move")}</span>
      </Toggle>
      <ScaleButton label={t("designs.editor.reference.smaller")} onClick={() => scale(1 / SCALE_STEP)} disabled={fixed} {...why}>
        <Minimize2Icon />
      </ScaleButton>
      <ScaleButton label={t("designs.editor.reference.larger")} onClick={() => scale(SCALE_STEP)} disabled={fixed} {...why}>
        <Maximize2Icon />
      </ScaleButton>
      {/* The slider's visible label: without it the bar's one slider reads like zoom. */}
      <BlendIcon aria-hidden className="ml-1 size-4 shrink-0 text-muted-foreground sm:ml-2" />
      <Slider
        aria-label={t("designs.editor.reference.opacity")}
        value={[opacity]}
        onValueChange={([value]) => onAdjust(() => ({ opacity: value / 100 }))}
        step={5}
        disabled={busy}
        className="mx-1 max-w-48 min-w-16 flex-1 pointer-coarse:min-h-11 sm:mr-2"
      />
      <span aria-hidden className="hidden w-10 text-right text-xs text-muted-foreground tabular-nums sm:inline">
        {opacity}%
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* The span takes the tooltip, so Radix's `data-state` does not overwrite the toggle's. */}
          <span className="ml-auto inline-flex">
            <Toggle pressed={settings.locked} onPressedChange={onLocked} disabled={busy} aria-label={t("designs.editor.reference.lock")}>
              {settings.locked ? <LockIcon /> : <LockOpenIcon />}
            </Toggle>
          </span>
        </TooltipTrigger>
        <TooltipContent>{t("designs.editor.reference.lock")}</TooltipContent>
      </Tooltip>
      {/* A line of its own: a disabled button has no tooltip, and touch has no hover. */}
      {settings.locked && (
        <p id={whyId} className="w-full text-xs text-muted-foreground">
          {t("designs.editor.reference.lockedHint")}
        </p>
      )}
    </fieldset>
  );
}

function ScaleButton({ label, children, ...props }: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
