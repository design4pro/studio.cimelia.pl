// The Fringe of a brick design (spec #137, ticket #147; ADR 0010, claim D14). Pure.
//
// The last `fringeRows` grid rows of a brick design are its Fringe: one straight, unstaggered Fringe strand under each bead
// of the body's bottom row (one per column, at every Drop count), read top to bottom, an empty cell ending it early. The
// rows above are the body. Loom, peyote and stringing have no Fringe.
import type { Edges } from "~/lib/beading/grid";
import type { DesignStitch } from "~/lib/domain";
import type { ChartRow } from "./index";

/**
 * What is wrong with a Fringe length (ADR 0010), or null: a brick design has it, and at least one body row stays above
 * it. The one rule for "a body row stays": the service asks it of a save against the stored stitch, the schema of a design
 * file against the file's, and the rules below of every resize and of the length they read.
 */
export function fringeProblem(stitch: DesignStitch, rows: number, fringeRows: number): string | null {
  if (fringeRows === 0) return null;
  if (stitch !== "brick") return "Only a brick design has Fringe";
  return fringeRows >= rows ? "Fringe leaves no body row" : null;
}

/**
 * How many of the last grid rows are Fringe: the stored count for a brick design, whole and at least 0, and at most
 * rows − 1 (a body row always stays: a count `fringeProblem` refuses is cut back to the longest it allows; the schemas
 * refuse the rest). 0 for every other stitch and for an absent count.
 */
export function fringeRowsOf(input: { stitch: DesignStitch; rows: number; fringeRows?: number }): number {
  if (input.stitch !== "brick") return 0;
  const fringe = Math.max(0, Math.trunc(input.fringeRows ?? 0));
  if (!Number.isFinite(fringe)) return 0;
  return fringeProblem("brick", input.rows, fringe) === null ? fringe : Math.max(0, input.rows - 1);
}

/**
 * The Fringe length after a resize (ADR 0010 "How does resize work?"). Rows added or removed at the bottom edge of a brick
 * design with Fringe change the Fringe length, never below 0, so a body row never turns into Fringe; the other edges leave it
 * alone. A design with no Fringe stays with none (its bottom rows are body rows), and so does every other stitch.
 */
export function fringeAfterResize(input: { stitch: DesignStitch; rows: number; fringeRows?: number }, edges: Edges): number {
  const fringe = fringeRowsOf(input);
  return fringe === 0 ? 0 : Math.max(0, fringe + edges.bottom);
}

/**
 * How many Fringe strands have a bead below an empty cell (`cells[i]` is -1 for an empty cell). Such beads are counted
 * (Palette, stats, materials) but never read (`readCells`), so the editor says so. A strand that only ends early has none.
 */
export function fringeGapStrands(
  input: { stitch: DesignStitch; cols: number; rows: number; fringeRows?: number },
  cells: ArrayLike<number>,
): number {
  const fringe = fringeRowsOf(input);
  const { cols, rows } = input;
  let strands = 0;
  for (let c = 0; fringe > 0 && c < cols; c++) {
    let gap = false;
    for (let k = rows - fringe; k < rows; k++) {
      if (cells[k * cols + c] < 0) gap = true;
      else if (gap) {
        strands++;
        break;
      }
    }
  }
  return strands;
}

/**
 * The cells of `line` that are read, in pick-up order, given which cells hold a bead (`cells[i]` is -1 for an empty
 * cell). A Fringe strand ends at its first empty cell, so the beads below a gap are not read; every other Line is read
 * whole, empty cells included.
 */
export function readCells(line: ChartRow, cells: ArrayLike<number>): Int32Array {
  if (line.strand === undefined) return line.cells;
  const end = line.cells.findIndex((cell) => cells[cell] < 0);
  return end < 0 ? line.cells : line.cells.subarray(0, end);
}
