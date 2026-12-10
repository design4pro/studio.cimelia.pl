// What the Bead 3D renderer draws from the Bead 3D spec (issue #174, spec #170, ADR 0013): the passes, the turning state and
// the lathe mesh. No OGL and no DOM, so it is unit-tested, but only the `.client` modules import it: the editor's entry path
// holds the spec (`bead-3d.ts`) and none of this (checked in a build by scripts/check-bead-3d-budget.mjs, which looks for
// `RENDER_MARKER` below). Not imported by server code.
import { type Bead3dSpec, type FinishMaterial, MAX_HOLE_SHARE } from "./bead-3d";

/**
 * A string only this module holds, thrown by `buildBeadMesh` on steps it cannot build with. A minifier renames code but keeps
 * a string, so the budget check looks for it in a build to tell whether this module is in a chunk.
 */
export const RENDER_MARKER = "bead-3d render: segs must be a whole number of at least 3 and arcSteps of at least 1";

/** One draw of the bead: which faces it culls, whether it blends with what is behind it, and whether it writes depth. */
export type DrawPass = { cull: "front" | "back"; blend: boolean; depthWrite: boolean };

/**
 * The passes a renderer draws for a material, in order (ADR 0013, Q1). An opaque bead is one pass over its front faces.
 * A see-through bead draws its back faces first, then its front faces, both blended with depth writes off, so the far
 * wall shows through the near one in a fixed order instead of the order the triangles happen to be in.
 */
export function drawPasses(material: Pick<FinishMaterial, "opacity">): DrawPass[] {
  if (material.opacity >= 1) return [{ cull: "back", blend: false, depthWrite: true }];
  return [
    { cull: "front", blend: true, depthWrite: false },
    { cull: "back", blend: true, depthWrite: false },
  ];
}

/**
 * How the bead turns around its upright axis: `angle` in radians, in [0, 2 pi); `auto` while it turns on its own;
 * `step` the angle one arrow key adds. Each function returns a new state.
 */
export type Turning = { angle: number; auto: boolean; step: number };

const TAU = Math.PI * 2;
/** Radians per second of the slow turn on its own. */
export const AUTO_TURN_SPEED = 0.5;
/** Radians per pixel of a sideways drag. */
export const DRAG_SPEED = 0.006;
/** Radians one arrow key turns: 15 degrees. */
export const TURN_STEP = Math.PI / 12;

const wrap = (angle: number) => ((angle % TAU) + TAU) % TAU;

/** The state when the view opens: turning on its own, unless the user asked for reduced motion. */
export function startTurning(opts: { reducedMotion: boolean }): Turning {
  return { angle: 0, auto: !opts.reducedMotion, step: TURN_STEP };
}

/** `seconds` of time on: turns only while auto-turn is on, and never back. */
export function advanceTurning(state: Turning, seconds: number): Turning {
  if (!state.auto || !(seconds > 0)) return state;
  return { ...state, angle: wrap(state.angle + seconds * AUTO_TURN_SPEED) };
}

/** A drag of `dx` pixels, right positive: turns the bead and stops auto-turn for good. */
export function dragTurning(state: Turning, dx: number): Turning {
  return { ...state, auto: false, angle: wrap(state.angle + dx * DRAG_SPEED) };
}

/** An arrow key (`KeyboardEvent.key`): right turns on by one step, left back, and stops auto-turn. Any other key changes nothing. */
export function keyTurning(state: Turning, key: string): Turning {
  if (key !== "ArrowRight" && key !== "ArrowLeft") return state;
  return { ...state, auto: false, angle: wrap(state.angle + (key === "ArrowRight" ? state.step : -state.step)) };
}

/** A mesh as plain arrays, ready for a vertex buffer: x, y, z per vertex, the same for normals, triangles as indices. */
export type MeshData = { position: Float32Array; normal: Float32Array; index: Uint32Array };

/**
 * The half section of the bead as [x, radius] polylines for a lathe around the X (hole) axis: the outside, walked from
 * the -x face over the top to the +x face, and the bore, walked back from +x to -x. The corner radius is as large as the
 * wall allows for a round bead (a barrel) and small for a cylinder (flat faces). The still sprite draws the same outline.
 */
export function beadProfile(shape: Bead3dSpec["shape"], length: number, diameter: number, hole: number, arcSteps: number) {
  const hl = length / 2;
  const R = diameter / 2;
  const r = Math.min(hole / 2, R * MAX_HOLE_SHARE);
  const c = Math.min(hl, R - r) * (shape === "round" ? 0.98 : 0.22);
  const outer: [number, number][] = [];
  const arc = (cx: number, cr: number, from: number, to: number) => {
    for (let i = 0; i <= arcSteps; i++) {
      const a = from + ((to - from) * i) / arcSteps;
      outer.push([cx + c * Math.cos(a), cr + c * Math.sin(a)]);
    }
  };
  outer.push([-hl, r]);
  arc(-hl + c, R - c, Math.PI, Math.PI / 2);
  arc(hl - c, R - c, Math.PI / 2, 0);
  outer.push([hl, r]);
  const bore: [number, number][] = [
    [hl, r],
    [0, r],
    [-hl, r],
  ];
  return { outer, bore };
}

/**
 * The bead as a lathe mesh around the X axis (the hole), in the spec's mm: the outside with normals away from the axis, and
 * the bore with normals toward it, the two joined at the faces. Triangles wind counter-clockwise seen from their normals.
 * `segs` steps around the axis, `arcSteps` along each rounded corner.
 */
export function buildBeadMesh(dims: Pick<Bead3dSpec, "shape" | "lengthMm" | "diameterMm" | "holeMm">, segs = 16, arcSteps = 4): MeshData {
  if (!Number.isInteger(segs) || segs < 3 || !Number.isInteger(arcSteps) || arcSteps < 1) throw new RangeError(RENDER_MARKER);
  const { outer, bore } = beadProfile(dims.shape, dims.lengthMm, dims.diameterMm, dims.holeMm, arcSteps);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  // A profile is walked with the material on its right, so (-dr, dx) is the normal on the open side: away from the axis
  // along the outside, toward it along the bore (which is walked from the +x face back to the -x face).
  const strip = (pts: [number, number][]) => {
    const base = pos.length / 3;
    const n2: [number, number][] = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b[0] - a[0];
      const tr = b[1] - a[1];
      const len = Math.hypot(tx, tr) || 1;
      return [-tr / len, tx / len];
    });
    for (let j = 0; j <= segs; j++) {
      const th = (j / segs) * Math.PI * 2;
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      for (let i = 0; i < pts.length; i++) {
        pos.push(pts[i][0], pts[i][1] * cs, pts[i][1] * sn);
        nor.push(n2[i][0], n2[i][1] * cs, n2[i][1] * sn);
      }
    }
    const row = pts.length;
    for (let j = 0; j < segs; j++)
      for (let i = 0; i < row - 1; i++) {
        const a = base + j * row + i;
        const b = a + 1;
        const c2 = a + row;
        const d = c2 + 1;
        idx.push(a, c2, b, b, c2, d);
      }
  };
  strip(outer);
  strip(bore);
  return { position: new Float32Array(pos), normal: new Float32Array(nor), index: new Uint32Array(idx) };
}
