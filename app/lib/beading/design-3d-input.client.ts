// Browser only. Turns the pointer, wheel and key events on the Design 3D view's canvas into camera moves; what a move does is
// `design-3d-camera.ts`.
import { type CameraMove, keyMove, type Point, pointerMove, wheelMove } from "./design-3d-camera";

/** Calls `onMove` for every move the user makes on `canvas`. The listeners go when the canvas does. */
export function listenForCameraMoves(canvas: HTMLCanvasElement, onMove: (move: CameraMove) => void): void {
  /** The pointers held down on the canvas, in the order they came. */
  const held = new Map<number, Point>();
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!held.has(e.pointerId)) return;
    const before = [...held.values()];
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const move = pointerMove(before, [...held.values()]);
    if (move) onMove(move);
  });
  const lift = (e: PointerEvent) => {
    held.delete(e.pointerId);
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  // Not passive: the wheel (a trackpad pinch too) must not also scroll or zoom the page.
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      onMove(wheelMove(e));
    },
    { passive: false },
  );
  canvas.addEventListener("keydown", (e) => {
    const move = keyMove(e);
    if (!move) return;
    e.preventDefault();
    onMove(move);
  });
}
