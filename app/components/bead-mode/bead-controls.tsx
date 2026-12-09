import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Toggle } from "~/components/ui/toggle";
import type { ScreenDir } from "~/lib/beading/bead-mode";
import { formatNumber } from "~/lib/format";
import { cn } from "~/lib/utils";

const DIRECTION_ICON: Record<ScreenDir, typeof ArrowRightIcon> = {
  right: ArrowRightIcon,
  left: ArrowLeftIcon,
  down: ArrowDownIcon,
  up: ArrowUpIcon,
};

/** Where the place is, as the counters show it. All numbers are 1-based. */
export type BeadPlace = {
  /** Current Line: its 1-based index in the chart, and how many Lines the chart has (empty Lines included). */
  lineNumber: number;
  lineCount: number;
  /** The chart's row numbers for the Line (`where().rows`): [12], [1, 2] for peyote's first Line, [] for a strand. */
  rows: readonly number[];
  /** The 1-based number of the Fringe strand when the Line is one (ADR 0010). */
  strandNumber?: number;
  beadNumber: number;
  beadCount: number;
  /** Reading direction of the Line as shown on screen, after rotate, flip and auto-turn (`screenDirection`). */
  direction: ScreenDir;
  /** Show the direction (peyote and brick). */
  showDirection: boolean;
  lineDone: boolean;
  /** On the first Line that holds beads: Previous line does nothing. */
  firstLine: boolean;
  /** On the last Line that holds beads: Next line does nothing. */
  lastLine: boolean;
  /** The first bead of the first Line with beads: Previous bead does nothing. */
  atStart: boolean;
  /** The last bead of the last Line with beads: Next bead does nothing. */
  atEnd: boolean;
};

export type BeadControlsProps = {
  place: BeadPlace;
  /** A strand is one Line: no Line stepper, no Done toggle. */
  strand: boolean;
  onPrevBead: () => void;
  onNextBead: () => void;
  onPrevLine: () => void;
  onNextLine: () => void;
  onDoneChange: (done: boolean) => void;
  className?: string;
};

/**
 * Counters and steppers. Each counter sits between its own Previous and Next buttons, so the buttons need no
 * direction icon: "Next" always means the next bead in reading order, whichever way the Line runs.
 * Below `lg` it is a bottom panel: one row per stepper, Next bead the largest target, at the right thumb.
 * From `lg` it is a side column: each counter on top, its two buttons under it.
 * Every control is at least 48 px tall, mouse or touch: Bead Mode is used with beads on the fingers.
 */
export function BeadControls({
  place,
  strand,
  onPrevBead,
  onNextBead,
  onPrevLine,
  onNextLine,
  onDoneChange,
  className,
}: BeadControlsProps) {
  const { t, i18n } = useTranslation();
  const n = (value: number) => formatNumber(value, i18n.language, 0);
  const rowsText =
    place.strandNumber !== undefined
      ? t("beadMode.line.strandN", { n: n(place.strandNumber) })
      : place.rows.length === 0
        ? t("beadMode.line.strand")
        : place.rows.length === 1
          ? t("beadMode.line.row", { n: n(place.rows[0]) })
          : t("beadMode.line.rows", { from: n(place.rows[0]), to: n(place.rows[place.rows.length - 1]) });
  const DirectionIcon = DIRECTION_ICON[place.direction];
  const endText = place.atEnd ? t("beadMode.ends.end") : place.atStart ? t("beadMode.ends.start") : null;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Screen readers hear the place after every step; the counters themselves are not live, to avoid double reading. */}
      <p className="sr-only" aria-live="polite" aria-atomic>
        {t("beadMode.announce", {
          line: n(place.lineNumber),
          lines: n(place.lineCount),
          bead: n(place.beadNumber),
          beads: n(place.beadCount),
        })}
        {endText && `. ${endText}`}
      </p>

      {!strand && (
        <Stepper
          counter={
            <>
              <Count>{t("beadMode.line.counter", { n: n(place.lineNumber), total: n(place.lineCount) })}</Count>
              <span className="truncate text-sm text-muted-foreground">{rowsText}</span>
            </>
          }
          counterLabel={t("beadMode.line.counter", { n: n(place.lineNumber), total: n(place.lineCount) })}
          prev={{ label: t("beadMode.line.prev"), short: t("beadMode.prev"), onClick: onPrevLine, disabled: place.firstLine }}
          next={{ label: t("beadMode.line.next"), short: t("beadMode.next"), onClick: onNextLine, disabled: place.lastLine }}
          size="line"
        />
      )}

      <Stepper
        counter={
          <>
            <Count>{t("beadMode.bead.counter", { n: n(place.beadNumber), total: n(place.beadCount) })}</Count>
            {place.showDirection && (
              <span className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                <DirectionIcon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{t(`beadMode.direction.${place.direction}`)}</span>
              </span>
            )}
          </>
        }
        counterLabel={t("beadMode.bead.counter", { n: n(place.beadNumber), total: n(place.beadCount) })}
        prev={{ label: t("beadMode.bead.prev"), short: t("beadMode.prev"), onClick: onPrevBead, disabled: place.atStart }}
        next={{ label: t("beadMode.bead.next"), short: t("beadMode.next"), onClick: onNextBead, disabled: place.atEnd }}
        size="bead"
      />

      {endText && <p className="text-center text-sm text-muted-foreground lg:text-left">{endText}</p>}

      {!strand && (
        <Toggle
          variant="outline"
          pressed={place.lineDone}
          onPressedChange={onDoneChange}
          className="min-h-12 w-full justify-center gap-2 text-base"
        >
          {place.lineDone ? <CircleCheckIcon className="size-5" /> : <CircleIcon className="size-5 text-muted-foreground" />}
          {t("beadMode.done")}
        </Toggle>
      )}
    </div>
  );
}

/** The counter phrase ("Line 12 of 64"): the main text of a stepper, tabular so it does not jump while stepping. */
function Count({ children }: { children: string }) {
  return <span className="max-w-full truncate text-base font-medium text-foreground tabular-nums lg:text-lg">{children}</span>;
}

/** `label` is the accessible name ("Next bead"); `short` the visible word ("Next"), since the counter names the group. */
type Step = { label: string; short: string; onClick: () => void; disabled: boolean };

function Stepper({
  counter,
  counterLabel,
  prev,
  next,
  size,
}: {
  counter: React.ReactNode;
  counterLabel: string;
  prev: Step;
  next: Step;
  size: "line" | "bead";
}) {
  const bead = size === "bead";
  return (
    // biome-ignore lint/a11y/useSemanticElements: the buttons are not form controls, and a fieldset is an unreliable grid container on iPad Safari.
    <div
      role="group"
      aria-label={counterLabel}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 lg:grid-cols-2 lg:gap-x-2 lg:gap-y-2"
    >
      <div className="col-start-2 row-start-1 flex min-w-0 flex-col items-center text-center lg:col-span-2 lg:col-start-1 lg:items-start lg:text-left">
        {counter}
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={prev.onClick}
        disabled={prev.disabled}
        aria-label={prev.label}
        className={cn(
          "col-start-1 row-start-1 lg:row-start-2 lg:w-full",
          bead ? "h-16 min-w-16" : "h-12 min-w-12",
          "lg:min-w-0 lg:justify-start lg:gap-2 lg:px-3",
        )}
      >
        <ChevronLeftIcon className={bead ? "size-6" : "size-5"} />
        <span className="hidden truncate lg:inline">{prev.short}</span>
      </Button>
      <Button
        type="button"
        variant={bead ? "default" : "outline"}
        onClick={next.onClick}
        disabled={next.disabled}
        aria-label={next.label}
        className={cn(
          "col-start-3 row-start-1 lg:col-start-2 lg:row-start-2 lg:w-full",
          bead ? "h-16 min-w-16 gap-2 px-5 text-base sm:min-w-36" : "h-12 min-w-12",
          "lg:min-w-0 lg:justify-end lg:gap-2 lg:px-3",
        )}
      >
        <span className={cn("hidden truncate lg:inline", bead && "sm:inline")}>{next.short}</span>
        <ChevronRightIcon className={bead ? "size-6" : "size-5"} />
      </Button>
    </div>
  );
}
