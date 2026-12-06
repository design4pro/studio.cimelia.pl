import {
  Columns2Icon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  Grid3x3Icon,
  ListIcon,
  MaximizeIcon,
  RefreshCwIcon,
  RotateCwIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Toggle } from "~/components/ui/toggle";
import type { BeadView, Flip, Rotate } from "~/lib/beading/bead-mode";
import { cn } from "~/lib/utils";

/** The view settings Bead Mode saves with Progress. */
export type ViewSettings = { view: BeadView; rotate: Rotate; flip: Flip; autoTurn: boolean };
export type ViewPatch = Partial<ViewSettings>;

export type BeadViewControlsProps = ViewSettings & {
  /** A strand takes no rotate, flip or auto-turn: only the view switch (and fullscreen) is offered. */
  strand: boolean;
  /** Auto-turn is for peyote and brick, whose Lines run in turn one way and the other. */
  canAutoTurn: boolean;
  /** Null where the browser has no Fullscreen API: the toggle is then not shown. */
  fullscreen: { active: boolean; toggle: () => void } | null;
  onChange: (patch: ViewPatch) => void;
};

const VIEWS: { value: BeadView; Icon: typeof Grid3x3Icon }[] = [
  { value: "chart", Icon: Grid3x3Icon },
  { value: "word", Icon: ListIcon },
  { value: "split", Icon: Columns2Icon },
];

/**
 * The view controls for Bead Mode's top bar (`viewControls` slot, ticket #32): the chart / word chart / split switch
 * (in the bar from `sm`, inside the menu below it) and a "View" menu with Rotate, Flip, Auto-turn and Full screen.
 * Everything here changes how the chart is shown and how a key or swipe maps to a step, never Progress itself.
 * The switch is made of toggle buttons, not a radio group: after a click the arrow keys still step through the chart.
 */
export function BeadViewControls({ view, rotate, flip, autoTurn, strand, canAutoTurn, fullscreen, onChange }: BeadViewControlsProps) {
  const { t } = useTranslation();
  const hasMenuItems = !strand || fullscreen !== null;

  return (
    <>
      <ViewSwitch view={view} onChange={onChange} className="hidden sm:flex" />
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn("tap-target shrink-0", !hasMenuItems && "sm:hidden")}
            aria-label={t("beadMode.view.menu")}
          >
            <SlidersHorizontalIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-72 flex-col gap-4">
          <Section title={t("beadMode.view.switch")} className="sm:hidden">
            <ViewSwitch view={view} onChange={onChange} labels />
          </Section>

          {!strand && (
            <Section title={t("beadMode.view.turn")}>
              <Button
                type="button"
                variant="outline"
                className="tap-target w-full justify-start gap-2"
                aria-label={t("beadMode.view.rotateNow", { deg: rotate })}
                onClick={() => onChange({ rotate: ((rotate + 90) % 360) as Rotate })}
              >
                <RotateCwIcon data-icon="inline-start" />
                <span className="flex-1 text-left">{t("beadMode.view.rotate")}</span>
                <span className="text-muted-foreground tabular-nums">{rotate}°</span>
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Toggle
                  variant="outline"
                  pressed={flip === "h"}
                  onPressedChange={(on) => onChange({ flip: on ? "h" : "none" })}
                  className="tap-target h-auto min-h-11 justify-start gap-2 py-2 whitespace-normal"
                >
                  <FlipHorizontal2Icon data-icon="inline-start" />
                  <span className="text-left">{t("beadMode.view.flipH")}</span>
                </Toggle>
                <Toggle
                  variant="outline"
                  pressed={flip === "v"}
                  onPressedChange={(on) => onChange({ flip: on ? "v" : "none" })}
                  className="tap-target h-auto min-h-11 justify-start gap-2 py-2 whitespace-normal"
                >
                  <FlipVertical2Icon data-icon="inline-start" />
                  <span className="text-left">{t("beadMode.view.flipV")}</span>
                </Toggle>
              </div>
              {canAutoTurn && (
                <>
                  <Toggle
                    variant="outline"
                    pressed={autoTurn}
                    onPressedChange={(on) => onChange({ autoTurn: on })}
                    className="tap-target h-auto min-h-11 w-full justify-start gap-2 py-2"
                  >
                    <RefreshCwIcon data-icon="inline-start" />
                    {t("beadMode.view.autoTurn")}
                  </Toggle>
                  <p className="text-xs text-muted-foreground">{t("beadMode.view.autoTurnHint")}</p>
                </>
              )}
            </Section>
          )}

          {fullscreen && (
            <Toggle
              variant="outline"
              pressed={fullscreen.active}
              onPressedChange={() => fullscreen.toggle()}
              className="tap-target h-auto min-h-11 w-full justify-start gap-2 py-2"
            >
              <MaximizeIcon data-icon="inline-start" />
              {t("beadMode.view.fullscreen")}
            </Toggle>
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}

function Section({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("flex flex-col gap-2", className)}>
      <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** Chart, word chart or split: one pressed at a time, icon only in the bar, with words in the menu. */
function ViewSwitch({
  view,
  onChange,
  labels = false,
  className,
}: {
  view: BeadView;
  onChange: (patch: ViewPatch) => void;
  labels?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    // biome-ignore lint/a11y/useSemanticElements: the buttons are not form controls, and a fieldset is an unreliable flex or grid container on iPad Safari.
    <div
      role="group"
      aria-label={t("beadMode.view.switch")}
      className={cn("items-center gap-1", labels ? "grid grid-cols-3" : "flex", className)}
    >
      {VIEWS.map(({ value, Icon }) => (
        <Toggle
          key={value}
          variant="outline"
          pressed={view === value}
          // A pressed one stays pressed: one of the three is always chosen.
          onPressedChange={(on) => on && onChange({ view: value })}
          aria-label={t(`beadMode.view.${value}`)}
          className={cn("tap-target", labels && "h-auto min-h-11 flex-col gap-1 px-1 py-2 text-xs")}
        >
          <Icon data-icon={labels ? undefined : "inline-start"} />
          {labels && <span>{t(`beadMode.view.${value}`)}</span>}
        </Toggle>
      ))}
    </div>
  );
}
