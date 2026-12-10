// Browser only (WebGL). The `.client.ts` suffix keeps it out of the server bundle; the Bead preview loads it lazily with
// `import("~/lib/beading/bead-3d.client")` when the user presses the 3D toggle, and nothing else imports it
// (ADR 0013, guarded by scripts/check-bead-3d-budget.mjs). It draws one bead from the Bead 3D spec of `bead-3d.ts`, with the
// mesh, passes and turning of `bead-3d-render.ts` and the canvas and bead shader of `bead-gl.client.ts`.
import { Camera, Transform } from "ogl";
import type { Bead3dSpec } from "./bead-3d";
import { advanceTurning, buildBeadMesh, dragTurning, keyTurning, startTurning, type Turning } from "./bead-3d-render";
import { mountBeadSprite } from "./bead-3d-sprite.client";
import { addBeadMeshes, openBeadCanvas } from "./bead-gl.client";

/** Vertical field of view in degrees, and how far the camera sits beyond the bead's bounding sphere. */
const FOV = 30;
const FIT = 1.15;
/** Steps around the hole, and along each rounded corner. */
const SEGMENTS = 48;
const ARC_STEPS = 8;
/** The view of the bead: turned to show its hole, seen from above (radians; the prototype's single-bead view). */
const YAW = 1.1;
const TILT = 0.75;

export type Bead3dHandle = {
  /** Stops drawing, loses the GL context and removes the canvas. Safe to call twice. */
  dispose: () => void;
};

/**
 * Draws the bead of `spec` in a canvas appended to `host` (which sets the size: the canvas fills it), labelled for a screen
 * reader as an image. Throws when WebGL2 is not available; `onLost` is called when the GL context is lost afterwards.
 */
function mountGl(host: HTMLElement, spec: Bead3dSpec, opts: { label: string }, onLost: () => void): Bead3dHandle {
  // `pan-y` leaves the vertical swipe to the page.
  const view = openBeadCanvas(host, { label: opts.label, touchAction: "pan-y", onLost });
  const { renderer, canvas } = view;
  const gl = renderer.gl;
  let frame = 0;
  const dispose = () => {
    cancelAnimationFrame(frame);
    view.dispose();
  };

  const camera = new Camera(gl, { fov: FOV, near: 0.05, far: 100 });
  const scene = new Transform();
  // Finer than the model's default: one bead fills the box, so a coarse silhouette would show its facets.
  addBeadMeshes(gl, scene, buildBeadMesh(spec, SEGMENTS, ARC_STEPS), spec);

  // The camera sits on a sphere around the bead, far enough to hold all of it.
  const radius = Math.hypot(spec.lengthMm / 2, spec.diameterMm / 2);
  const distance = (radius / Math.sin((FOV * Math.PI) / 360)) * FIT;
  camera.position.set(distance * Math.sin(TILT) * Math.sin(YAW), -distance * Math.sin(TILT) * Math.cos(YAW), distance * Math.cos(TILT));
  camera.up.set(0, 1, 0);
  camera.lookAt([0, 0, 0]);

  // Turning (issue #177): the bead turns around the upright axis on its own, until the first drag or arrow key, and never on
  // its own under reduced motion. Frames are drawn while it turns on its own, and once for each change the user makes.
  let turning: Turning = startTurning({ reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
  const draw = () => {
    if (view.disposed) return;
    scene.rotation.y = turning.angle;
    renderer.render({ scene, camera });
  };
  let last = 0;
  const tick = (now: number) => {
    if (view.disposed || !turning.auto) return;
    // A tab brought back after a long while must not jump: at most a tenth of a second per frame.
    turning = advanceTurning(turning, last ? Math.min((now - last) / 1000, 0.1) : 0);
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  };
  const turn = (next: Turning) => {
    turning = next;
    draw();
  };
  let dragX: number | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (dragX === null) return;
    const dx = e.clientX - dragX;
    dragX = e.clientX;
    // Only the sideways part turns the bead; a vertical drag (a scroll, with a finger) leaves it alone.
    if (dx !== 0) turn(dragTurning(turning, dx));
  });
  const endDrag = () => {
    dragX = null;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const next = keyTurning(turning, e.key);
    if (next === turning) return;
    e.preventDefault();
    turn(next);
  });

  view.watchSize((width, height) => {
    camera.perspective({ aspect: width / height });
    draw();
  });
  if (turning.auto) frame = requestAnimationFrame(tick);

  return { dispose };
}

/**
 * The picture of `spec` in `host`: the WebGL bead when the browser can make a WebGL2 context, else, or when that context
 * is lost later, the still Canvas 2D sprite (ADR 0013, Q5), so the box never ends empty. Throws only when neither can be made.
 */
export function mountBead3d(host: HTMLElement, spec: Bead3dSpec, opts: { label: string }): Bead3dHandle {
  let current: Bead3dHandle | undefined;
  const toSprite = () => {
    current?.dispose();
    current = mountBeadSprite(host, spec, opts);
  };
  try {
    current = mountGl(host, spec, opts, toSprite);
  } catch {
    toSprite();
  }
  return { dispose: () => current?.dispose() };
}
