// Bead Mode's view transform (ticket #32). Pure. The reducer (`bead-mode.ts`) maps a key or swipe through the view's
// rotate and flip; this is the same turn applied to the drawing and to the direction a Line reads, so what is on screen
// and what the keys do never disagree. Order, as in the reducer: flip first (`h` mirrors left and right, `v` top and
// bottom, in chart space), then rotate clockwise by `rotate` degrees. Nothing here touches Progress.
import type { Flip, Rotate, ScreenDir } from "./bead-mode";

type Vec = readonly [number, number];
const VEC: Record<ScreenDir, Vec> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const DIR_OF = ([x, y]: Vec): ScreenDir => (x === 1 ? "right" : x === -1 ? "left" : y === 1 ? "down" : "up");

/** The turn without the shift that keeps the drawing in the positive quarter: flip, then clockwise quarter turns. */
function turn([x, y]: Vec, rotate: Rotate, flip: Flip): Vec {
  let px = flip === "h" ? -x : x;
  let py = flip === "v" ? -y : y;
  for (let q = 0; q < rotate / 90; q++) [px, py] = [-py, px];
  return [px + 0, py + 0]; // + 0: no negative zero
}

/** Where a direction in the chart points on screen under the view. */
export function screenDirection(dir: ScreenDir, rotate: Rotate, flip: Flip): ScreenDir {
  return DIR_OF(turn(VEC[dir], rotate, flip));
}

export type ViewTransform = {
  /** The drawing's size once turned: `width` × `height`, swapped for a quarter turn. */
  width: number;
  height: number;
  /** For an SVG `matrix(a b c d e f)`, taking a point of the drawing to its place in the turned one. */
  matrix: readonly [number, number, number, number, number, number];
  /** Where a point of the drawing lands. */
  point(x: number, y: number): readonly [number, number];
};

/** The view transform for a drawing `width` × `height` (y down, origin top left). */
export function viewTransform(rotate: Rotate, flip: Flip, width: number, height: number): ViewTransform {
  const corners = (
    [
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ] as const
  ).map((c) => turn(c, rotate, flip));
  const minX = Math.min(...corners.map((c) => c[0]));
  const minY = Math.min(...corners.map((c) => c[1]));
  const maxX = Math.max(...corners.map((c) => c[0]));
  const maxY = Math.max(...corners.map((c) => c[1]));
  const [a, b] = turn([1, 0], rotate, flip);
  const [c, d] = turn([0, 1], rotate, flip);
  return {
    width: maxX - minX,
    height: maxY - minY,
    matrix: [a, b, c, d, -minX + 0, -minY + 0],
    point(x, y) {
      const [px, py] = turn([x, y], rotate, flip);
      return [px - minX, py - minY];
    },
  };
}
