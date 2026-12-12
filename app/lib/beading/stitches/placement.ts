// The stagger steps of a paste (spec #247, ADR 0016). Pure.
//
// A move, paste or stamp placement keeps the stagger of every bead: brick moves by an even number of rows and a multiple
// of the Drop count in columns, peyote by any rows and a multiple of 2 × Drop count, loom and stringing by anything.
// A brick Fringe (ADR 0010) is straight, so a bead that stays in it moves by any step; body beads and Fringe beads
// never move into each other.
import { dropOf } from "./columns";
import { fringeRowsOf } from "./fringe";
import type { StitchInput } from "./index";

/** The smallest move in rows and in columns; every move is a multiple of it. */
export function placementSteps(input: StitchInput): { rows: number; cols: number } {
  const drop = dropOf(input.stitch, input.drop);
  if (input.stitch === "brick") return { rows: 2, cols: drop };
  if (input.stitch === "peyote") return { rows: 1, cols: 2 * drop };
  return { rows: 1, cols: 1 };
}

/** "stagger": not a whole number of steps. "fringe": beads would pass between the body and the Fringe. */
export type PlacementRefusal = "stagger" | "fringe";

/**
 * Why beads of the rows `beads` (both included, 0-based) may not move by `shift`, or null. Beads moved past an edge are
 * cut off by the caller.
 */
export function placementRefusal(
  input: StitchInput,
  beads: { top: number; bottom: number },
  shift: { rows: number; cols: number },
): PlacementRefusal | null {
  const fringe = fringeRowsOf(input);
  if (fringe > 0) {
    const body = input.rows - fringe;
    if (beads.top >= body) return beads.top + shift.rows < body ? "fringe" : null;
    if (beads.bottom >= body ? shift.rows !== 0 : beads.top + shift.rows >= body) return "fringe";
  }
  const step = placementSteps(input);
  return shift.rows % step.rows !== 0 || shift.cols % step.cols !== 0 ? "stagger" : null;
}
