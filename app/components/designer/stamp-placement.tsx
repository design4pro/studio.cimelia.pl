// Placing a Stamp in the editor (issue #255): where the preview is, what a press does, and the bar that says so. The
// rules are `planStamp`'s.
import { StampIcon, XIcon } from "lucide-react";
import { type Dispatch, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { MAX_COLORS } from "~/lib/beading/grid";
import { fringeRowsOf } from "~/lib/beading/stitches";
import type { EditorAction, EditorState } from "~/lib/designer/editor-state";
import { type PlacingStamp, planStamp, type StampRefusal } from "~/lib/designer/stamp-place";
import { cn } from "~/lib/utils";
import type { CursorReason, StrokePhase } from "./grid-canvas";

const REFUSALS = {
  stamp: "designs.stamps.place.refused.stamp",
  "body-only": "designs.stamps.place.refused.body",
  "fringe-only": "designs.stamps.place.refused.fringe",
  empty: "designs.stamps.place.refused.empty",
  "palette-full": "designs.stamps.place.refused.palette",
} as const satisfies Record<StampRefusal, string>;

/**
 * The Stamp being placed, or none. While there is one, the grid previews it at `at` (the pointer or the keyboard
 * cursor), a press shows it there, a drag moves it and the release puts it down. It stays in hand for the next place,
 * until `stop`, Escape or another tool.
 */
export function useStampPlacement(state: EditorState, dispatch: Dispatch<EditorAction>) {
  const { t } = useTranslation();
  const [stamp, setStamp] = useState<PlacingStamp | null>(null);
  const [at, setAt] = useState(-1);
  // Read by the press and release handlers, which keep their identity through a stroke.
  const stateRef = useRef(state);
  stateRef.current = state;

  const start = useCallback((next: PlacingStamp) => {
    setStamp(next);
    setAt(-1);
  }, []);
  const stop = useCallback(() => setStamp(null), []);
  const refusalText = useCallback((refusal: StampRefusal) => t(REFUSALS[refusal], { max: MAX_COLORS }), [t]);

  // A tool key puts the Stamp away, like a press on the tool bar.
  const toolRef = useRef(state.tool);
  useEffect(() => {
    if (toolRef.current !== state.tool) stop();
    toolRef.current = state.tool;
  }, [state.tool, stop]);

  const placing = stamp !== null;
  useEffect(() => {
    if (!placing) return;
    // Capture phase: Escape puts the Stamp away before the editor's own Escape, which clears the Selection.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, [role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      e.preventDefault();
      stop();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [placing, stop]);

  const plan = useMemo(
    () => (stamp && at >= 0 ? planStamp({ stitch: state.stitch, drop: state.drop, doc: state.doc }, stamp, at) : null),
    [stamp, at, state.stitch, state.drop, state.doc],
  );

  const onStroke = useCallback(
    (phase: StrokePhase, cell: number) => {
      if (phase === "start" || phase === "move") return setAt(cell);
      // Put down (or taken away): the outline goes, so the beads show as they are now.
      setAt(-1);
      if (phase !== "end" || cell < 0 || !stamp) return;
      const { refusal } = planStamp(stateRef.current, stamp, cell);
      if (refusal) toast.error(refusalText(refusal), { id: "stamp-refused" });
      else dispatch({ type: "placeStamp", stamp, at: cell });
    },
    [stamp, dispatch, refusalText],
  );

  /** The keyboard cursor takes the preview along. After Space ("paint") the outline stays away, as after a click. */
  const onCursor = useCallback((cell: number, reason: CursorReason) => {
    if (reason === "move") setAt(cell);
  }, []);

  // A Fringe Stamp on a Design with no Fringe can go nowhere: say so before the first press.
  const noFringe =
    stamp?.fromFringe && fringeRowsOf({ stitch: state.stitch, rows: state.doc.grid.rows, fringeRows: state.doc.fringeRows }) === 0;
  const hint = !stamp
    ? ""
    : noFringe
      ? t("designs.stamps.place.noFringe")
      : plan?.refusal
        ? refusalText(plan.refusal)
        : t(stamp.fromFringe ? "designs.stamps.place.hintFringe" : "designs.stamps.place.hint");

  return {
    stamp,
    preview: plan && plan.refusal === undefined ? plan.beads : null,
    hint,
    // The keys are worth saying only while nothing is in the way.
    keys: !noFringe && !plan?.refusal,
    start,
    stop,
    onStroke,
    onCursor,
    onHover: setAt,
  };
}

/** Says which Stamp is in hand and why it may not go where it points, and puts it away. Under the grid, covering no bead. */
export function StampPlacementBar({
  name,
  hint,
  keys,
  onStop,
  className,
}: {
  name: string;
  hint: string;
  /** Whether to add how the keyboard places it; hidden on touch. */
  keys: boolean;
  onStop: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t("designs.stamps.place.label")}
      className={cn("flex items-center gap-3 border-t bg-background py-1.5 pr-2 pl-3", className)}
    >
      <StampIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      {/* Room for the name and two lines of hint (three on a phone), so the bar keeps its height as the hint changes under
          a moving pointer, and the grid above it does not move. */}
      <div className="flex min-h-13 min-w-0 flex-1 flex-col justify-center max-sm:min-h-17">
        <p className="truncate text-sm font-medium">{t("designs.stamps.place.title", { name })}</p>
        <p className="text-xs text-pretty text-muted-foreground" aria-live="polite">
          {hint}
          {keys && <span className="pointer-coarse:hidden"> {t("designs.stamps.place.keys")}</span>}
        </p>
      </div>
      <Button variant="outline" size="sm" className="shrink-0" aria-keyshortcuts="Escape" onClick={onStop}>
        <XIcon data-icon="inline-start" />
        {t("designs.stamps.place.stop")}
      </Button>
    </section>
  );
}
