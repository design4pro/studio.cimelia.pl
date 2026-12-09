import { PencilIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { SaveStatus } from "~/components/designer/types";
import { Button } from "~/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import type { BeadView, ScreenDir } from "~/lib/beading/bead-mode";
import type { Corner, StartMethod } from "~/lib/beading/stitches";
import type { DesignStitch } from "~/lib/domain";
import { formatNumber } from "~/lib/format";
import { BeadChart, type BeadChartProps } from "./bead-chart";
import { BeadControls, type BeadPlace } from "./bead-controls";
import { BeadModeTopBar } from "./bead-mode-top-bar";
import { BeadWordChart, type BeadWordChartProps } from "./bead-word-chart";
import { ResetProgressDialog } from "./reset-progress-dialog";
import { StartCornerDialog } from "./start-corner-dialog";
import { useBeadInput } from "./use-bead-input";

export type BeadModeViewProps = {
  design: {
    id: string;
    name: string;
    stitch: DesignStitch;
    /** Shown under the name from `sm`, e.g. "Peyote · 11/0 cylinder". */
    meta?: string;
  };
  /** The chart's drawing props; the view adds the accessible labels. */
  chart: Omit<BeadChartProps, "label" | "regionLabel" | "className">;
  /** Which of the chart, the word chart or both (split) is shown. Rotate and flip are in `chart`; the word chart ignores them. */
  view: BeadView;
  /** The word chart's data; the view adds the accessible label. */
  wordChart: Omit<BeadWordChartProps, "label" | "className">;
  /** Where the place is; null when the design holds no bead (an empty state is shown instead). */
  place: BeadPlace | null;
  /** The Start corner of the Progress, and the stitch's valid corners (`beadMode(...).corners`). */
  corner: Corner;
  corners: readonly Corner[];
  /** The Start method Progress reads as and the stitch's valid ones (`beadMode(...).methods`; none for loom and stringing). */
  method: StartMethod | undefined;
  methods: readonly StartMethod[];
  /** A step taken or a Done line marked: a corner or method change then asks before it resets them. */
  hasProgress: boolean;
  /** No saved Progress yet: the Start setup opens on first render (only when there is a corner or a method to pick). */
  firstOpen: boolean;
  saveStatus?: SaveStatus;
  /** Ticket #32: rotate, flip and the view switch, shown in the top bar. */
  viewControls?: ReactNode;
  /**
   * The bead list (ticket #33): above the controls in the side column from `lg`, and below `lg` its own button at the
   * top of the bottom panel. The slot is not hidden: the list decides what it shows at each size.
   */
  aside?: ReactNode;
  onPrevBead: () => void;
  onNextBead: () => void;
  onPrevLine: () => void;
  onNextLine: () => void;
  onDoneChange: (done: boolean) => void;
  /** An arrow key, or a swipe on the controls, as a direction on screen (the reducer's `move`). */
  onMove: (dir: ScreenDir) => void;
  /**
   * The picked Start corner and Start method. On first open it is called with the confirmed ones even when they are
   * the defaults, so the caller can save Progress and end the setup; otherwise only when one of them differs (the
   * reducer's `setCorner` and `setMethod`, which reset the place and the Done lines and keep the view).
   */
  onStartChange: (corner: Corner, method: StartMethod | undefined) => void;
  /** Confirmed Reset progress (the reducer's `reset`). */
  onReset: () => void;
};

/**
 * Bead Mode, full screen outside the app layout. Top bar; the chart fills the rest; the controls sit in a bottom
 * panel (portrait tablet, phone) or a right column from `lg` (landscape tablet, desktop), at the bottom of it,
 * where the hands are. Presentational: the route holds Progress and passes the place and the callbacks.
 */
export function BeadModeView({
  design,
  chart,
  view,
  wordChart,
  place,
  corner,
  corners,
  method,
  methods,
  hasProgress,
  firstOpen,
  saveStatus,
  viewControls,
  aside,
  onPrevBead,
  onNextBead,
  onPrevLine,
  onNextLine,
  onDoneChange,
  onMove,
  onStartChange,
  onReset,
}: BeadModeViewProps) {
  const { t, i18n } = useTranslation();
  const swipe = useBeadInput(onMove, place !== null);
  const pickable = corners.length > 1 || methods.length > 1;
  const [setupOpen, setSetupOpen] = useState(firstOpen && pickable && place !== null);
  const [setupFirst, setSetupFirst] = useState(firstOpen);
  const [resetOpen, setResetOpen] = useState(false);
  const strand = chart.layout.kind === "strand";
  const n = (v: number) => formatNumber(v, i18n.language, 0);

  const gridLabel = t("beadMode.chart.label", { cols: n(chart.layout.cols), rows: n(chart.layout.rows), line: n(place?.lineNumber ?? 0) });
  const label = strand
    ? t("beadMode.chart.strandLabel", { count: n(chart.layout.cols * chart.layout.rows) })
    : chart.group && chart.group.length > 1
      ? `${gridLabel} ${t("beadMode.chart.groupLabel")}`
      : gridLabel;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <BeadModeTopBar
        backTo={`/designs/${design.id}`}
        name={design.name}
        meta={design.meta}
        saveStatus={saveStatus}
        corner={corner}
        cornerPickable={pickable && place !== null}
        onCornerClick={() => setSetupOpen(true)}
        onResetClick={() => setResetOpen(true)}
        viewControls={viewControls}
      />

      {place === null ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyTitle>{t("beadMode.empty.title")}</EmptyTitle>
            <EmptyDescription>{t("beadMode.empty.description")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild>
              <Link to={`/designs/${design.id}`}>
                <PencilIcon data-icon="inline-start" />
                {t("beadMode.empty.action")}
              </Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
            {view !== "word" && (
              <BeadChart
                {...chart}
                label={label}
                regionLabel={t("beadMode.chart.region")}
                className={view === "split" ? "flex-[3]" : "flex-1"}
              />
            )}
            {view !== "chart" && (
              <BeadWordChart
                {...wordChart}
                label={t("beadMode.wordChart.region")}
                className={view === "split" ? "flex-[2] border-t md:border-t-0 md:border-l" : "flex-1"}
              />
            )}
          </div>
          <aside
            {...swipe}
            className="flex shrink-0 touch-none flex-col gap-4 border-t bg-background px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4 lg:w-80 lg:justify-end lg:overflow-y-auto lg:border-t-0 lg:border-l lg:p-4 xl:w-96"
          >
            {aside && <div className="min-h-0 lg:flex-1">{aside}</div>}
            <BeadControls
              place={place}
              strand={strand}
              onPrevBead={onPrevBead}
              onNextBead={onNextBead}
              onPrevLine={onPrevLine}
              onNextLine={onNextLine}
              onDoneChange={onDoneChange}
            />
          </aside>
        </div>
      )}

      {pickable && (
        <StartCornerDialog
          open={setupOpen}
          onOpenChange={(open) => {
            setSetupOpen(open);
            if (!open) setSetupFirst(false);
          }}
          corners={corners}
          corner={corner}
          methods={methods}
          method={method}
          hasProgress={hasProgress}
          firstOpen={setupFirst}
          onConfirm={onStartChange}
        />
      )}
      <ResetProgressDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        onConfirm={() => {
          onReset();
          setResetOpen(false);
        }}
      />
    </div>
  );
}
