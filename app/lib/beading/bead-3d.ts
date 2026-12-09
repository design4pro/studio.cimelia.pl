// The pure model of the Bead 3D view (issue #174, spec #170, ADR 0013). No OGL and no DOM: the renderer and the
// fallback sprite both read the Bead 3D spec from here, so they cannot disagree. Not imported by server code.
import type { BeadFacts } from "./bead-facts";
import { type BeadGeometry, resolveGeometry } from "./geometry";
import type { BeadShapeForDesign, Finish } from "~/lib/domain";

/** The part of a Palette entry the Bead 3D spec reads (a `PaletteView` fits). */
export type Bead3dEntry = {
  /** The entry's colour: the colour block's hex. */
  hex: string;
  bead: ({ name: string; colorHex: string | null; geometry: BeadGeometry } & Pick<BeadFacts, "shape" | "finish">) | null;
};

/** The part of a Design the Bead 3D spec reads: its bead size and shape (a `Design` fits). */
export type Bead3dDesign = { beadSize: string; beadShape: BeadShapeForDesign };

export type BeadShape3d = BeadShapeForDesign;

/** How a Finish takes light, 0 to 1 each (opacity above 0). Tuned against royal-stone.pl shop photos (issue #182). */
export type FinishMaterial = {
  roughness: number;
  metalness: number;
  clearcoat: number;
  iridescence: number;
  opacity: number;
  /** How much the specular is tinted by the bead colour (metals). */
  tint: number;
};

const material = (roughness: number, metalness = 0, clearcoat = 0, iridescence = 0, opacity = 1, tint = metalness): FinishMaterial => ({
  roughness,
  metalness,
  clearcoat,
  iridescence,
  opacity,
  tint,
});

/**
 * One material per Finish: the compiler asks for every Finish, so a new one fails the build until it has a look. Each line
 * says what the shop photo of that Finish shows (royal-stone.pl, TOHO and Miyuki 11/0, issue #182).
 */
export const FINISH_MATERIAL: Record<Finish, FinishMaterial> = {
  // Deep, saturated glass with small sharp highlights; the colour is densest at the rim.
  transparent: material(0.08, 0, 0.7, 0, 0.8),
  // Glossy glass you cannot see through: a clear soft-box highlight over a flat, strong colour.
  opaque: material(0.3, 0, 0.45),
  // Etched: no highlight at all, only a wide, dull sheen.
  matte: material(0.95),
  // Mirror-like plating in the bead's own colour, tinted highlights, never grey.
  metallic: material(0.22, 1),
  // Bright plating, a little softer than metallic.
  galvanized: material(0.32, 0.9),
  // Galvanized under a hard clear coat (TOHO PermaFinish): metal with a glassy top highlight.
  "permanent-finish": material(0.3, 0.85, 0.35),
  // Glass over a mirror lining: brilliant, the lining's sparkle in the glass colour.
  "silver-lined": material(0.1, 0.45, 0.9, 0, 1, 0.9),
  "gold-lined": material(0.1, 0.4, 0.9, 0, 1, 0.6),
  "gilt-lined": material(0.1, 0.4, 0.9, 0, 1, 0.6),
  // Clear or tinted glass with the colour in the hole: glassy, but the lining hides the far wall, so drawn opaque.
  "color-lined": material(0.12, 0, 0.85),
  "inside-color": material(0.12, 0, 0.8),
  // A thin-film coat on glass: rainbow glints in the highlights and at the rim, the body keeps its colour.
  ab: material(0.15, 0, 0.9, 0.8),
  rainbow: material(0.18, 0, 0.75, 0.8),
  // A pearly coat: very glossy, a faint sheen of colour.
  luster: material(0.12, 0, 1, 0.12),
  // Milky, pearl-like glass: soft gloss with a faint sheen.
  ceylon: material(0.35, 0, 0.6, 0.1),
  // Frosted glass: as rough as matte, with no gloss.
  frosted: material(0.88),
  other: material(0.45, 0, 0.3),
};

export type Bead3dSpec = {
  shape: BeadShape3d;
  /** mm along the hole. */
  lengthMm: number;
  /** mm across. */
  diameterMm: number;
  /** mm, at most 0.8 of the diameter. */
  holeMm: number;
  /** The Bead's colour, else the Palette entry's: what the colour block shows. */
  colorHex: string;
  /** The Finish's material; a Bead with no Finish gets the opaque one. */
  material: FinishMaterial;
  /** What the accessible label is built from; the UI words them. `finish` is null when the Bead has none. */
  label: { name: string; finish: Finish | null };
};

/** Last resort for a size neither the Bead nor the Design knows (the prototype's constants). */
const FALLBACK_LENGTH_MM = 1.3;
const FALLBACK_DIAMETER_MM = 1.6;
const FALLBACK_HOLE_MM = 0.7;
/** The hole radius stays under this share of the outer radius, so the wall keeps a thickness. */
export const MAX_HOLE_SHARE = 0.8;

const usable = (mm: number | null | undefined): mm is number => mm != null && Number.isFinite(mm) && mm > 0;

/** What a renderer draws for a Palette entry, or null for a Custom colour (no shape or Finish to draw). */
export function bead3dSpec(entry: Bead3dEntry, design: Bead3dDesign): Bead3dSpec | null {
  const bead = entry.bead;
  if (!bead) return null;
  const own = bead.shape;
  const defaults = resolveGeometry({ sizeLabel: design.beadSize, shape: design.beadShape });
  const pick = (field: "lengthMm" | "diameterMm" | "holeMm", fallback: number) => {
    for (const from of [bead.geometry[field], defaults[field]]) if (usable(from)) return from;
    return fallback;
  };
  const diameterMm = pick("diameterMm", FALLBACK_DIAMETER_MM);
  return {
    shape: own === "round" || own === "cylinder" ? own : design.beadShape,
    lengthMm: pick("lengthMm", FALLBACK_LENGTH_MM),
    diameterMm,
    holeMm: Math.min(pick("holeMm", FALLBACK_HOLE_MM), MAX_HOLE_SHARE * diameterMm),
    colorHex: bead.colorHex || entry.hex,
    material: FINISH_MATERIAL[bead.finish ?? "opaque"],
    label: { name: bead.name, finish: bead.finish },
  };
}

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
export function beadProfile(shape: BeadShape3d, length: number, diameter: number, hole: number, arcSteps: number) {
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
