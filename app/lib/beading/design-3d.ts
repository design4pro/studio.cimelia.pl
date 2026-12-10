// The pure 3D layout of the Design 3D view (issue #203, spec #201, ADR 0014): per Palette entry, where each bead sits in mm and
// how it is turned. No OGL and no DOM. Only the lazy `design-3d.client` chunk imports it, so the editor's entry path does not
// hold it.
import { type Bead3dSpec, FINISH_MATERIAL, type FinishMaterial, MAX_HOLE_SHARE } from "./bead-3d";
import { drawPasses } from "./bead-3d-render";
import type { BeadInstances } from "./bead-gl.client";
import { type Design3dMode, design3dModes } from "./design-3d-modes";
import { resolveGeometry } from "./geometry";
import { EMPTY } from "./grid";
import { designBeadGeometry } from "./sizing";
import { type StitchInput, stitchLayout } from "./stitches";
import type { BeadShapeForDesign, Finish } from "~/lib/domain";

export type Design3dInput = StitchInput & {
  mode: Design3dMode;
  /** Row by row, `cols * rows` of them: an index into the Palette, or `EMPTY`. */
  cells: Int8Array;
  /** The Design's bead size and shape (a `Design` fits). */
  bead: { beadSize: string; beadShape: BeadShapeForDesign };
};

export type Design3dLayout = {
  /** The one bead every instance is, the Design's own shape and size (`buildBeadMesh` takes it as it is). */
  bead: Pick<Bead3dSpec, "shape" | "lengthMm" | "diameterMm" | "holeMm">;
  /** One per Palette entry with at least one filled cell, in Palette order; `entry` is its index in the Palette. */
  meshes: { entry: number; instances: BeadInstances }[];
  /** What the camera holds at the start (`framingDistance`). */
  framing: Design3dFraming;
};

/** The part of a Palette entry its look reads (a `PaletteView` fits): its colour, and its Bead's Finish. */
export type Design3dEntry = { hex: string; bead: { finish: Finish | null } | null };

/** One Palette entry's beads and how they look. */
export type Design3dDraw = Design3dLayout["meshes"][number] & { look: { colorHex: string; material: FinishMaterial } };

/**
 * Each mesh of a layout with its look, split into the two passes they draw in (ADR 0014, Q6): the opaque ones first, then
 * the see-through ones, blended over them with depth writes off (`drawPasses`), no bead sorted. A look is the material of the
 * Palette entry's Finish, and the opaque one for a Bead with no Finish and for a Custom colour. `palette[entry]` is the
 * mesh's entry.
 */
export function design3dPasses(
  meshes: Design3dLayout["meshes"],
  palette: readonly Design3dEntry[],
): { opaque: Design3dDraw[]; blended: Design3dDraw[] } {
  const opaque: Design3dDraw[] = [];
  const blended: Design3dDraw[] = [];
  for (const mesh of meshes) {
    const { hex, bead } = palette[mesh.entry];
    const material = FINISH_MATERIAL[bead?.finish ?? "opaque"];
    const pass = drawPasses(material).some((p) => p.blend) ? blended : opaque;
    pass.push({ ...mesh, look: { colorHex: hex, material } });
  }
  return { opaque, blended };
}

/** The box in mm, centred on the origin, that the starting view holds: across (x), up (y) and toward the camera (z). */
export type Design3dFraming = { width: number; height: number; depth: number };

/** Room around the box, so its edge beads do not touch the picture's edge. */
const FIT = 1.1;

/**
 * How far from the origin a camera with the vertical field of view `fovDeg` and the width-to-height `aspect` stands to hold
 * all of `framing` while it looks at it from the front, `tilt` radians above the horizontal (0, straight at it).
 */
export function framingDistance(
  { width, height, depth }: Design3dFraming,
  { fovDeg, aspect, tilt = 0 }: { fovDeg: number; aspect: number; tilt?: number },
): number {
  // From above, the picture's height shows some of the box's depth too.
  const seen = height * Math.cos(tilt) + depth * Math.sin(Math.abs(tilt));
  const half = Math.max(seen / 2, width / 2 / aspect);
  return (half / Math.tan((fovDeg * Math.PI) / 360)) * FIT + depth / 2;
}

/** No turn: the bead mesh already has its hole along X, which is across the work of loom and peyote. */
const HOLE_ACROSS = [0, 0, 0, 1];
/** A quarter turn in the strip's plane, X onto Y: brick (its Fringe too) and a strand are threaded along the work. */
const HOLE_ALONG = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
/** For a size the geometry table has no hole for. */
const FALLBACK_HOLE_MM = 0.7;

/** The quaternion product a·b, as (x, y, z, w): the turn b, then the turn a. */
function times([ax, ay, az, aw]: number[], [bx, by, bz, bw]: number[]): number[] {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/**
 * Worn (ADR 0014 Q4): where a bead of the Flat strip goes when the strip is rolled into a ring round the vertical axis.
 * `across` is its place across the work in mm from the middle, which becomes its height; `along` is its share of the
 * beadwork length, 0 to 1, which becomes its angle, the middle in front (+z) and the two ends meeting at the back. The
 * strip is laid on its side first (its length left to right, its front still toward the camera), then bent.
 */
function onRing(across: number, along: number, radius: number, flatTurn: number[]): { centre: number[]; turn: number[] } {
  const angle = (along - 0.5) * 2 * Math.PI;
  const round = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
  return {
    centre: [radius * Math.sin(angle), across, radius * Math.cos(angle)],
    // `HOLE_ALONG` is the quarter turn that lays the strip on its side.
    turn: times(round, times(HOLE_ALONG, flatTurn)),
  };
}

export function design3dLayout({ cells, bead, mode, ...input }: Design3dInput): Design3dLayout {
  if (!design3dModes(input).includes(mode)) throw new RangeError(`This Design has no ${mode} mode`);
  const worn = mode === "worn";
  const { beadW, beadH } = designBeadGeometry(bead);
  // The editor's own stitch layout, so offsets and sizes match the grid on screen by construction. A strand is asked for as one
  // line (`wrap`, which only stringing reads): the editor's wrapping is only how the strand fits the screen.
  const layout = stitchLayout({ ...input, beadW, beadH, wrap: input.cols * input.rows });
  // That line runs left to right; stood on end, its first bead at the top, it runs along y like the length of every other work.
  const strung = input.stitch === "stringing";
  const width = strung ? layout.height : layout.width;
  const height = strung ? layout.width : layout.height;
  const holes = strung || input.stitch === "brick" ? HOLE_ALONG : HOLE_ACROSS;
  // The ring's circumference is the beadwork length, so the first and last rows meet.
  const radius = layout.lengthMm / (2 * Math.PI);
  const byEntry: number[][] = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] !== EMPTY) (byEntry[cells[i]] ??= []).push(i);

  const meshes: Design3dLayout["meshes"] = [];
  // `forEach` skips the holes, so an entry with no filled cell gets no mesh.
  byEntry.forEach((filled, entry) => {
    const centre = new Float32Array(filled.length * 3);
    const turn = new Float32Array(filled.length * 4);
    filled.forEach((cell, n) => {
      const box = layout.box(cell);
      const across = strung ? box.y + box.h / 2 : box.x + box.w / 2;
      const along = strung ? box.x + box.w / 2 : box.y + box.h / 2;
      // The layout's y runs down from the top left; in 3D y runs up and the drawing's middle is the origin.
      const at = worn
        ? onRing(across - width / 2, along / layout.lengthMm, radius, holes)
        : { centre: [across - width / 2, height / 2 - along, 0], turn: holes };
      centre.set(at.centre, n * 3);
      turn.set(at.turn, n * 4);
    });
    meshes.push({ entry, instances: { centre, turn } });
  });
  const hole = resolveGeometry({ sizeLabel: bead.beadSize, shape: bead.beadShape }).holeMm ?? FALLBACK_HOLE_MM;
  const outer = 2 * radius + beadH;
  return {
    bead: { shape: bead.beadShape, lengthMm: beadW, diameterMm: beadH, holeMm: Math.min(hole, MAX_HOLE_SHARE * beadH) },
    meshes,
    framing: worn ? { width: outer, height: width, depth: outer } : { width, height, depth: beadH },
  };
}
