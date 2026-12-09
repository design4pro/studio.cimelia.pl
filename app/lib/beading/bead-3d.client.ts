// Browser only (WebGL). The `.client.ts` suffix keeps it out of the server bundle; the Bead preview loads it lazily with
// `import("~/lib/beading/bead-3d.client")` when the user presses the 3D toggle, and nothing else imports it or OGL
// (ADR 0013, guarded by test/bead-3d-server-free.test.ts). It draws one bead from the Bead 3D spec of `bead-3d.ts`.
import { Camera, Geometry, Mesh, Program, Renderer, Transform } from "ogl";
import { advanceTurning, type Bead3dSpec, buildBeadMesh, dragTurning, drawPasses, keyTurning, startTurning, type Turning } from "./bead-3d";
import { mountBeadSprite } from "./bead-3d-sprite.client";

// The prototype's "PBR-lite" (prototype/bead-3d): Fresnel, a roughness-widened soft-box highlight, a clear-coat lobe,
// fake iridescence and a soft tone shoulder. No environment map. The colour leaves premultiplied by the opacity, which
// is what a canvas with `premultipliedAlpha` expects.
const VERTEX = /* glsl */ `#version 300 es
in vec3 position;
in vec3 normal;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vN;
out vec3 vW;
void main() {
  // The bead turns, the light stays: normals and positions are in world space (a turn keeps lengths, so no normal matrix).
  vec4 world = modelMatrix * vec4(position, 1.0);
  vN = mat3(modelMatrix) * normal;
  vW = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vW;
uniform vec3 cameraPosition;
uniform vec3 uColor;
uniform float rough;
uniform float metal;
uniform float coat;
uniform float irid;
uniform float opacity;
out vec4 outColor;
vec3 env(vec3 r, float rg) {
  vec3 sky = mix(vec3(0.16, 0.16, 0.18), vec3(0.95, 0.96, 1.0), clamp(r.z * 0.5 + 0.5, 0.0, 1.0));
  vec3 box = normalize(vec3(0.4, 0.6, 1.0));
  float sp = pow(max(dot(r, box), 0.0), mix(180.0, 6.0, rg)) * mix(6.0, 0.6, rg);
  vec3 box2 = normalize(vec3(-0.7, -0.2, 0.8));
  float sp2 = pow(max(dot(r, box2), 0.0), mix(90.0, 5.0, rg)) * mix(2.5, 0.4, rg);
  return mix(sky, vec3(0.55), rg * 0.5) + vec3(sp + sp2);
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N; // the far wall of a see-through bead is lit as seen from the inside
  vec3 col = pow(uColor, vec3(2.2));
  float nv = max(dot(N, V), 0.0);
  vec3 L = normalize(vec3(0.4, 0.6, 1.0));
  vec3 F0 = mix(vec3(0.04), col, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-V, N);
  vec3 diff = (1.0 - metal) * col * (vec3(0.30) + max(dot(N, L), 0.0) * 0.9);
  vec3 spec = F * env(r, rough);
  vec3 cc = vec3(0.04 + 0.96 * pow(1.0 - nv, 5.0)) * env(r, 0.05) * coat;
  vec3 rgb = diff + spec + cc;
  if (irid > 0.0) rgb *= mix(vec3(1.0), 0.75 + 0.5 * cos(6.2831 * (nv * 1.2 + vec3(0.0, 0.33, 0.67))), irid * 0.6);
  rgb = rgb / (rgb + 0.9) * 1.55; // soft shoulder, not full tone mapping
  outColor = vec4(pow(rgb, vec3(1.0 / 2.2)) * opacity, opacity);
}`;

/** Vertical field of view in degrees, and how far the camera sits beyond the bead's bounding sphere. */
const FOV = 30;
const FIT = 1.15;
/** Steps around the hole, and along each rounded corner. */
const SEGMENTS = 48;
const ARC_STEPS = 8;
/** The view of the bead: turned to show its hole, seen from above (radians; the prototype's single-bead view). */
const YAW = 1.1;
const TILT = 0.75;

/** `#rrggbb` as 0 to 1 channels; a value that is not one draws mid grey rather than throwing. */
function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [Number.parseInt(m[1], 16) / 255, Number.parseInt(m[2], 16) / 255, Number.parseInt(m[3], 16) / 255] : [0.5, 0.5, 0.5];
}

export type Bead3dHandle = {
  /** Stops drawing, loses the GL context and removes the canvas. Safe to call twice. */
  dispose: () => void;
};

/**
 * Draws the bead of `spec` in a canvas appended to `host` (which sets the size: the canvas fills it), labelled for a screen
 * reader as an image. Throws when WebGL2 is not available; `onLost` is called when the GL context is lost afterwards.
 */
function mountGl(host: HTMLElement, spec: Bead3dSpec, opts: { label: string }, onLost: () => void): Bead3dHandle {
  const renderer = new Renderer({ dpr: Math.min(window.devicePixelRatio || 1, 2), antialias: true, alpha: true, premultipliedAlpha: true });
  const gl = renderer.gl;
  const canvas = gl.canvas as HTMLCanvasElement;
  let observer: ResizeObserver | undefined;
  let disposed = false;
  let frame = 0;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  };
  if (!renderer.isWebgl2) {
    dispose();
    throw new Error("WebGL2 is not available");
  }

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", opts.label);
  canvas.tabIndex = 0;
  host.appendChild(canvas);
  // Our own `dispose` loses the context too, and that fires this event as well: only a loss nobody asked for is a fallback.
  canvas.addEventListener("webglcontextlost", (event) => {
    if (disposed) return;
    event.preventDefault();
    onLost();
  });

  const camera = new Camera(gl, { fov: FOV, near: 0.05, far: 100 });
  // Finer than the model's default: one bead fills the box, so a coarse silhouette would show its facets.
  const mesh = buildBeadMesh(spec, SEGMENTS, ARC_STEPS);
  const geometry = new Geometry(gl, {
    position: { size: 3, data: mesh.position },
    normal: { size: 3, data: mesh.normal },
    index: { data: mesh.index },
  });
  const m = spec.material;
  const scene = new Transform();
  // An opaque bead is one mesh; a see-through one is two over the same geometry, drawn in the order of `drawPasses`.
  drawPasses(m).forEach((pass, order) => {
    const program = new Program(gl, {
      vertex: VERTEX,
      fragment: FRAGMENT,
      transparent: pass.blend,
      cullFace: pass.cull === "front" ? gl.FRONT : gl.BACK,
      depthWrite: pass.depthWrite,
      uniforms: {
        uColor: { value: rgb(spec.colorHex) },
        rough: { value: m.roughness },
        metal: { value: m.metalness },
        coat: { value: m.clearcoat },
        irid: { value: m.iridescence },
        opacity: { value: m.opacity },
      },
    });
    new Mesh(gl, { geometry, program, renderOrder: order }).setParent(scene);
  });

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
    if (disposed) return;
    scene.rotation.y = turning.angle;
    renderer.render({ scene, camera });
  };
  let last = 0;
  const tick = (now: number) => {
    if (disposed || !turning.auto) return;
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

  const size = () => {
    const width = host.clientWidth || 300;
    const height = host.clientHeight || 225;
    renderer.setSize(width, height);
    // The canvas follows its host in CSS; `setSize` set its pixel size. `pan-y` leaves the vertical swipe to the page.
    canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline-offset:-2px";
    camera.perspective({ aspect: width / height });
    draw();
  };
  size();
  observer = new ResizeObserver(size);
  observer.observe(host);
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
