// Bead Mode (spec #26, ticket #30) at /designs/:id/work, outside the app layout. The loader gives the user's design and
// its saved Progress; the screen keeps Progress with the reducer and saves it through `/designs/:id/tracker`
// (`designs.saveTracker`, ADR 0003). The markup lives in `app/components/bead-mode/`.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { data } from "react-router";
import { BeadList, type BeadListRow } from "~/components/bead-mode/bead-list";
import { BeadModeView } from "~/components/bead-mode/bead-mode-view";
import { BeadViewControls } from "~/components/bead-mode/bead-view-controls";
import { DeductionActions, type DeductionView } from "~/components/bead-mode/deduction-actions";
import { ShoppingActions } from "~/components/bead-mode/shopping-actions";
import { useFullscreen, useKeepAwake } from "~/components/bead-mode/use-bead-device";
import { useBeadProgress } from "~/components/bead-mode/use-bead-progress";
import { beadMode, type Progress } from "~/lib/beading/bead-mode";
import { screenDirection } from "~/lib/beading/bead-view";
import { countColors, createGrid, decodeGrid, EMPTY } from "~/lib/beading/grid";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout, stitchRules } from "~/lib/beading/stitches";
import { strandWrap } from "~/lib/beading/strand-wrap";
import { wordChart } from "~/lib/beading/word-chart";
import { toDesignStitch } from "~/lib/domain";
import { getDb } from "~/server/db/client";
import { inventory } from "~/server/inventory";
import { storedProgress } from "~/server/inventory/designs";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-work";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.design.name ?? ""} · Cimelia` }];

/**
 * The design as Bead Mode draws it, its saved Progress (null until the Start corner is confirmed or a step is made),
 * and the bead list: what the design needs, has and lacks per colour (ticket #33). Both reads are scoped to the
 * signed-in user; another user's design is a 404 before any materials are read.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const user = requireUser(context);
  const inv = inventory(getDb(), user.id);
  const doc = await inv.designs.get(params.id);
  if (!doc) throw data(null, { status: 404 });
  const { rows, deduction } = await inv.designs.materials(params.id);
  // `materials` lists the palette colours that hold at least one bead, in palette order: pair each with its swatch.
  const grid = decodeGrid(doc.grid, doc.cols, doc.rows, doc.palette.length);
  const counts = grid ? countColors(grid, doc.palette.length) : [];
  const usedHex = doc.palette.flatMap((p, i) => (counts[i] > 0 ? [p.hex] : []));
  // The two lists have the same length by construction; the fallback only keeps the type honest.
  return {
    design: {
      id: doc.id,
      name: doc.name,
      stitch: toDesignStitch(doc.stitch),
      cols: doc.cols,
      rows: doc.rows,
      grid: doc.grid,
      /** Palette order is the cell value: entry v is the colour of cells holding v. */
      palette: doc.palette.map((p) => ({ symbol: p.symbol, hex: p.hex, label: p.label, code: p.kind === "bead" ? p.code : null })),
      beadSize: doc.beadSize,
      beadShape: doc.beadShape,
      /** A save in the editor changes it: the screen starts again from the new design (see the `key` below). */
      revision: doc.revision,
    },
    progress: storedProgress(doc),
    materials: rows.map((row, i): BeadListRow => ({ ...row, hex: usedHex[i] ?? "#808080" })),
    deduction: deduction ? { createdAt: deduction.createdAt.toISOString(), differs: deduction.differs, lines: deduction.lines } : null,
  };
}

export default function DesignWork({ loaderData }: Route.ComponentProps) {
  const { design, progress, materials, deduction } = loaderData;
  return <BeadModeScreen key={design.revision} design={design} saved={progress} materials={materials} deduction={deduction} />;
}

function BeadModeScreen({
  design,
  saved,
  materials,
  deduction,
}: {
  design: Route.ComponentProps["loaderData"]["design"];
  saved: Progress | null;
  materials: readonly BeadListRow[];
  deduction: DeductionView | null;
}) {
  const { t } = useTranslation();
  const { stitch, cols, rows } = design;

  const colors = useMemo(() => design.palette.map((p) => p.hex), [design.palette]);
  const grid = useMemo(
    () => decodeGrid(design.grid, cols, rows, design.palette.length) ?? createGrid(cols, rows),
    [design.grid, cols, rows, design.palette.length],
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

  // The view as shown on this Line (auto-turn adds a half turn on reversed Lines): the chart is drawn with it, and the
  // direction label is the Line's reading direction after it. Progress itself stays in chart terms.
  const shown = mode.effectiveView(progress);
  const wordLines = useMemo(
    () =>
      wordChart(
        lines,
        grid.cells,
        design.palette.map((p) => p.symbol),
      ),
    [lines, grid, design.palette],
  );
  const legend = useMemo(() => {
    const counts = new Array<number>(design.palette.length).fill(0);
    for (const v of grid.cells) if (v >= 0 && v < counts.length) counts[v]++;
    return design.palette.flatMap((p, i) => (counts[i] > 0 ? [{ ...p, count: counts[i] }] : []));
  }, [design.palette, grid]);
  const fullscreen = useFullscreen();
  useKeepAwake();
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
          direction: screenDirection(where.dir === "ltr" ? "right" : "left", shown.rotate, shown.flip),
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
        colors,
        lines,
        doneLines,
        currentLine: progress.line,
        currentCell: where.cell,
        rotate: shown.rotate,
        flip: shown.flip,
        onFrameWidth: setFrameWidth,
      }}
      view={progress.view}
      wordChart={{ lines: wordLines, doneLines, currentLine: progress.line, legend }}
      viewControls={
        <BeadViewControls
          view={progress.view}
          rotate={progress.rotate}
          flip={progress.flip}
          autoTurn={progress.autoTurn}
          strand={stitch === "stringing"}
          canAutoTurn={stitch === "peyote" || stitch === "brick"}
          fullscreen={fullscreen}
          onChange={(patch) => dispatch({ type: "setView", ...patch })}
        />
      }
      place={place}
      corner={progress.corner}
      corners={mode.corners}
      hasProgress={hasProgress}
      firstOpen={saved === null}
      saveStatus={status}
      aside={
        <BeadList
          rows={materials}
          actions={
            <div className="flex flex-col gap-3">
              <ShoppingActions designId={design.id} />
              <DeductionActions designId={design.id} rows={materials} deduction={deduction} />
            </div>
          }
        />
      }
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
