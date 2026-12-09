// The resize dialog's rules (plan §3.15.7, B6; spec #137, ADR 0010 "How does resize work?"). Pure; the dialog shows what
// this says. Which step each edge moves in comes from the stitch and its Drop count and matches `resizeAllowed` of the
// stitch rules, which the reducer asks again before it changes anything.
import { MAX_CELLS, MAX_COLS, MAX_ROWS, type Edges } from "~/lib/beading/grid";
import { dropOf, fringeAfterResize, fringeProblem, minCols, stitchRules } from "~/lib/beading/stitches";
import type { Stitch } from "~/lib/domain";

export type Edge = keyof Edges;
export type Change = "add" | "remove";

/**
 * Why a resize can't be applied, or null when it can. "pairs": a count that is not a multiple of the edge's step.
 * "noBody": the resize of a brick design with Fringe would leave no body row (ADR 0010).
 */
export type Problem = "count" | "pairs" | "tooBig" | "tooSmall" | "noBody" | null;

/**
 * The step the count of an edge moves in: peyote's left edge 2 × Drop count (a Stitch group shifted by one would flip
 * the stagger), its right edge the Drop count (whole Stitch groups); brick's top edge in pairs of rows; every other
 * edge one at a time. Loom and stringing have no Drop count.
 */
export function resizeStep(stitch: Stitch, drop: number, edge: Edge): number {
  const n = dropOf(stitch, drop);
  if (stitch === "peyote") return edge === "left" ? 2 * n : edge === "right" ? n : 1;
  if (stitch === "brick") return edge === "top" ? 2 : edge === "left" || edge === "right" ? n : 1;
  return 1;
}

/** The count a stepper click lands on: a multiple of `step` (up for +1, down for −1), never under one step. */
export function snapCount(n: number, step: number, dir: 1 | -1): number {
  const next = n % step !== 0 ? (dir > 0 ? Math.ceil(n / step) : Math.floor(n / step)) * step : n + dir * step;
  return Math.max(step, next);
}

/** The edges for one resize: `count` rows or columns added (positive) or removed (negative) at one edge. */
export function resizeEdges(edge: Edge, change: Change, count: number): Edges {
  const edges: Edges = { top: 0, bottom: 0, left: 0, right: 0 };
  edges[edge] = change === "add" ? count : -count;
  return edges;
}

/**
 * What one resize makes of the design. `fringeRows` is the brick design's Fringe length: the bottom edge moves it (rows added
 * or removed there are Fringe rows, never below 0), the other edges leave it, and no resize may leave no body row, so a body
 * row never turns into Fringe and the other way round (ADR 0010).
 */
export function checkResize(input: {
  stitch: Stitch;
  drop: number;
  cols: number;
  rows: number;
  fringeRows?: number;
  countText: string;
  edge: Edge;
  change: Change;
}): { next: { cols: number; rows: number; fringeRows: number } | null; problem: Problem } {
  const { stitch, cols, rows, countText, edge, change } = input;
  const drop = dropOf(stitch, input.drop);
  const count = Number(countText);
  if (!/^\d+$/.test(countText.trim()) || !Number.isInteger(count) || count < 1) return { next: null, problem: "count" };
  const edges = resizeEdges(edge, change, count);
  const fringe = { stitch, rows, fringeRows: input.fringeRows };
  const next = {
    cols: cols + edges.left + edges.right,
    rows: rows + edges.top + edges.bottom,
    fringeRows: fringeAfterResize(fringe, edges),
  };
  if (next.cols < minCols({ stitch, drop }) || next.rows < 1) return { next, problem: "tooSmall" };
  if (fringeProblem(stitch, next.rows, next.fringeRows) !== null) return { next, problem: "noBody" };
  if (!stitchRules({ stitch, cols, rows, drop, fringeRows: input.fringeRows }).resizeAllowed(edges)) return { next, problem: "pairs" };
  if (next.cols > MAX_COLS || next.rows > MAX_ROWS || next.cols * next.rows > MAX_CELLS) return { next, problem: "tooBig" };
  return { next, problem: null };
}

/**
 * The Fringe length control (ADR 0010, #148): `countText` is the length wanted, 0 for none. The Fringe is set by adding or
 * removing rows at the bottom, so the new rows are the body's rows plus the length. `problem`: "count" for text that is not a
 * whole number of 0 or more, "tooBig" for a grid over the row or cell limit.
 */
export function checkFringeLength(input: { cols: number; rows: number; fringeRows: number; countText: string }): {
  next: { rows: number; fringeRows: number } | null;
  problem: "count" | "tooBig" | null;
} {
  const { cols, rows, fringeRows, countText } = input;
  const length = Number(countText);
  if (!/^\d+$/.test(countText.trim()) || !Number.isInteger(length)) return { next: null, problem: "count" };
  const next = { rows: rows - fringeRows + length, fringeRows: length };
  if (next.rows > MAX_ROWS || cols * next.rows > MAX_CELLS) return { next, problem: "tooBig" };
  return { next, problem: null };
}
