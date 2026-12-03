// The maths behind the editor's <canvas> (plan bead-designer-phase-2 §3.13): zoom limits, fit-to-width,
// hit-testing, device-pixel snapping and the visible cells. Pure, so the component stays thin and this
// is tested in workerd.
//
// Coordinates:
// - layout: mm, from ~/lib/beading/layout.
// - drawing: CSS px from the top-left corner of the `[data-grid-drawing]` element, which is the whole
//   drawing plus FRAME_PAD on every side. The beads start at (FRAME_PAD, FRAME_PAD).
// - canvas: device px on the visible canvas, whose top-left corner is the frame's visible top-left
//   corner, i.e. drawing point (scrollLeft, scrollTop).
import type { StitchLayout } from "~/lib/beading/layout";

/** CSS px per mm. */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 64;
/** Fit never makes a bead wider than this many CSS px with a mouse (small designs would get huge beads). */
export const FIT_BEAD_PX = 28;
/** The same cap on a touch screen (`(pointer: coarse)`), so a bead stays a comfortable finger target. */
export const FIT_BEAD_PX_TOUCH = 44;
/** CSS px around the drawing. */
export const FRAME_PAD = 24;

export type View = {
  /** CSS px per mm. */
  pxPerMm: number;
  /** window.devicePixelRatio */
  dpr: number;
  scrollLeft: number;
  scrollTop: number;
  /** CSS px of the visible part of the frame. */
  frameWidth: number;
  frameHeight: number;
};

export function clampZoom(z: number): number {
  if (!Number.isFinite(z)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/** Size of the `[data-grid-drawing]` element in CSS px: the drawing at this zoom plus FRAME_PAD on each side. */
export function drawingSize(layout: StitchLayout, pxPerMm: number): { width: number; height: number } {
  return { width: layout.width * pxPerMm + 2 * FRAME_PAD, height: layout.height * pxPerMm + 2 * FRAME_PAD };
}

/**
 * Zoom that fits the drawing's width (plus FRAME_PAD on both sides) in the frame, but never so far in that
 * a bead (`beadWidthMm` wide) is more than `maxBeadPx` CSS px wide. Clamped to MIN_ZOOM..MAX_ZOOM.
 */
export function fitZoom(layoutWidthMm: number, frameWidthPx: number, beadWidthMm: number, maxBeadPx: number): number {
  const cap = beadWidthMm > 0 && maxBeadPx > 0 ? maxBeadPx / beadWidthMm : MAX_ZOOM;
  if (!(layoutWidthMm > 0)) return clampZoom(cap);
  const z = (frameWidthPx - 2 * FRAME_PAD) / layoutWidthMm;
  if (!Number.isFinite(z)) return MIN_ZOOM;
  // Round down a hair, so width × zoom + padding never comes out a float step wider than the frame.
  const down = Math.floor(z * 1e6) / 1e6;
  return clampZoom(Math.min(cap, down));
}

/** Canvas backing size in device pixels: round(frame size × dpr). */
export function backingSize(view: View): { width: number; height: number } {
  return {
    width: Math.max(0, Math.round(view.frameWidth * view.dpr)),
    height: Math.max(0, Math.round(view.frameHeight * view.dpr)),
  };
}

/** Cell under a point given in CSS px from the drawing's top-left corner; -1 in the padding or outside. */
export function pointToCell(layout: StitchLayout, view: View, x: number, y: number): number {
  const mx = (x - FRAME_PAD) / view.pxPerMm;
  const my = (y - FRAME_PAD) / view.pxPerMm;
  if (!(mx >= 0 && my >= 0 && mx < layout.width && my < layout.height)) return -1;
  return layout.cellAt(mx, my);
}

/** Device px on the visible canvas for a layout coordinate (mm) on one axis. Whole pixels; shared edges agree. */
function snap(mm: number, pxPerMm: number, scroll: number, dpr: number): number {
  const v = (FRAME_PAD + mm * pxPerMm - scroll) * dpr;
  // Drop float noise first, so an edge computed as x + w and as the neighbour's x lands on the same pixel.
  return Math.round(Math.round(v * 1e6) / 1e6);
}

/**
 * Cell box in device pixels on the visible canvas, with edges snapped to whole pixels.
 * Neighbours share an edge exactly: no gaps, no overlaps, at any dpr and zoom.
 */
export function cellRect(layout: StitchLayout, view: View, i: number): { x: number; y: number; w: number; h: number } {
  const b = layout.box(i);
  const x0 = snap(b.x, view.pxPerMm, view.scrollLeft, view.dpr);
  const x1 = snap(b.x + b.w, view.pxPerMm, view.scrollLeft, view.dpr);
  const y0 = snap(b.y, view.pxPerMm, view.scrollTop, view.dpr);
  const y1 = snap(b.y + b.h, view.pxPerMm, view.scrollTop, view.dpr);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The visible area of the frame as a rectangle in layout mm. */
export function visibleRectMm(view: View): { x0: number; y0: number; x1: number; y1: number } {
  return {
    x0: (view.scrollLeft - FRAME_PAD) / view.pxPerMm,
    y0: (view.scrollTop - FRAME_PAD) / view.pxPerMm,
    x1: (view.scrollLeft + view.frameWidth - FRAME_PAD) / view.pxPerMm,
    y1: (view.scrollTop + view.frameHeight - FRAME_PAD) / view.pxPerMm,
  };
}

/** Cells whose box touches the visible area, including those only partly visible. In index order. */
export function visibleCells(layout: StitchLayout, view: View): Int32Array {
  if (!(view.frameWidth > 0 && view.frameHeight > 0 && view.pxPerMm > 0)) return new Int32Array(0);
  const { x0, y0, x1, y1 } = visibleRectMm(view);
  return layout.cellsIn(x0, y0, x1, y1);
}

export type CursorDir = "up" | "down" | "left" | "right";

const ARROWS: Record<string, CursorDir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

/**
 * The cell cursor's move for a key press on the canvas frame (plan §3.15.6, B13), else null.
 * An arrow key moves it, with or without Shift. With Alt, Ctrl or Cmd held the key is left to the browser.
 */
export function cursorKeyDir(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): CursorDir | null {
  if (e.altKey || e.ctrlKey || e.metaKey) return null;
  return Object.hasOwn(ARROWS, e.key) ? ARROWS[e.key] : null;
}

/** True when cell j exists in the layout (its box's centre hits it). */
function hasCell(layout: StitchLayout, j: number): boolean {
  if (!Number.isInteger(j) || j < 0) return false;
  const b = layout.box(j);
  return layout.cellAt(b.x + b.w / 2, b.y + b.h / 2) === j;
}

/**
 * The keyboard cell cursor's next cell (plan §3.15.2); the same cell when the move would leave the design.
 * - Loom: one cell in that direction. At an edge it stays put (the last column never wraps to the next row).
 * - Stringing: left and right go to the bead before and after, across line breaks. Up and down go to the bead
 *   drawn above or below (± wrap), and stay put past the first or last bead.
 *
 * Works from the layout alone: cells per drawn line = width ÷ bead width, and a layout whose lines are drawn
 * apart (the stringing line gap) is a strand. A layout with one drawn line behaves the same either way.
 */
export function cursorStep(layout: StitchLayout, cell: number, dir: CursorDir): number {
  if (!hasCell(layout, cell)) return cell;
  const first = layout.box(0);
  const perLine = Math.max(1, Math.round(layout.width / first.w));
  const strand = hasCell(layout, perLine) && layout.box(perLine).y > first.y + first.h + 1e-9;
  const col = cell % perLine;
  let next = cell;
  if (dir === "up") next = cell - perLine;
  else if (dir === "down") next = cell + perLine;
  else if (dir === "left") next = strand || col > 0 ? cell - 1 : cell;
  else if (dir === "right") next = strand || col < perLine - 1 ? cell + 1 : cell;
  return hasCell(layout, next) ? next : cell;
}
