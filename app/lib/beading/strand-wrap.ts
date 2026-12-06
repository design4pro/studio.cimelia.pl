// How many beads of a strand go on one drawn line in Bead Mode (ticket #30). Pure. `stitchLayout` draws a strand like
// text, `wrap` beads to a line (40 by default); on a 375 px phone that is wider than the frame and scrolls sideways,
// so the chart asks for a wrap that fits the frame it is drawn in.

/** Space around the drawing inside the frame, in CSS px (the chart's own padding). */
export const CHART_PAD = 24;
/** The bead size a strand is laid out for, in CSS px on its short side: big enough to read and tap, small enough to fit 11 on a phone. */
export const STRAND_BEAD_PX = 28;

/**
 * Beads per line for a frame `frameWidth` CSS px wide (the padding on both sides is left free), for beads `beadW` mm
 * long and `beadH` mm tall. At least 1. Undefined until the frame is measured, so the layout keeps its default.
 */
export function strandWrap(frameWidth: number, beadW: number, beadH: number): number | undefined {
  if (!(frameWidth > 0) || !(beadW > 0) || !(beadH > 0)) return undefined;
  const beadPx = (beadW * STRAND_BEAD_PX) / Math.min(beadW, beadH);
  return Math.max(1, Math.floor((frameWidth - 2 * CHART_PAD) / beadPx));
}
