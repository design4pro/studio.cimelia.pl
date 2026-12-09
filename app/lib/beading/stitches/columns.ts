// The column rule (spec #137, ADR 0010). Pure. One place for it: the stitch rules read it for the smallest width,
// the schemas and the design service read it to refuse a width.
//
// A stringing design has exactly one column and loom at least one. Peyote and brick count columns in Stitch groups
// of `drop` beads: the column count is a multiple of the Drop count and holds at least two Stitch groups. An absent
// `drop` is 1, which gives today's limits (peyote and brick 2).
import type { DesignStitch } from "~/lib/domain";

/** The largest Drop count (ADR 0010); the smallest is 1. */
export const MAX_DROP = 3;

/** Whether this stitch has a Drop count: peyote and brick do; loom and stringing always have 1. */
export function hasDropCount(stitch: DesignStitch): boolean {
  return stitch === "peyote" || stitch === "brick";
}

/**
 * The Drop count a stored value means for this stitch: an integer from 1 to MAX_DROP for peyote and brick, else 1 (loom
 * and stringing have none, and a value out of range is read as 1, as an unknown stitch opens as loom).
 */
export function dropOf(stitch: DesignStitch, stored: unknown): number {
  const drop = typeof stored === "number" ? stored : 1;
  return hasDropCount(stitch) && Number.isInteger(drop) && drop >= 1 && drop <= MAX_DROP ? drop : 1;
}

/** Smallest column count: stringing 1 (and exactly 1), loom 1, peyote and brick two Stitch groups (2 × Drop count). */
export function minCols(input: { stitch: DesignStitch; drop?: number }): number {
  return hasDropCount(input.stitch) ? 2 * dropOf(input.stitch, input.drop) : 1;
}

/** Why `cols` is not a column count of this stitch, as messages in the order the schemas report them; [] when it is one. */
export function colsProblems(input: { stitch: DesignStitch; cols: number; drop?: number }): string[] {
  const { stitch, cols } = input;
  const out: string[] = [];
  if (stitch === "stringing" && cols !== 1) out.push("A stringing design has one column");
  const min = minCols(input);
  if (cols < min) out.push(`At least ${min} columns`);
  const drop = input.drop ?? 1;
  if (hasDropCount(stitch) && cols % drop !== 0) out.push(`Columns must be a multiple of ${drop}`);
  return out;
}
