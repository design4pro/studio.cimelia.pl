// Bead Mode (spec #26, ticket #30) at /designs/:id/work, outside the app layout.
//
// PLACEHOLDER from stylist: the loader returns a fixture design and the component keeps Progress in local state with
// the reducer. `builder` replaces the loader (the user's design and saved Progress), saves Progress through
// `designs.saveTracker` and reloads it on focus. The markup lives in `app/components/bead-mode/`.
import { useMemo, useReducer } from "react";
import { useTranslation } from "react-i18next";
import { BeadModeView } from "~/components/bead-mode/bead-mode-view";
import { beadMode, type Progress } from "~/lib/beading/bead-mode";
import { createGrid, decodeGrid, EMPTY, encodeGrid, MASK_ALPHABET, maskLength } from "~/lib/beading/grid";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout, stitchRules } from "~/lib/beading/stitches";
import { type BeadShapeForDesign, type DesignStitch, toDesignStitch } from "~/lib/domain";
import { requireUser } from "~/server/session";
import type { Route } from "./+types/design-work";

export const meta: Route.MetaFunction = ({ loaderData }) => [{ title: `${loaderData?.design.name ?? ""} · Cimelia` }];

/** PLACEHOLDER: fixture props. `?stitch=loom|peyote|brick|stringing`, `?progress=1` (a place and Done lines), `?empty=1`. */
export async function loader({ params, request, context }: Route.LoaderArgs) {
  requireUser(context);
  const url = new URL(request.url);
  const stitch = toDesignStitch(url.searchParams.get("stitch") ?? "peyote");
  const design = fixtureDesign(params.id, stitch, url.searchParams.get("empty") === "1");
  const progress = url.searchParams.get("progress") === "1" ? fixtureProgress(design) : null;
  return { design, progress };
}

export default function DesignWork({ loaderData }: Route.ComponentProps) {
  const { t } = useTranslation();
  const { design } = loaderData;
  const { stitch, cols, rows } = design;

  const grid = useMemo(
    () => decodeGrid(design.grid, cols, rows, design.colors.length) ?? createGrid(cols, rows),
    [design.grid, cols, rows, design.colors.length],
  );
  const rules = useMemo(() => stitchRules(stitch, cols, rows), [stitch, cols, rows]);
  const mode = useMemo(() => beadMode(rules, grid), [rules, grid]);
  const layout = useMemo(() => {
    const { beadW, beadH } = designBeadGeometry({ beadSize: design.beadSize, beadShape: design.beadShape });
    return stitchLayout({ stitch, cols, rows, beadW, beadH });
  }, [stitch, cols, rows, design.beadSize, design.beadShape]);

  const [progress, dispatch] = useReducer(mode.reduce, loaderData.progress, (raw): Progress => {
    const result = mode.normalise(raw);
    return result.ok ? result.progress : mode.initial();
  });

  const lines = useMemo(() => rules.chart(progress.corner), [rules, progress.corner]);
  const filled = useMemo(() => lines.flatMap((line, i) => (line.cells.some((c) => grid.cells[c] !== EMPTY) ? [i] : [])), [lines, grid]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recomputed only when the Done lines or the corner change.
  const doneLines = useMemo(() => lines.map((_, i) => mode.isDone(progress, i)), [lines, mode, progress.done]);
  const where = mode.where(progress);
  const initial = mode.initial();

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
  const hasProgress = progress.line !== initial.line || progress.bead !== initial.bead || /[^A]/.test(progress.done);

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
      }}
      place={place}
      corner={progress.corner}
      corners={mode.corners}
      hasProgress={hasProgress}
      firstOpen={loaderData.progress === null}
      saveStatus="saved"
      onPrevBead={() => dispatch({ type: "prevBead" })}
      onNextBead={() => dispatch({ type: "nextBead" })}
      onPrevLine={() => dispatch({ type: "prevLine" })}
      onNextLine={() => dispatch({ type: "nextLine" })}
      onDoneChange={(done) => dispatch({ type: "setDone", done })}
      onCornerChange={(corner) => dispatch({ type: "setCorner", corner })}
      onReset={() => dispatch({ type: "reset" })}
    />
  );
}

/** PLACEHOLDER: a small diamond band in four colours, sized like a real bracelet of each stitch. */
function fixtureDesign(id: string, stitch: DesignStitch, empty: boolean) {
  const [cols, rows] = stitch === "stringing" ? [1, 120] : stitch === "loom" ? [15, 48] : stitch === "brick" ? [14, 40] : [14, 36];
  const grid = createGrid(cols, rows);
  if (!empty) {
    for (let k = 0; k < rows; k++)
      for (let c = 0; c < cols; c++) {
        const d = Math.abs(c - (cols - 1) / 2) + Math.abs((k % 14) - 6.5);
        grid.cells[k * cols + c] = stitch === "stringing" ? [0, 0, 1, 2, 3, 2, 1][k % 7] : d < 3 ? 3 : d < 5 ? 2 : d < 7 ? 1 : 0;
      }
  }
  const beadShape: BeadShapeForDesign = stitch === "peyote" || stitch === "brick" ? "cylinder" : "round";
  return {
    id,
    name: "Desert rose cuff",
    stitch,
    cols,
    rows,
    grid: encodeGrid(grid),
    colors: ["#f3ead8", "#c98a6b", "#7b2f3b", "#1f2a44"],
    beadSize: "11/0",
    beadShape,
  };
}

/** PLACEHOLDER: Line 7, bead 5, the first six Lines done (a strand: bead 30). */
function fixtureProgress(design: ReturnType<typeof fixtureDesign>) {
  if (design.stitch === "stringing") return { line: 0, bead: 29 };
  const rules = stitchRules(design.stitch, design.cols, design.rows);
  const count = rules.chart(rules.startCorners[0]).length;
  return { line: 6, bead: 4, done: MASK_ALPHABET[63] + "A".repeat(maskLength(count) - 1) };
}
