// The pure 3D layout of the Design 3D view (issue #203, spec #201, ADR 0014): per Palette entry, where each bead sits in mm and
// how it is turned. No OGL and no DOM. Only the lazy `design-3d.client` chunk imports it, so the editor's entry path does not
// hold it. This far: loom, Flat.
import { type Bead3dSpec, FINISH_MATERIAL, type FinishMaterial, MAX_HOLE_SHARE } from "./bead-3d";
import { drawPasses } from "./bead-3d-render";
import type { BeadInstances } from "./bead-gl.client";
import { resolveGeometry } from "./geometry";
import { EMPTY } from "./grid";
import { designBeadGeometry } from "./sizing";
import { stitchLayout } from "./stitches";
import type { BeadShapeForDesign, Finish } from "~/lib/domain";

export type Design3dMode = "flat";

export type Design3dInput = {
  stitch: "loom";
  mode: Design3dMode;
  cols: number;
  rows: number;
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
 * How far along +z from the origin a camera with the vertical field of view `fovDeg` and the width-to-height `aspect` stands
 * to hold all of `framing` while it looks straight at it.
 */
export function framingDistance({ width, height, depth }: Design3dFraming, { fovDeg, aspect }: { fovDeg: number; aspect: number }): number {
  const half = Math.max(height / 2, width / 2 / aspect);
  return (half / Math.tan((fovDeg * Math.PI) / 360)) * FIT + depth / 2;
}

/** No turn: the bead mesh already has its hole along X, which is across a loom's work. */
const HOLE_ACROSS = [0, 0, 0, 1];
/** For a size the geometry table has no hole for. */
const FALLBACK_HOLE_MM = 0.7;

export function design3dLayout({ stitch, cols, rows, cells, bead }: Design3dInput): Design3dLayout {
  const { beadW, beadH } = designBeadGeometry(bead);
  // The editor's own stitch layout, so offsets and sizes match the grid on screen by construction.
  const layout = stitchLayout({ stitch, cols, rows, beadW, beadH });
  const byEntry: number[][] = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] !== EMPTY) (byEntry[cells[i]] ??= []).push(i);

  const meshes: Design3dLayout["meshes"] = [];
  // `forEach` skips the holes, so an entry with no filled cell gets no mesh.
  byEntry.forEach((filled, entry) => {
    const centre = new Float32Array(filled.length * 3);
    const turn = new Float32Array(filled.length * 4);
    filled.forEach((cell, n) => {
      const box = layout.box(cell);
      // The layout's y runs down from the top left; in 3D y runs up and the drawing's middle is the origin.
      centre.set([box.x + box.w / 2 - layout.width / 2, layout.height / 2 - (box.y + box.h / 2), 0], n * 3);
      turn.set(HOLE_ACROSS, n * 4);
    });
    meshes.push({ entry, instances: { centre, turn } });
  });
  const hole = resolveGeometry({ sizeLabel: bead.beadSize, shape: bead.beadShape }).holeMm ?? FALLBACK_HOLE_MM;
  return {
    bead: { shape: bead.beadShape, lengthMm: beadW, diameterMm: beadH, holeMm: Math.min(hole, MAX_HOLE_SHARE * beadH) },
    meshes,
    framing: { width: layout.width, height: layout.height, depth: beadH },
  };
}
