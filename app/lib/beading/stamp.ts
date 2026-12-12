// Stamps (issue #253, spec #247): a named motif saved per user for one Stitch and Drop count. Pure.
//
// The cells are a grid string (./grid) of cols × rows whose indexes point at the Stamp's own colours. They start on a
// stagger boundary, so placing the Stamp in the steps resize follows keeps the stagger of every bead.
import { resizeStep } from "~/lib/designer/resize";
import type { DesignStitch } from "~/lib/domain";
import { MAX_LABEL } from "~/lib/schemas";
import { stripControls } from "./palette";

/**
 * One colour of a Stamp. A bead entry keeps brand, code, hex and name beside the bead id, so that deleting the Bead is
 * never blocked by a Stamp and the colour is still there afterwards.
 */
export type StampColor =
  | { kind: "bead"; beadId: string; hex: string; brand: string | null; code: string | null; label: string }
  | { kind: "custom"; hex: string; label: string };

/**
 * The label of a custom colour made from another label, which may be longer than a custom colour's: cut to fit (a halved
 * surrogate pair is then dropped by `stripControls`), and the hex when nothing is left.
 */
export function customLabel(label: string, hex: string): string {
  return stripControls(label.slice(0, MAX_LABEL)).trim() || hex;
}

/** What a bead colour whose Bead is gone comes back as: a custom colour a Design can take, from the copy it kept. */
export function orphanColor({ hex, label }: { hex: string; label: string }): Extract<StampColor, { kind: "custom" }> {
  return { kind: "custom", hex, label: customLabel(label, hex) };
}

/**
 * Which rows of its Design a cut takes: the body's, the Fringe's (the last `fringeRows` rows, ADR 0010), or both, which no
 * Stamp may, as no row move does. A Design with no Fringe is all body.
 */
export function cutRegion(cut: { designRows: number; fringeRows: number; row: number; rows: number }): "body" | "fringe" | "both" {
  const body = cut.designRows - cut.fringeRows;
  if (cut.row + cut.rows <= body) return "body";
  return cut.row >= body ? "fringe" : "both";
}

/** A cut of a Design's grid: `col` and `row` of its top left cell there, and its own cols × rows cells. */
export type StampCut = {
  stitch: DesignStitch;
  drop: number;
  col: number;
  row: number;
  cols: number;
  rows: number;
  cells: string;
  fromFringe: boolean;
};

/**
 * The cut widened to the left and top, with empty cells, to the stagger boundary at or before it: the steps of a resize
 * at those edges (brick even rows and multiples of the Drop count in columns, peyote multiples of 2 × Drop count in
 * columns, loom and stringing any). Fringe rows hang straight, so a cut from them needs no row padding.
 */
export function padToStagger({ stitch, drop, col, row, cols, rows, cells, fromFringe }: StampCut): {
  cols: number;
  rows: number;
  cells: string;
} {
  const left = col % resizeStep(stitch, drop, "left");
  const top = fromFringe ? 0 : row % resizeStep(stitch, drop, "top");
  const lines = Array.from({ length: rows }, (_, k) => ".".repeat(left) + cells.slice(k * cols, (k + 1) * cols));
  return { cols: cols + left, rows: rows + top, cells: ".".repeat((cols + left) * top) + lines.join("") };
}
