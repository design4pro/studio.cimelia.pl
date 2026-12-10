/**
 * The pure 3D layout of the Design 3D view (issue #203, spec #201, ADR 0014): per Palette entry, where each bead sits and how
 * it is turned, and the framing the camera starts from. No WebGL and no DOM: the renderer and the dialog are tested in e2e.
 */
import { describe, expect, it } from "vitest";
import { design3dLayout, type Design3dInput, framingDistance } from "~/lib/beading/design-3d";

/** A loom Design of 11/0 cylinders: a cell is 1.3 mm across (along the hole) and 1.6 mm along the work. */
const loom = (cols: number, rows: number, cells: number[]): Design3dInput => ({
  stitch: "loom",
  mode: "flat",
  cols,
  rows,
  cells: Int8Array.from(cells),
  bead: { beadSize: "11/0", beadShape: "cylinder" },
});

/** The centres of one mesh as [x, y, z] triples, to 3 decimals (they are stored as 32-bit floats). */
const centres = (centre: Float32Array) =>
  Array.from({ length: centre.length / 3 }, (_, i) => Array.from(centre.slice(i * 3, i * 3 + 3), (v) => Math.round(v * 1000) / 1000 + 0));

/** Where the unit quaternion (x, y, z, w) points the mesh's hole axis, +X. Zero length is no turn at all, and fails. */
const holeAxis = ([x, y, z, w]: Float32Array) => {
  expect(Math.hypot(x, y, z, w)).toBeCloseTo(1, 5);
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)].map((v) => Math.round(v * 1000) / 1000 + 0);
};

describe("design3dLayout, loom Flat", () => {
  it("stories 5, 10, Q6: draws one bead per filled cell at its box centre, grouped by Palette entry, the strip centred on the origin", () => {
    // 3 x 2: entry 0, empty, entry 1 / entry 1, entry 0, empty
    const { meshes } = design3dLayout(loom(3, 2, [0, -1, 1, 1, 0, -1]));

    expect(meshes.map((m) => m.entry)).toEqual([0, 1]);
    // The drawing is 3.9 x 3.2 mm; row 0 is at the top (y up in 3D).
    expect(centres(meshes[0].instances.centre)).toEqual([
      [-1.3, 0.8, 0],
      [0, -0.8, 0],
    ]);
    expect(centres(meshes[1].instances.centre)).toEqual([
      [1.3, 0.8, 0],
      [-1.3, -0.8, 0],
    ]);
  });

  it("story 10: turns every bead so its hole runs across the work", () => {
    const { meshes } = design3dLayout(loom(2, 2, [0, 1, 1, 0]));
    const turns = meshes.flatMap((m) =>
      Array.from({ length: m.instances.turn.length / 4 }, (_, i) => m.instances.turn.slice(i * 4, i * 4 + 4)),
    );

    expect(turns).toHaveLength(4);
    // The bead mesh has its hole along X, and X is across a loom's work.
    for (const turn of turns) expect(holeAxis(turn)).toEqual([1, 0, 0]);
  });

  it("stories 5, 30: draws every filled cell of the largest grid once and nothing for the empty ones", () => {
    // 150 x 200 = 30 000 cells; every third one empty, the rest in entries 0 and 61 (the last a Palette can have).
    const cells = Array.from({ length: 30_000 }, (_, i) => (i % 3 === 0 ? -1 : i % 3 === 1 ? 0 : 61));
    const { meshes } = design3dLayout(loom(150, 200, cells));

    expect(meshes.map((m) => [m.entry, m.instances.centre.length / 3, m.instances.turn.length / 4])).toEqual([
      [0, 10_000, 10_000],
      [61, 10_000, 10_000],
    ]);
  });

  it("has no mesh at all for an empty grid", () => {
    expect(design3dLayout(loom(2, 2, [-1, -1, -1, -1])).meshes).toEqual([]);
  });

  it("story 6, Q6: makes every bead the Design's own shape and size", () => {
    expect(design3dLayout(loom(1, 1, [0])).bead).toEqual({ shape: "cylinder", lengthMm: 1.3, diameterMm: 1.6, holeMm: 0.8 });
    expect(design3dLayout({ ...loom(1, 1, [0]), bead: { beadSize: "8/0", beadShape: "round" } }).bead.shape).toBe("round");
  });

  it("frames the whole strip, empty cells included: the drawing's width and height, one bead deep", () => {
    const { framing } = design3dLayout(loom(3, 2, [0, -1, -1, -1, -1, -1]));

    expect(framing.width).toBeCloseTo(3.9, 5);
    expect(framing.height).toBeCloseTo(3.2, 5);
    expect(framing.depth).toBeCloseTo(1.6, 5);
  });
});

describe("framingDistance", () => {
  // At 90 degrees the camera sees as far to each side as it is away, so the numbers can be worked by hand:
  // the limiting half side (10 mm), a tenth of room around it, from the box's near face (1 mm out).
  it("stands back far enough for the height of a tall strip", () => {
    expect(framingDistance({ width: 10, height: 20, depth: 2 }, { fovDeg: 90, aspect: 1 })).toBeCloseTo(12, 5);
  });

  it("stands back far enough for the width of a wide one, a wider picture needing less", () => {
    expect(framingDistance({ width: 40, height: 10, depth: 2 }, { fovDeg: 90, aspect: 2 })).toBeCloseTo(12, 5);
    expect(framingDistance({ width: 20, height: 10, depth: 2 }, { fovDeg: 90, aspect: 0.5 })).toBeCloseTo(23, 5);
  });
});
