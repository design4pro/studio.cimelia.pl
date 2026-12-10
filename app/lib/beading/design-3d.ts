// The pure 3D layout of the Design 3D view (issue #203, spec #201, ADR 0014): per Palette entry, where each bead sits in mm and
// how it is turned. No OGL and no DOM. Only the lazy `design-3d.client` chunk imports it, so the editor's entry path does not
// hold it. This far: every stitch, Flat.
import { type Bead3dSpec, FINISH_MATERIAL, type FinishMaterial, MAX_HOLE_SHARE } from "./bead-3d";
import { drawPasses } from "./bead-3d-render";
import type { BeadInstances } from "./bead-gl.client";
import { resolveGeometry } from "./geometry";
import { EMPTY } from "./grid";
import { designBeadGeometry } from "./sizing";
import { type StitchInput, stitchLayout } from "./stitches";
import type { BeadShapeForDesign, Finish } from "~/lib/domain";

export type Design3dMode = "flat";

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
  /** How finely to build `bead`: coarser for a large grid. */
  meshLevel: MeshLevel;
};

/** `buildBeadMesh`'s steps: `segs` round the hole, `arcSteps` along each rounded corner. */
export type MeshLevel = { segs: number; arcSteps: number };

/** The most cells (empty ones too) a grid can have and still get the finer bead (ADR 0014, Q7). */
const FINE_MESH_MAX_CELLS = 5_000;
/** 416 triangles a bead: about 2 million at most. */
const FINE_MESH: MeshLevel = { segs: 16, arcSteps: 4 };
/** 108 triangles a bead: about 3.2 million at the largest grid (30 000 cells), where the finer bead would make 12.5 million. */
const COARSE_MESH: MeshLevel = { segs: 6, arcSteps: 2 };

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
 * How far along +z from the origin a camera with the vertical field of view `fovDeg` and the width-to-height `aspect` stands
 * to hold all of `framing` while it looks straight at it.
 */
export function framingDistance({ width, height, depth }: Design3dFraming, { fovDeg, aspect }: { fovDeg: number; aspect: number }): number {
  const half = Math.max(height / 2, width / 2 / aspect);
  return (half / Math.tan((fovDeg * Math.PI) / 360)) * FIT + depth / 2;
}

/** No turn: the bead mesh already has its hole along X, which is across the work of loom and peyote. */
const HOLE_ACROSS = [0, 0, 0, 1];
/** A quarter turn in the strip's plane, X onto Y: brick (its Fringe too) and a strand are threaded along the work. */
const HOLE_ALONG = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
/** For a size the geometry table has no hole for. */
const FALLBACK_HOLE_MM = 0.7;

export function design3dLayout({ cells, bead, ...input }: Design3dInput): Design3dLayout {
  const { beadW, beadH } = designBeadGeometry(bead);
  // The editor's own stitch layout, so offsets and sizes match the grid on screen by construction. A strand is asked for as one
  // line (`wrap`, which only stringing reads): the editor's wrapping is only how the strand fits the screen.
  const layout = stitchLayout({ ...input, beadW, beadH, wrap: input.cols * input.rows });
  // That line runs left to right; stood on end, its first bead at the top, it runs along y like the length of every other work.
  const strung = input.stitch === "stringing";
  const width = strung ? layout.height : layout.width;
  const height = strung ? layout.width : layout.height;
  const holes = strung || input.stitch === "brick" ? HOLE_ALONG : HOLE_ACROSS;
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
      centre.set([across - width / 2, height / 2 - along, 0], n * 3);
      turn.set(holes, n * 4);
    });
    meshes.push({ entry, instances: { centre, turn } });
  });
  const hole = resolveGeometry({ sizeLabel: bead.beadSize, shape: bead.beadShape }).holeMm ?? FALLBACK_HOLE_MM;
  return {
    bead: { shape: bead.beadShape, lengthMm: beadW, diameterMm: beadH, holeMm: Math.min(hole, MAX_HOLE_SHARE * beadH) },
    meshes,
    framing: { width, height, depth: beadH },
    meshLevel: cells.length > FINE_MESH_MAX_CELLS ? COARSE_MESH : FINE_MESH,
  };
}
