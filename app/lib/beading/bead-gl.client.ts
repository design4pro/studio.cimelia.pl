// Browser only (WebGL). The GL code the lazy 3D chunks share (ADR 0013, ADR 0014): the canvas and its context, and the bead
// shader with its Finish uniforms, plain for one bead and instanced for many. Only `.client` 3D modules import it, so neither
// the Worker nor the editor's entry path holds it (checked in a build by scripts/check-bead-3d-budget.mjs, which looks for
// `GL_MARKER` below).
import { Geometry, Mesh, type OGLRenderingContext, Program, Renderer, type Transform } from "ogl";
import type { FinishMaterial } from "./bead-3d";
import { type DrawPass, drawPasses, type MeshData } from "./bead-3d-render";
import { hexToRgbOrGrey } from "./color";

/**
 * A string only this module holds, thrown by `openBeadCanvas` without WebGL2. A minifier renames code but keeps a string, so
 * the budget check looks for it in a build to tell whether this module is in a chunk.
 */
export const GL_MARKER = "bead-gl: WebGL2 is not available";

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

// The same for many beads in one draw: each instance is the mesh turned by its quaternion, then moved to its centre.
const INSTANCED_VERTEX = /* glsl */ `#version 300 es
in vec3 position;
in vec3 normal;
in vec3 instanceCentre;
in vec4 instanceTurn;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
out vec3 vN;
out vec3 vW;
// v turned by the unit quaternion q = (x, y, z, w).
vec3 turned(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
void main() {
  vec4 world = modelMatrix * vec4(turned(instanceTurn, position) + instanceCentre, 1.0);
  vN = mat3(modelMatrix) * turned(instanceTurn, normal);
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

/** A colour as 0 to 1 channels; a value that is not one draws mid grey rather than throwing. */
function rgb(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgbOrGrey(hex);
  return [r / 255, g / 255, b / 255];
}

export type BeadCanvas = {
  renderer: Renderer;
  canvas: HTMLCanvasElement;
  /** True after `dispose`: a late frame or event must draw nothing. */
  readonly disposed: boolean;
  /**
   * Fits the canvas to the host now and on every size change of the host, calling `onSize` with the CSS pixels each time
   * (the place to set the camera's aspect and draw). Call it once.
   */
  watchSize: (onSize: (width: number, height: number) => void) => void;
  /** Stops watching the host, loses the GL context and removes the canvas. Safe to call twice. */
  dispose: () => void;
};

/**
 * A WebGL2 canvas appended to `host` (which sets the size: the canvas fills it), focusable and labelled for a screen reader
 * as an image. `touchAction` is the CSS value that says which swipes stay with the page. Throws when WebGL2 is not
 * available; `onLost` is called when the GL context is lost afterwards, not when `dispose` loses it.
 */
export function openBeadCanvas(host: HTMLElement, opts: { label: string; touchAction: string; onLost: () => void }): BeadCanvas {
  const renderer = new Renderer({ dpr: Math.min(window.devicePixelRatio || 1, 2), antialias: true, alpha: true, premultipliedAlpha: true });
  const gl = renderer.gl;
  const canvas = gl.canvas as HTMLCanvasElement;
  let observer: ResizeObserver | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  };
  if (!renderer.isWebgl2) {
    dispose();
    throw new Error(GL_MARKER);
  }

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", opts.label);
  canvas.tabIndex = 0;
  host.appendChild(canvas);
  // Our own `dispose` loses the context too, and that fires this event as well: only a loss nobody asked for is a fallback.
  canvas.addEventListener("webglcontextlost", (event) => {
    if (disposed) return;
    event.preventDefault();
    opts.onLost();
  });

  return {
    renderer,
    canvas,
    get disposed() {
      return disposed;
    },
    watchSize(onSize) {
      const size = () => {
        const width = host.clientWidth || 300;
        const height = host.clientHeight || 225;
        renderer.setSize(width, height);
        // The canvas follows its host in CSS; `setSize` set its pixel size.
        canvas.style.cssText = `display:block;width:100%;height:100%;touch-action:${opts.touchAction};cursor:grab;outline-offset:-2px`;
        onSize(width, height);
      };
      size();
      observer = new ResizeObserver(size);
      observer.observe(host);
    },
    dispose,
  };
}

/**
 * Where the beads of one instanced draw sit, per bead: `centre` is x, y, z in mm, and `turn` a unit quaternion x, y, z, w
 * that turns the mesh from its own pose (the hole along X) before it is moved there.
 */
export type BeadInstances = { centre: Float32Array; turn: Float32Array };

/** The programs made so far in each context, by vertex shader and draw pass. */
const programsOf = new WeakMap<OGLRenderingContext, Map<string, Program>>();

/**
 * The one program of a context for a draw pass, made on first use, so a Design of 62 Palette entries compiles no more than a
 * Design of one. It holds no look: each mesh sets its own uniforms just before it draws.
 */
function passProgram(gl: OGLRenderingContext, instanced: boolean, pass: DrawPass): Program {
  const programs = programsOf.get(gl) ?? new Map<string, Program>();
  programsOf.set(gl, programs);
  const key = JSON.stringify([instanced, pass]);
  let program = programs.get(key);
  if (!program) {
    program = new Program(gl, {
      vertex: instanced ? INSTANCED_VERTEX : VERTEX,
      fragment: FRAGMENT,
      transparent: pass.blend,
      cullFace: pass.cull === "front" ? gl.FRONT : gl.BACK,
      depthWrite: pass.depthWrite,
    });
    programs.set(key, program);
  }
  return program;
}

const vertexAttributes = (mesh: MeshData) => ({
  position: { size: 3, data: mesh.position },
  normal: { size: 3, data: mesh.normal },
  index: { data: mesh.index },
});

/** The vertex attributes of each bead mesh added so far, by context. */
const attributesOf = new WeakMap<OGLRenderingContext, WeakMap<MeshData, ReturnType<typeof vertexAttributes>>>();

/**
 * The one set of vertex attributes of a bead mesh in a context, made on first use. OGL keeps the GL buffer it makes on the
 * attribute object, so every geometry given the same objects reads the same buffers: a Design of 62 Palette entries uploads
 * its bead once.
 */
function sharedAttributes(gl: OGLRenderingContext, mesh: MeshData) {
  const meshes = attributesOf.get(gl) ?? new WeakMap<MeshData, ReturnType<typeof vertexAttributes>>();
  attributesOf.set(gl, meshes);
  const attributes = meshes.get(mesh) ?? vertexAttributes(mesh);
  meshes.set(mesh, attributes);
  return attributes;
}

/**
 * Adds the bead of `look` to `scene`: one mesh per draw pass of its material (`drawPasses`), in that order, over one
 * geometry. With `instances`, each pass draws all of those beads in one call; without, the one bead at the origin.
 */
export function addBeadMeshes(
  gl: OGLRenderingContext,
  scene: Transform,
  mesh: MeshData,
  look: { colorHex: string; material: FinishMaterial },
  instances?: BeadInstances,
): void {
  const geometry = new Geometry(gl, {
    ...sharedAttributes(gl, mesh),
    ...(instances && {
      instanceCentre: { instanced: 1, size: 3, data: instances.centre },
      instanceTurn: { instanced: 1, size: 4, data: instances.turn },
    }),
  });
  const m = look.material;
  const uniforms = {
    uColor: { value: rgb(look.colorHex) },
    rough: { value: m.roughness },
    metal: { value: m.metalness },
    coat: { value: m.clearcoat },
    irid: { value: m.iridescence },
    opacity: { value: m.opacity },
    tint: { value: m.tint },
  };
  drawPasses(m).forEach((pass, order) => {
    const program = passProgram(gl, !!instances, pass);
    // OGL culls a mesh by its geometry's own bounds, one bead at the origin, so it would drop every instance with that one.
    const drawn = new Mesh(gl, { geometry, program, renderOrder: order, frustumCulled: !instances });
    drawn.onBeforeRender(() => Object.assign(program.uniforms, uniforms));
    drawn.setParent(scene);
  });
}
