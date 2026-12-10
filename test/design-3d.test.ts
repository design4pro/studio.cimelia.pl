/**
 * The pure 3D layout of the Design 3D view (issue #203, spec #201, ADR 0014): per Palette entry, where each bead sits and how
 * it is turned, and the framing the camera starts from. No WebGL and no DOM: the renderer and the dialog are tested in e2e.
 */
import { describe, expect, it } from "vitest";
import { FINISH_MATERIAL } from "~/lib/beading/bead-3d";
import { buildBeadMesh } from "~/lib/beading/bead-3d-render";
import { type Design3dEntry, design3dLayout, type Design3dInput, design3dPasses, framingDistance } from "~/lib/beading/design-3d";
import type { Finish } from "~/lib/domain";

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

/** A Palette entry of a Bead with this Finish. */
const beadOf = (finish: Finish | null, hex = "#336699"): Design3dEntry => ({ hex, bead: { finish } });
/** A Custom colour: a Palette entry with no Bead. */
const custom = (hex: string): Design3dEntry => ({ hex, bead: null });
/** The meshes of one row of beads, one per Palette entry. */
const oneOfEach = (palette: Design3dEntry[]) =>
  design3dLayout(
    loom(
      palette.length,
      1,
      palette.map((_, i) => i),
    ),
  ).meshes;

describe("design3dPasses", () => {
  it("story 7, Q6: gives each Palette entry the material of its Bead's Finish, in the entry's own colour", () => {
    const palette = [beadOf("matte", "#111111"), beadOf("metallic", "#222222"), beadOf("silver-lined", "#333333"), beadOf("ab", "#444444")];
    const meshes = oneOfEach(palette);

    const { opaque } = design3dPasses(meshes, palette);

    expect(opaque.map((d) => [d.entry, d.look.colorHex, d.look.material])).toEqual([
      [0, "#111111", FINISH_MATERIAL.matte],
      [1, "#222222", FINISH_MATERIAL.metallic],
      [2, "#333333", FINISH_MATERIAL["silver-lined"]],
      [3, "#444444", FINISH_MATERIAL.ab],
    ]);
    // Each keeps the beads the layout gave it.
    expect(opaque.map((d) => d.instances)).toEqual(meshes.map((m) => m.instances));
  });

  it("story 8, Q6: draws a Bead with no Finish and a Custom colour as plain opaque beads of their colour", () => {
    const palette = [beadOf(null, "#abcdef"), custom("#c0392b")];

    const { opaque } = design3dPasses(oneOfEach(palette), palette);

    expect(opaque.map((d) => d.look)).toEqual([
      { colorHex: "#abcdef", material: FINISH_MATERIAL.opaque },
      { colorHex: "#c0392b", material: FINISH_MATERIAL.opaque },
    ]);
  });

  it("story 9, Q6: puts the see-through Finishes in the blended pass and all others in the opaque one, each in Palette order", () => {
    // Frosted, colour-lined and inside-colour are glass too, but not see-through: near misses for the blended pass.
    const palette = [
      beadOf("transparent"),
      beadOf("frosted"),
      custom("#c0392b"),
      beadOf("color-lined"),
      beadOf("transparent"),
      beadOf("inside-color"),
    ];

    const { opaque, blended } = design3dPasses(oneOfEach(palette), palette);

    expect(opaque.map((d) => d.entry)).toEqual([1, 2, 3, 5]);
    expect(blended.map((d) => d.entry)).toEqual([0, 4]);
    expect(blended[0].look.material).toBe(FINISH_MATERIAL.transparent);
  });

  it("has both passes empty for an empty grid", () => {
    expect(design3dPasses([], [])).toEqual({ opaque: [], blended: [] });
  });
});

/** A Design of 11/0 cylinders with every cell in entry 0, so mesh 0 lists the beads in cell order. */
const filled = (stitch: Design3dInput["stitch"], cols: number, rows: number, more: Partial<Design3dInput> = {}): Design3dInput => ({
  ...loom(cols, rows, Array<number>(cols * rows).fill(0)),
  stitch,
  ...more,
});

/** The [x, y] of every bead of a `filled` Design, in cell order; all of them must lie in the strip's plane. */
const flatCentres = (input: Design3dInput) =>
  centres(design3dLayout(input).meshes[0].instances.centre).map(([x, y, z]) => {
    expect(z).toBe(0);
    return [x, y];
  });

describe("design3dLayout, peyote Flat", () => {
  // Expected values worked by hand from the editor's boxes: 1.3 mm across, 1.6 mm along, odd Stitch groups 0.8 mm lower.
  it("story 11: drops every other column half a bead at Drop count 1", () => {
    expect(flatCentres(filled("peyote", 3, 2))).toEqual([
      [-1.3, 1.2],
      [0, 0.4],
      [1.3, 1.2],
      [-1.3, -0.4],
      [0, -1.2],
      [1.3, -0.4],
    ]);
  });

  it("story 11: drops every other Stitch group of two at Drop count 2", () => {
    expect(flatCentres(filled("peyote", 4, 1, { drop: 2 }))).toEqual([
      [-1.95, 0.4],
      [-0.65, 0.4],
      [0.65, -0.4],
      [1.95, -0.4],
    ]);
  });

  it("story 11: drops every other Stitch group of three at Drop count 3", () => {
    expect(flatCentres(filled("peyote", 6, 1, { drop: 3 }))).toEqual([
      [-3.25, 0.4],
      [-1.95, 0.4],
      [-0.65, 0.4],
      [0.65, -0.4],
      [1.95, -0.4],
      [3.25, -0.4],
    ]);
  });
});

// A brick bead stands on end: its box is 1.6 mm across and 1.3 mm along the work.
describe("design3dLayout, brick Flat", () => {
  it("story 12: shifts every other row half a bead to the right", () => {
    expect(flatCentres(filled("brick", 2, 3))).toEqual([
      [-1.2, 1.3],
      [0.4, 1.3],
      [-0.4, 0],
      [1.2, 0],
      [-1.2, -1.3],
      [0.4, -1.3],
    ]);
  });

  it("story 12: shifts every other row half a Stitch group at Drop count 2", () => {
    expect(flatCentres(filled("brick", 4, 2, { drop: 2 }))).toEqual([
      [-3.2, 0.65],
      [-1.6, 0.65],
      [0, 0.65],
      [1.6, 0.65],
      [-1.6, -0.65],
      [0, -0.65],
      [1.6, -0.65],
      [3.2, -0.65],
    ]);
  });

  it("story 12: hangs the Fringe straight under the body's bottom row", () => {
    // Two body rows, then two Fringe rows at the second body row's offset (without a Fringe, row 3 would shift back).
    expect(flatCentres(filled("brick", 2, 4, { fringeRows: 2 }))).toEqual([
      [-1.2, 1.95],
      [0.4, 1.95],
      [-0.4, 0.65],
      [1.2, 0.65],
      [-0.4, -0.65],
      [1.2, -0.65],
      [-0.4, -1.95],
      [1.2, -1.95],
    ]);
  });
});

describe("design3dLayout, stringing Flat", () => {
  it("story 13: lays the strand on one straight line in strand order, not the editor's wrapped lines", () => {
    // 50 beads of 1.3 mm make a 65 mm line; the editor wraps it after bead 40.
    const strand = flatCentres(filled("stringing", 1, 50));

    expect(strand.map(([x]) => x)).toEqual(Array(50).fill(0));
    // The first bead at the top, one bead length between neighbours, across the editor's wrap too.
    expect([0, 1, 39, 40, 49].map((i) => strand[i][1])).toEqual([31.85, 30.55, -18.85, -20.15, -31.85]);
  });

  it("story 13: frames the whole line, one bead wide and deep", () => {
    const { framing } = design3dLayout(filled("stringing", 1, 50));

    expect(framing.width).toBeCloseTo(1.6, 5);
    expect(framing.height).toBeCloseTo(65, 5);
    expect(framing.depth).toBeCloseTo(1.6, 5);
  });
});

describe("design3dLayout, hole axes", () => {
  /** The line each bead's hole lies on (a bead has no front end, so the sign is dropped). */
  const holeLines = (input: Design3dInput) => {
    const { turn } = design3dLayout(input).meshes[0].instances;
    return Array.from({ length: turn.length / 4 }, (_, i) => holeAxis(turn.slice(i * 4, i * 4 + 4)).map(Math.abs));
  };
  const ACROSS = [1, 0, 0];
  const ALONG = [0, 1, 0];

  it("story 11: runs the holes of peyote across the work", () => {
    expect(holeLines(filled("peyote", 4, 2, { drop: 2 }))).toEqual(Array(8).fill(ACROSS));
  });

  it("story 12: runs the holes of brick along the work, its Fringe included", () => {
    expect(holeLines(filled("brick", 2, 4))).toEqual(Array(8).fill(ALONG));
    expect(holeLines(filled("brick", 2, 4, { fringeRows: 2 }))).toEqual(Array(8).fill(ALONG));
  });

  it("story 13: runs the holes of a strand along it", () => {
    expect(holeLines(filled("stringing", 1, 5))).toEqual(Array(5).fill(ALONG));
  });
});

describe("design3dLayout, mesh level", () => {
  const FINE = { segs: 16, arcSteps: 4 };
  const COARSE = { segs: 6, arcSteps: 2 };
  const levelOf = (cols: number, rows: number) => design3dLayout(filled("loom", cols, rows)).meshLevel;

  it("story 30, Q7: gives a small Design the finer bead", () => {
    expect(levelOf(12, 20)).toEqual(FINE);
    expect(levelOf(1, 4_999)).toEqual(FINE);
  });

  it("story 30, Q7: keeps the finer bead at 5 000 cells and takes the coarser one from 5 001", () => {
    expect(levelOf(50, 100)).toEqual(FINE);
    expect(levelOf(3, 1_667)).toEqual(COARSE);
  });

  it("story 30, Q7: counts the cells of the grid, empty ones included", () => {
    const oneBead = [0, ...Array<number>(5_000).fill(-1)];

    expect(design3dLayout(loom(3, 1_667, oneBead)).meshLevel).toEqual(COARSE);
  });

  it("story 30, Q7: draws the largest grid, 30 000 cells, in at most 4 million triangles", () => {
    const { bead, meshLevel } = design3dLayout(filled("loom", 150, 200));

    expect(meshLevel).toEqual(COARSE);
    expect((buildBeadMesh(bead, meshLevel.segs, meshLevel.arcSteps).index.length / 3) * 30_000).toBe(3_240_000);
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
