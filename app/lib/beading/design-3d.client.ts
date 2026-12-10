// Browser only (WebGL). The Design 3D view (spec #201, ADR 0014): the whole Design, one instanced mesh per Palette entry, laid
// out by `design-3d.ts`. A lazy chunk of its own: the Design 3D dialog loads it with `import("~/lib/beading/design-3d.client")`
// when it opens, and nothing else imports it, so neither the Worker nor the editor's entry chunk holds it.
import { Camera, Transform } from "ogl";
import { buildBeadMesh } from "./bead-3d-render";
import { addBeadMeshes, openBeadCanvas } from "./bead-gl.client";
import { type Design3dEntry, type Design3dInput, design3dLayout, design3dPasses, framingDistance } from "./design-3d";

/**
 * A string only this module holds, set on its canvas as `data-view`. A minifier renames code but keeps a string, so the budget
 * check (scripts/check-bead-3d-budget.mjs) looks for it in a build to tell whether the Design 3D view is in a chunk.
 */
export const DESIGN_3D_MARKER = "design-3d: the whole Design";

/** Vertical field of view in degrees. */
const FOV = 30;

export type Design3dHandle = {
  /** Stops drawing, loses the GL context and removes the canvas. Safe to call twice. */
  dispose: () => void;
};

/**
 * Draws `design` in a canvas appended to `host` (which sets the size: the canvas fills it), labelled for a screen reader as an
 * image. `palette[v]` is Palette entry v: its beads' colour and Finish. The picture is still, so a frame is drawn only when the
 * size changes. Throws when WebGL2 is not available; `onLost` is called when the GL context is lost afterwards.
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
  const { bead, meshes, framing } = design3dLayout(design);

  const camera = new Camera(gl, { fov: FOV });
  const scene = new Transform();
  const mesh = buildBeadMesh(bead);
  const { opaque, blended } = design3dPasses(meshes, design.palette);
  // The renderer draws every opaque mesh before the first blended one, whatever the order here.
  for (const { look, instances } of [...opaque, ...blended]) addBeadMeshes(gl, scene, mesh, look, instances);

  view.watchSize((width, height) => {
    const aspect = width / height;
    const distance = framingDistance(framing, { fovDeg: FOV, aspect });
    // The planes follow the distance: a strip is a few mm or two metres long.
    camera.perspective({ aspect, near: distance / 100, far: distance * 2 });
    camera.position.set(0, 0, distance);
    camera.lookAt([0, 0, 0]);
    renderer.render({ scene, camera });
  });

  return { dispose: view.dispose };
}
