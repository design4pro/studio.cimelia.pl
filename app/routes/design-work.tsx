// Bead Mode (spec #26, ticket #30) at /designs/:id/work, outside the app layout. The loader gives the user's design and
// its saved Progress; the screen keeps Progress with the reducer and saves it through `/designs/:id/tracker`
// (`designs.saveTracker`, ADR 0003). The markup lives in `app/components/bead-mode/`.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { data } from "react-router";
import { BeadModeView } from "~/components/bead-mode/bead-mode-view";
import { useBeadProgress } from "~/components/bead-mode/use-bead-progress";
import { beadMode, type Progress } from "~/lib/beading/bead-mode";
import { createGrid, decodeGrid, EMPTY } from "~/lib/beading/grid";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout, stitchRules } from "~/lib/beading/stitches";
import { strandWrap } from "~/lib/beading/strand-wrap";
import { toDesignStitch } from "~/lib/domain";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { storedProgress } from "~/server/inventory/designs";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-work";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.design.name ?? ""} · Cimelia` }];

/** The design as Bead Mode draws it, and its saved Progress (null until the Start corner is confirmed or a step is made). */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const doc = await inventory(getDb(), user.id).designs.get(params.id);
  if (!doc) throw data(null, { status: 404 });
  return {
    design: {
      id: doc.id,
      name: doc.name,
      stitch: toDesignStitch(doc.stitch),
      cols: doc.cols,
      rows: doc.rows,
      grid: doc.grid,
      colors: doc.palette.map((p) => p.hex),
      beadSize: doc.beadSize,
      beadShape: doc.beadShape,
      /** A save in the editor changes it: the screen starts again from the new design (see the `key` below). */
      revision: doc.revision,
    },
    progress: storedProgress(doc),
  };
}

export default function DesignWork({ loaderData }: Route.ComponentProps) {
  const { design, progress } = loaderData;
  return <BeadModeScreen key={design.revision} design={design} saved={progress} />;
}

function BeadModeScreen({ design, saved }: { design: Route.ComponentProps["loaderData"]["design"]; saved: Progress | null }) {
  const { t } = useTranslation();
  const { stitch, cols, rows } = design;

  const grid = useMemo(
    () => decodeGrid(design.grid, cols, rows, design.colors.length) ?? createGrid(cols, rows),
    [design.grid, cols, rows, design.colors.length],
  );
  const rules = useMemo(() => stitchRules(stitch, cols, rows), [stitch, cols, rows]);
  const mode = useMemo(() => beadMode(rules, grid), [rules, grid]);

  // A strand is drawn like text; its line length follows the width of the frame it is drawn in (the chart reports it).
  const [frameWidth, setFrameWidth] = useState(0);
  const layout = useMemo(() => {
    const { beadW, beadH } = designBeadGeometry({ beadSize: design.beadSize, beadShape: design.beadShape });
    const wrap = stitch === "stringing" ? strandWrap(frameWidth, beadW, beadH) : undefined;
    return stitchLayout({ stitch, cols, rows, beadW, beadH, wrap });
  }, [stitch, cols, rows, design.beadSize, design.beadShape, frameWidth]);

  const { progress, dispatch, status } = useBeadProgress({ designId: design.id, mode, saved });

  const lines = useMemo(() => rules.chart(progress.corner), [rules, progress.corner]);
  const filled = useMemo(() => lines.flatMap((line, i) => (line.cells.some((c) => grid.cells[c] !== EMPTY) ? [i] : [])), [lines, grid]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed only when the Done lines or the corner change.
  const doneLines = useMemo(() => lines.map((_, i) => mode.isDone(progress, i)), [lines, mode, progress.done]);
  const where = mode.where(progress);
  // Progress to confirm before a corner change throws it away: anything but the start of this corner.
  const start = mode.reduce(progress, { type: "reset" });

  const place =
    where.cell < 0
      ? null
      : {
          lineNumber: progress.line + 1,
          lineCount: lines.length,
          rows: where.rows,
          beadNumber: where.beadNumber,
          beadCount: where.beadCount,
          direction: where.dir,
          showDirection: stitch === "peyote" || stitch === "brick",
          lineDone: where.lineDone,
          firstLine: progress.line === filled[0],
          lastLine: progress.line === filled[filled.length - 1],
          atStart: progress.line === filled[0] && where.beadNumber === 1,
          atEnd: progress.line === filled[filled.length - 1] && where.beadNumber === where.beadCount,
        };
  const hasProgress = progress.line !== start.line || progress.bead !== start.bead || progress.done !== start.done;

  return (
    <BeadModeView
      design={{ id: design.id, name: design.name, stitch, meta: `${t(`designs.stitch.${stitch}`)} · ${design.beadSize}` }}
      chart={{
        layout,
        shape: design.beadShape,
        cells: grid.cells,
        colors: design.colors,
        lines,
        doneLines,
        currentLine: progress.line,
        currentCell: where.cell,
        onFrameWidth: setFrameWidth,
      }}
      place={place}
      corner={progress.corner}
      corners={mode.corners}
      hasProgress={hasProgress}
      firstOpen={saved === null}
      saveStatus={status}
      onPrevBead={() => dispatch({ type: "prevBead" })}
      onNextBead={() => dispatch({ type: "nextBead" })}
      onPrevLine={() => dispatch({ type: "prevLine" })}
      onNextLine={() => dispatch({ type: "nextLine" })}
      onDoneChange={(done) => dispatch({ type: "setDone", done })}
      onMove={(dir) => dispatch({ type: "move", dir })}
      onCornerChange={(corner) => {
        dispatch({ type: "setCorner", corner });
        // The first open confirms the corner even when it is the default one: that is a Progress worth saving.
        if (saved === null) dispatch({ type: "touch" });
      }}
      onReset={() => dispatch({ type: "reset" })}
    />
  );
}
