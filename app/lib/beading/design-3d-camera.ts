// The camera of the Design 3D view (issue #208, spec #201, ADR 0014 Q8): where it stands, and what the user's drag, wheel,
// pinch and keys make of that. Pure: no OGL and no DOM. Each function returns a new state.
import { DRAG_SPEED, TURN_STEP } from "./bead-3d-render";
import type { Design3dMode } from "./design-3d-modes";

/**
 * The camera orbits the middle of the Design and always looks at it. `yaw` is its angle round the vertical axis in radians
 * (0 in front, positive to the right), `tilt` its angle above the horizontal, and `zoom` how many times closer than the
 * starting framing it stands.
 */
export type Design3dCamera = { yaw: number; tilt: number; zoom: number };

/** One thing the user does to the view: `yaw` and `tilt` are added, `factor` multiplies the zoom. */
export type CameraMove = { type: "orbit"; yaw: number; tilt: number } | { type: "zoom"; factor: number } | { type: "reset" };

/** Straight at the Design from the front, the whole of it in the picture: the way the editor shows the grid. */
export const CAMERA_START: Design3dCamera = { yaw: 0, tilt: 0, zoom: 1 };

/** 25 degrees above: the front of the ring and, over it, the inside of its back. Straight on, a ring looks like a band. */
const WORN_START: Design3dCamera = { yaw: 0, tilt: (25 * Math.PI) / 180, zoom: 1 };

/** Where the view of a mode starts, and where Reset view goes back to. */
export function cameraStart(mode: Design3dMode): Design3dCamera {
  return mode === "worn" ? WORN_START : CAMERA_START;
}

/** 80 degrees: short of straight up and down, where "up" in the picture would flip. */
const MAX_TILT = (80 * Math.PI) / 180;
/** From half the starting size to twenty times it, close enough for a few beads of a long strip. */
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 20;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** `start` is where a reset goes: `cameraStart` of the mode shown. */
export function moveCamera(camera: Design3dCamera, move: CameraMove, start: Design3dCamera = CAMERA_START): Design3dCamera {
  switch (move.type) {
    case "orbit":
      return { ...camera, yaw: camera.yaw + move.yaw, tilt: clamp(camera.tilt + move.tilt, -MAX_TILT, MAX_TILT) };
    case "zoom":
      return { ...camera, zoom: clamp(camera.zoom * move.factor, MIN_ZOOM, MAX_ZOOM) };
    case "reset":
      return start;
  }
}

/** What `keyMove` reads of a `KeyboardEvent`. */
export type CameraKey = { key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean };

/** One press of + or -. */
const ZOOM_STEP = 1.25;

/**
 * The move a key press asks for, or null for a key that is not the view's. An arrow pushes the Design the way a drag in its
 * direction does, by `TURN_STEP`.
 */
export function keyMove({ key, code, altKey, ctrlKey, metaKey }: CameraKey): CameraMove | null {
  if (metaKey) return null;
  // + and - count as typed, whatever the layout needs for them: Shift, or AltGr (Alt, or Ctrl with Alt). Ctrl alone is the
  // browser's own zoom.
  if (!ctrlKey || altKey) {
    if (key === "+" || code === "NumpadAdd") return { type: "zoom", factor: ZOOM_STEP };
    if (key === "-" || code === "NumpadSubtract") return { type: "zoom", factor: 1 / ZOOM_STEP };
  }
  if (altKey || ctrlKey) return null;
  if (key === "ArrowLeft") return { type: "orbit", yaw: TURN_STEP, tilt: 0 };
  if (key === "ArrowRight") return { type: "orbit", yaw: -TURN_STEP, tilt: 0 };
  if (key === "ArrowUp") return { type: "orbit", yaw: 0, tilt: -TURN_STEP };
  if (key === "ArrowDown") return { type: "orbit", yaw: 0, tilt: TURN_STEP };
  return null;
}

/** Where a pointer is, in CSS pixels. */
export type Point = { x: number; y: number };

/**
 * The move the pointers that are down ask for, from where they were (`before`) to where they are (`after`, the same order):
 * one orbits, two pinch to zoom. Null for anything else, and for two pointers on one spot, which have no distance to scale.
 */
export function pointerMove(before: readonly Point[], after: readonly Point[]): CameraMove | null {
  if (after.length === 1) {
    const yaw = (before[0].x - after[0].x) * DRAG_SPEED;
    return { type: "orbit", yaw, tilt: (after[0].y - before[0].y) * DRAG_SPEED };
  }
  if (after.length !== 2) return null;
  const spread = ([a, b]: readonly Point[]) => Math.hypot(a.x - b.x, a.y - b.y);
  const from = spread(before);
  const to = spread(after);
  return from > 0 && to > 0 ? { type: "zoom", factor: to / from } : null;
}

/** Zoom per pixel of wheel travel, as a power of e. */
const WHEEL_SPEED = 0.002;
/** Pixels in a `deltaMode` unit: pixels, lines, pages. */
const WHEEL_UNIT = [1, 16, 400];

/** The move a `WheelEvent` asks for: up zooms in, down zooms out. */
export function wheelMove({ deltaY, deltaMode }: { deltaY: number; deltaMode: number }): CameraMove {
  return { type: "zoom", factor: Math.exp(-deltaY * (WHEEL_UNIT[deltaMode] ?? 1) * WHEEL_SPEED) };
}

/** Where the camera stands, in the layout's mm, when the starting framing is `startDistance` away from the origin. */
export function cameraPosition({ yaw, tilt, zoom }: Design3dCamera, startDistance: number): [number, number, number] {
  const distance = startDistance / zoom;
  return [distance * Math.cos(tilt) * Math.sin(yaw), distance * Math.sin(tilt), distance * Math.cos(tilt) * Math.cos(yaw)];
}
