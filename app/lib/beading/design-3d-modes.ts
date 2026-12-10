// Which modes the Design 3D view offers (spec #201, ADR 0014 Q3). Its own small module: the dialog asks before the lazy 3D
// chunk is there, and must not pull the chunk's layout into the editor.
import { fringeRowsOf } from "./stitches";
import type { DesignStitch } from "~/lib/domain";

/** Flat is the beadwork as a strip; Worn rolls its length into a closed ring. */
export type Design3dMode = "flat" | "worn";

/** Flat first, the mode the view opens in. A brick Design with a Fringe is an earring, not a bracelet: Flat only. */
export function design3dModes(input: { stitch: DesignStitch; rows: number; fringeRows?: number }): readonly Design3dMode[] {
  return fringeRowsOf(input) > 0 ? ["flat"] : ["flat", "worn"];
}
