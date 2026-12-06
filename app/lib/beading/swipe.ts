// A swipe on Bead Mode's controls (ticket #30). Pure. A swipe is the direction the content moves under the finger, like
// turning a page: swiping left steps "right" (the next bead, in a left-to-right Line), swiping up steps "down". The
// result goes through the reducer's `move`, which maps it through the view's rotate and flip like an arrow key.
import type { ScreenDir } from "./bead-mode";

/** The shortest drag that counts, in CSS px. A tap with a little finger wobble stays under it. */
export const SWIPE_MIN_PX = 40;
/** A slower drag is a drag (or a held finger), not a swipe. */
export const SWIPE_MAX_MS = 800;
/** The longer axis must be at least this many times the shorter, so a diagonal drag does nothing. */
const AXIS_RATIO = 2;

/** The step direction for a drag of (dx, dy) px that took `ms`, or null when it is not a swipe. */
export function swipeDirection(dx: number, dy: number, ms: number): ScreenDir | null {
  if (ms > SWIPE_MAX_MS) return null;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax >= ay) return ax >= SWIPE_MIN_PX && ax >= AXIS_RATIO * ay ? (dx < 0 ? "right" : "left") : null;
  return ay >= SWIPE_MIN_PX && ay >= AXIS_RATIO * ax ? (dy < 0 ? "down" : "up") : null;
}
