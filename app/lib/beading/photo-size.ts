// Photo to pattern's size planner (spec #60, decision 6): from the crop's shape, the stitch and a preset or a typed
// width, the grid's columns and rows. Pure. In the editor the size is the Design's own, so this is not asked.
import { MAX_CELLS, MAX_COLS, MAX_ROWS } from "./grid";
import type { PhotoStitch } from "./photo-pattern";
import { designBeadGeometry, planSize, type DesignBeadKey, type SizePlan, type SizeProblem } from "./sizing";
import { minCols, stitchLayout } from "./stitches";

/** Cells each preset aims for. Maximum is the largest grid that fits the limits. */
export const SIZE_PRESETS = { simple: 1350, balanced: 5000, detailed: 12_000, maximum: MAX_CELLS } as const;
export type SizePreset = keyof typeof SIZE_PRESETS;

/** A preset, or a width typed in beads. */
export type PatternSizeChoice = SizePreset | { cols: number };

/** `problem` is always null: the grid is within the limits. */
export type PatternSizePlan = SizePlan & {
  /**
   * Null when the grid is what was asked for. Otherwise the limit that was in the way, so the wizard can say why
   * the size differs: the columns were changed, or no grid within the limits has the photo's shape.
   */
  clamped: SizeProblem | null;
};

/**
 * Columns and rows that keep the photo's shape to within one bead, inside 150 columns, 1000 rows and 30 000 cells
 * and at least the stitch's fewest columns, with the cm readout `planSize` gives /designs/new.
 * RangeError unless `aspect` is a positive number.
 */
export function planPatternSize(input: {
  /** The framed photo's width / height. */
  aspect: number;
  stitch: PhotoStitch;
  bead: DesignBeadKey;
  choice: PatternSizeChoice;
  claspMm?: number;
}): PatternSizePlan {
  const { aspect, stitch, bead, choice, claspMm } = input;
  if (!(aspect > 0 && Number.isFinite(aspect))) throw new RangeError(`Crop aspect ${aspect} is not a positive number`);
  const { beadW, beadH } = designBeadGeometry(bead);
  // A 2 × 2 drawing gives the cell and what the stitch's stagger adds to it.
  const probe = stitchLayout({ stitch, cols: 2, rows: 2, beadW, beadH });
  const cell = probe.box(0);
  const staggerW = probe.width - 2 * cell.w;
  const staggerH = probe.height - 2 * cell.h;
  /** The rows that give `cols` columns the photo's shape. */
  const rowsFor = (cols: number) => Math.round(((cols * cell.w + staggerW) / aspect - staggerH) / cell.h);
  /** The rows the photo's shape asks for are within the row and cell limits. */
  const fits = (cols: number) => rowsFor(cols) <= MAX_ROWS && cols * rowsFor(cols) <= MAX_CELLS;

  const fewest = minCols({ stitch });
  /** The width whose cell count is nearest the target, among those that hold the photo's shape. */
  const presetCols = (target: number) => {
    let best: number | null = null;
    let bestOff = Infinity;
    for (let cols = fewest; cols <= MAX_COLS; cols++) {
      const off = Math.abs(cols * rowsFor(cols) - target);
      if (rowsFor(cols) >= 1 && fits(cols) && off < bestOff) {
        best = cols;
        bestOff = off;
      }
    }
    // None does: the photo is too tall (fewest columns) or too flat (most columns) for any grid.
    return best ?? (rowsFor(fewest) > MAX_ROWS ? fewest : MAX_COLS);
  };
  const wanted = typeof choice === "string" ? presetCols(SIZE_PRESETS[choice]) : Math.round(choice.cols);
  let cols = fewest;
  let clamped: SizeProblem | null = "too_small"; // also for NaN: nothing typed yet
  if (wanted >= fewest) {
    cols = Math.min(wanted, MAX_COLS);
    clamped = wanted > MAX_COLS ? "too_wide" : null;
  }
  // Narrow the pattern rather than squash the photo.
  while (cols > fewest && !fits(cols)) {
    clamped ??= rowsFor(cols) > MAX_ROWS ? "too_long" : "too_big";
    cols--;
  }
  let rows = rowsFor(cols);
  if (rows > MAX_ROWS) {
    rows = MAX_ROWS;
    clamped ??= "too_long";
  } else if (rows < 1) {
    rows = 1;
    clamped ??= "too_small";
  }
  return { ...planSize({ mode: "count", stitch, bead, cols, rows, claspMm }), clamped };
}
