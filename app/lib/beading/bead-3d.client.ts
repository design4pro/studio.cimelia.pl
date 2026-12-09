// Browser only (WebGL). The `.client.ts` suffix keeps it out of the server bundle; the Bead preview loads it lazily with
// `import("~/lib/beading/bead-3d.client")` when the user presses the 3D toggle, and nothing else imports it or OGL
// (ADR 0013, guarded by scripts/check-bead-3d-budget.mjs). It draws one bead from the Bead 3D spec of `bead-3d.ts`, with the
// mesh, passes and turning of `bead-3d-render.ts`.
import { Camera, Geometry, Mesh, Program, Renderer, Transform } from "ogl";
import type { Bead3dSpec } from "./bead-3d";
import { advanceTurning, buildBeadMesh, dragTurning, drawPasses, keyTurning, startTurning, type Turning } from "./bead-3d-render";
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
uniform float tint;
out vec4 outColor;
// A studio of two soft boxes over a grey sky, the sky scaled by \`skyAmt\`. The boxes are energy-normalised, so a glossy Finish
// gets a small, near-white highlight and a rough one a wide, faint sheen (tuned against shop photos, issue #182).
vec3 env(vec3 r, float rg, float skyAmt) {
  vec3 sky = mix(vec3(0.20, 0.20, 0.22), vec3(0.92, 0.93, 0.96), clamp(r.z * 0.5 + 0.5, 0.0, 1.0));
  float n1 = mix(240.0, 4.0, rg);
  float sp = pow(max(dot(r, normalize(vec3(0.4, 0.6, 1.0))), 0.0), n1) * (n1 + 2.0) / 8.0;
  float n2 = mix(120.0, 4.0, rg);
  float sp2 = pow(max(dot(r, normalize(vec3(-0.7, -0.2, 0.8))), 0.0), n2) * (n2 + 2.0) / 24.0;
  return mix(sky, vec3(0.5), rg * 0.6) * skyAmt + vec3(sp + sp2);
}
// Exposure: the colour as it is up to 0.75, then a soft roll to white, so the body keeps the swatch's value and chroma and only
// highlights are compressed (a shoulder over the whole range washed every colour pale).
vec3 shoulder(vec3 x) {
  const float k = 0.75;
  return mix(x, k + (1.0 - k) * (1.0 - exp(-(x - k) / (1.0 - k))), step(k, x));
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N; // the far wall of a see-through bead is lit as seen from the inside
  vec3 col = pow(uColor, vec3(2.2));
  float nv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - nv, 5.0);
  vec3 L = normalize(vec3(0.4, 0.6, 1.0));
  // A metal reflects its own colour: lifted so its average over the studio matches the swatch, and kept at grazing angles by
  // \`tint\` instead of going white, so a dark metallic bead stays its colour, not grey.
  vec3 F0 = mix(vec3(0.04), min(col * 1.6, vec3(1.0)), metal);
  vec3 F = F0 + (1.0 - F0) * fres * (1.0 - 0.8 * tint);
  vec3 r = reflect(-V, N);
  // Wrapped diffuse with a little sky from above: the form reads, and the lit side sits at the swatch colour.
  float lit = max(dot(N, L) * 0.8 + 0.2, 0.0);
  float sky = 0.12 + 0.10 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 body = col * (sky + lit * 0.95);
  // Glass lets the light through: the bead glows in its own colour, densest at the rim, never shaded to a dark side.
  float glass = 1.0 - opacity;
  body = mix(body, col * (0.45 + 0.55 * nv), clamp(glass * 2.5, 0.0, 1.0));
  vec3 diff = (1.0 - metal) * body;
  // Glass mirrors the grey sky only faintly: at full strength it greys every deep colour (a cobalt read as lavender).
  vec3 spec = F * env(r, rough, mix(0.35, 1.0, metal));
  vec3 cc = vec3(0.04 + 0.96 * fres) * env(r, 0.04, 0.35) * coat;
  // AB and rainbow: a thin-film sheen on the reflections and the rim; the body keeps the bead's own colour.
  if (irid > 0.0) {
    vec3 film = 0.5 + 0.5 * cos(6.2831 * (nv * 1.6 + vec3(0.0, 0.33, 0.67)));
    spec *= mix(vec3(1.0), film * 1.8, irid);
    cc *= mix(vec3(1.0), film * 1.8, irid);
    diff += irid * 0.22 * film * (1.0 - nv) * (0.4 + col);
  }
  vec3 refl = spec + cc;
  vec3 rgb = shoulder(diff + refl);
  // A see-through bead is thicker at its rim, and a highlight on glass is as bright as on anything else: both raise coverage.
  float a = mix(opacity, 1.0, glass > 0.0 ? 0.6 * (1.0 - nv) + clamp(max(refl.r, max(refl.g, refl.b)), 0.0, 1.0) : 0.0);
  a = clamp(a, opacity, 1.0);
  outColor = vec4(pow(rgb, vec3(1.0 / 2.2)) * a, a);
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
        tint: { value: m.tint },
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
