// PROTOTYPE (issue #150), throwaway: do not wire into production code, no tests.
// QUESTION: can the Design editor show 3D bead renders instead of / next to the flat colour grid, and at what cost?
// ASSUMPTION: a Design has one bead geometry (L = H along the hole, D = diameter, hole) and one Finish for the render;
// the stitch layout comes from the real `stitchLayout` (box of every cell), so only the hole axis is new for 3D:
// along x for loom / peyote / stringing, along y for brick (see stitches/brick.ts).
// Shared by the four renderers (three, r3f, OGL, Canvas 2D sprites): pure data, no renderer imports.
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { resolveGeometry } from "~/lib/beading/geometry";
import type { Preview } from "~/lib/beading/preview";
import { stitchLayout } from "~/lib/beading/stitches";
import type { DesignStitch, Finish } from "~/lib/domain";

export type BeadShape = "round" | "cylinder";

/** What a renderer needs to draw. `instances` is x, y (mm, y up), rotZ (0 or PI/2) per bead; `colorIdx` per bead. */
export type SceneSpec = {
  shape: BeadShape;
  finish: Finish;
  /** mm */
  length: number;
  diameter: number;
  hole: number;
  palette: string[];
  count: number;
  instances: Float32Array;
  colorIdx: Uint8Array;
  /** drawing size in mm */
  width: number;
  height: number;
  single: boolean;
};

/** PBR parameters per Finish (hand-picked; the real mapping is a design decision for the spec). */
export type FinishMaterial = {
  roughness: number;
  metalness: number;
  clearcoat: number;
  iridescence: number;
  opacity: number;
  /** how much the specular is tinted by the bead colour (metals) */
  tint: number;
};
const m = (roughness: number, metalness = 0, clearcoat = 0, iridescence = 0, opacity = 1): FinishMaterial => ({
  roughness,
  metalness,
  clearcoat,
  iridescence,
  opacity,
  tint: metalness,
});
export const FINISH_MATERIAL: Record<Finish, FinishMaterial> = {
  transparent: m(0.12, 0, 0.6, 0, 0.62),
  opaque: m(0.45),
  matte: m(0.92),
  metallic: m(0.28, 1),
  galvanized: m(0.38, 0.85),
  "permanent-finish": m(0.5, 0.55, 0.2),
  "silver-lined": m(0.18, 0.15, 0.8),
  "gold-lined": m(0.18, 0.15, 0.8),
  "color-lined": m(0.18, 0, 0.8),
  "inside-color": m(0.2, 0, 0.7),
  ab: m(0.2, 0, 0.9, 1),
  luster: m(0.15, 0, 1),
  ceylon: m(0.3, 0, 0.5),
  rainbow: m(0.25, 0, 0.6, 1),
  frosted: m(0.85, 0, 0),
  "gilt-lined": m(0.18, 0.2, 0.8),
  other: m(0.5),
};

/** Bead profile for a lathe around the X (hole) axis: [axial, radial] polylines, each smooth (normals averaged inside a strip). */
export function beadProfile(shape: BeadShape, length: number, diameter: number, hole: number, arcSteps: number) {
  const hl = length / 2;
  const R = diameter / 2;
  const r = Math.min(hole / 2, R * 0.8);
  // corner radius: round beads are barrels (as round as the wall allows), Delica cylinders keep flat faces
  const c = shape === "round" ? Math.min(hl, R - r) * 0.98 : Math.min(hl, R - r) * 0.22;
  const outer: [number, number][] = [];
  const arc = (cx: number, cr: number, from: number, to: number) => {
    for (let i = 0; i <= arcSteps; i++) {
      const a = from + ((to - from) * i) / arcSteps;
      outer.push([cx + c * Math.cos(a), cr + c * Math.sin(a)]);
    }
  };
  // face at -L/2 (from the bore up), arc, barrel, arc, face at +L/2 (down to the bore)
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

export type MeshData = { position: Float32Array; normal: Float32Array; index: Uint32Array };

/** Lathe mesh (hole along X). The inward-facing bore strip has reversed normals. */
export function buildBeadMesh(shape: BeadShape, length: number, diameter: number, hole: number, segs = 16, arcSteps = 4): MeshData {
  const { outer, bore } = beadProfile(shape, length, diameter, hole, arcSteps);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const strip = (pts: [number, number][], flip: boolean) => {
    const base = pos.length / 3;
    const n2: [number, number][] = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b[0] - a[0];
      const tr = b[1] - a[1];
      const len = Math.hypot(tx, tr) || 1;
      // outward normal of a polyline walked from the -x face over the top to the +x face is (tr, -tx) / len
      const s = flip ? -1 : 1;
      return [(s * tr) / len, (-s * tx) / len];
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
        if (flip) idx.push(a, b, c2, b, d, c2);
        else idx.push(a, c2, b, b, c2, d);
      }
  };
  strip(outer, false);
  strip(bore, true);
  return { position: new Float32Array(pos), normal: new Float32Array(nor), index: new Uint32Array(idx) };
}

/** 62 colours, spread over hue, lightness and chroma; deterministic. */
export function makePalette(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const h = (i * 137.508) % 360;
    const s = 0.45 + ((i * 7) % 5) * 0.11;
    const l = 0.28 + ((i * 11) % 7) * 0.09;
    out.push(hsl(h, s, l));
  }
  return out;
}
function hsl(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const f = (k: number) => {
    const t = (k + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(t - 3, 9 - t, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** A pattern with concentric diamonds plus a little noise, using `colors` palette entries. */
export function makeCells(cols: number, rows: number, colors: number): Uint8Array {
  const cells = new Uint8Array(cols * rows);
  for (let k = 0; k < rows; k++)
    for (let c = 0; c < cols; c++) {
      const d = Math.abs(c - cols / 2) + Math.abs(k - rows / 2);
      cells[k * cols + c] = (Math.floor(d * 1.1) * 5 + ((c * 31 + k * 17) % 3)) % colors;
    }
  return cells;
}

/** Flat preview (the real 2D thumbnail input) for the same grid, to show it next to the 3D view. */
export function toPreview(cols: number, rows: number, cells: Uint8Array, palette: string[]): Preview {
  let s = "";
  for (const v of cells) s += GRID_ALPHABET[v];
  return { cols, rows, cells: s, colors: palette };
}

export const SIZES = ["11/0", "10/0", "8/0"] as const;

/** Builds the scene from the real stitch layout. */
export function buildScene(input: {
  stitch: DesignStitch;
  shape: BeadShape;
  finish: Finish;
  cols: number;
  rows: number;
  colors: number;
  single?: boolean;
  size?: (typeof SIZES)[number];
}): SceneSpec {
  const geo = resolveGeometry({ shape: input.shape, sizeLabel: input.size ?? "11/0", brand: "miyuki", series: input.shape === "cylinder" ? "delica" : "round" });
  const L = geo.lengthMm ?? 1.3;
  const D = geo.diameterMm ?? 1.6;
  const hole = geo.holeMm ?? 0.7;
  const palette = makePalette(input.colors);
  const cols = input.single ? 1 : input.cols;
  const rows = input.single ? 1 : input.rows;
  const cells = input.single ? Uint8Array.of(Math.min(7, input.colors - 1)) : makeCells(cols, rows, input.colors);
  const layout = stitchLayout({ stitch: input.stitch, cols, rows, beadW: L, beadH: D, wrap: cols });
  const n = cols * rows;
  const instances = new Float32Array(n * 3);
  const colorIdx = new Uint8Array(n);
  const rot = input.stitch === "brick" ? Math.PI / 2 : 0;
  for (let i = 0; i < n; i++) {
    const b = layout.box(i);
    instances[i * 3] = b.x + b.w / 2 - layout.width / 2;
    instances[i * 3 + 1] = -(b.y + b.h / 2 - layout.height / 2);
    instances[i * 3 + 2] = rot;
    colorIdx[i] = cells[i];
  }
  return { shape: input.shape, finish: input.finish, length: L, diameter: D, hole, palette, count: n, instances, colorIdx, width: layout.width, height: layout.height, single: !!input.single };
}

/** Shared orbit state: drag to tilt and turn, wheel to zoom, optional slow auto wobble. */
export type Orbit = { yaw: number; tilt: number; zoom: number; auto: boolean; t: number; onChange?: () => void };
export function makeOrbit(auto: boolean, single = false): Orbit {
  // a lone bead starts turned to show its hole; a grid starts almost top-down
  return single ? { yaw: 1.1, tilt: 0.75, zoom: 1, auto, t: 0 } : { yaw: 0, tilt: 0.3, zoom: 1, auto, t: 0 };
}
export function attachOrbit(el: HTMLElement, o: Orbit) {
  let down: { x: number; y: number } | null = null;
  const dn = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
  };
  const mv = (e: PointerEvent) => {
    if (!down) return;
    o.yaw += (e.clientX - down.x) * 0.006;
    o.tilt = Math.max(0, Math.min(1.2, o.tilt + (e.clientY - down.y) * 0.006));
    down = { x: e.clientX, y: e.clientY };
    o.onChange?.();
  };
  const up = () => {
    down = null;
  };
  const wh = (e: WheelEvent) => {
    e.preventDefault();
    o.zoom = Math.max(0.4, Math.min(4, o.zoom * (e.deltaY > 0 ? 1.08 : 0.92)));
    o.onChange?.();
  };
  el.addEventListener("pointerdown", dn);
  el.addEventListener("pointermove", mv);
  el.addEventListener("pointerup", up);
  el.addEventListener("wheel", wh, { passive: false });
  return () => {
    el.removeEventListener("pointerdown", dn);
    el.removeEventListener("pointermove", mv);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("wheel", wh);
  };
}
/** Camera position for the orbit, fitting the drawing; fov 30 degrees. */
export function cameraPos(o: Orbit, s: SceneSpec, aspect: number): [number, number, number] {
  const t = o.auto ? o.tilt + 0.25 * Math.sin(o.t * 0.7) : o.tilt;
  const y = o.auto ? o.yaw + 0.4 * Math.sin(o.t * 0.45) : o.yaw;
  const tan = Math.tan((30 * Math.PI) / 360);
  const d = (Math.max(s.height / 2 / tan, s.width / 2 / tan / aspect) * 1.22 + s.diameter * 2) / o.zoom;
  return [d * Math.sin(t) * Math.sin(y), -d * Math.sin(t) * Math.cos(y), d * Math.cos(t)];
}

export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export type StageProps = {
  scene: SceneSpec;
  /** false: draw on demand (reduced motion, or the user paused it) */
  animate: boolean;
  onFirstFrame: () => void;
  onError: (e: unknown) => void;
};
