// Browser only (WebGL). The Design 3D view (spec #201, ADR 0014): the whole Design, one instanced mesh per Palette entry, laid
// out by `design-3d.ts`. A lazy chunk of its own: the Design 3D dialog loads it with `import("~/lib/beading/design-3d.client")`
// when it opens, and nothing else imports it, so neither the Worker nor the editor's entry chunk holds it.
import { Camera, Transform } from "ogl";
import { buildBeadMesh } from "./bead-3d-render";
import { addBeadMeshes, openBeadCanvas } from "./bead-gl.client";
import { type Design3dEntry, type Design3dInput, design3dLayout, design3dPasses, framingDistance } from "./design-3d";
import { CAMERA_START, type CameraMove, cameraPosition, moveCamera } from "./design-3d-camera";
import { listenForCameraMoves } from "./design-3d-input.client";

/**
 * A string only this module holds, set on its canvas as `data-view`. A minifier renames code but keeps a string, so the budget
 * check (scripts/check-bead-3d-budget.mjs) looks for it in a build to tell whether the Design 3D view is in a chunk.
 */
export const DESIGN_3D_MARKER = "design-3d: the whole Design";

/** Vertical field of view in degrees. */
const FOV = 30;

export type Design3dHandle = {
  /** Goes back to the starting view. */
  resetView: () => void;
  /** Stops drawing, loses the GL context and removes the canvas. Safe to call twice. */
  dispose: () => void;
};

/**
 * Draws `design` in a canvas appended to `host` (which sets the size: the canvas fills it), labelled for a screen reader as an
 * image, and moves the view as the user drags, scrolls, pinches or types on it. `palette[v]` is Palette entry v: its beads'
 * colour and Finish. Nothing moves by itself, so a frame is drawn only when the size or the view changes. Throws when WebGL2
 * is not available; `onLost` is called when the GL context is lost afterwards.
 */
export function mountDesign3d(
  host: HTMLElement,
  design: Design3dInput & { palette: readonly Design3dEntry[] },
  opts: { label: string; onLost: () => void },
): Design3dHandle {
  // The view is full screen, so no swipe on it belongs to the page.
  const view = openBeadCanvas(host, { label: opts.label, touchAction: "none", onLost: opts.onLost });
  view.canvas.dataset.view = DESIGN_3D_MARKER;
  const { renderer } = view;
  const gl = renderer.gl;
  const { bead, meshes, framing, meshLevel } = design3dLayout(design);

  const camera = new Camera(gl, { fov: FOV });
  const scene = new Transform();
  const mesh = buildBeadMesh(bead, meshLevel.segs, meshLevel.arcSteps);
  const { opaque, blended } = design3dPasses(meshes, design.palette);
  // The renderer draws every opaque mesh before the first blended one, whatever the order here.
  for (const { look, instances } of [...opaque, ...blended]) addBeadMeshes(gl, scene, mesh, look, instances);

  let state = CAMERA_START;
  let aspect = 1;
  /** The radius of the ball round all the beads: they stay inside it however the camera is turned. */
  const radius = Math.hypot(framing.width, framing.height, framing.depth) / 2;
  const draw = () => {
    if (view.disposed) return;
    const startDistance = framingDistance(framing, { fovDeg: FOV, aspect });
    const distance = startDistance / state.zoom;
    // The planes follow the camera: a strip is a few mm or two metres long, and seen end on it reaches toward the camera.
    camera.perspective({ aspect, near: Math.max(distance - radius, distance / 100), far: distance + radius });
    camera.position.set(...cameraPosition(state, startDistance));
    camera.lookAt([0, 0, 0]);
    renderer.render({ scene, camera });
  };
  // Many pointer events can come between two frames, and one drawing answers them all.
  let frame = 0;
  const move = (change: CameraMove) => {
    state = moveCamera(state, change);
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  };
  listenForCameraMoves(view.canvas, move);
  view.watchSize((width, height) => {
    aspect = width / height;
    draw();
  });

  return {
    resetView: () => move({ type: "reset" }),
    dispose: () => {
      cancelAnimationFrame(frame);
      view.dispose();
    },
  };
}
