/**
 * The pure 3D layout of the Design 3D view (issue #203, spec #201, ADR 0014): per Palette entry, where each bead sits and how
 * it is turned, and the framing the camera starts from. No WebGL and no DOM: the renderer and the dialog are tested in e2e.
 */
import { describe, expect, it } from "vitest";
import { FINISH_MATERIAL } from "~/lib/beading/bead-3d";
import { buildBeadMesh } from "~/lib/beading/bead-3d-render";
import { type Design3dEntry, design3dLayout, type Design3dInput, design3dPasses, framingDistance } from "~/lib/beading/design-3d";
import { design3dModes } from "~/lib/beading/design-3d-modes";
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

/** The beads of a `filled` Design in Worn, in cell order: the angle round the ring in degrees (0 at the front, the side the
 * camera starts on), the distance from the ring's axis, which is the vertical (y), and the height along it. */
const onRing = (input: Design3dInput) =>
  centres(design3dLayout({ ...input, mode: "worn" }).meshes[0].instances.centre).map(([x, y, z]) => ({
    angle: Math.round((Math.atan2(x, z) * 1800) / Math.PI) / 10,
    radius: Math.hypot(x, z),
    y,
  }));

describe("design3dLayout, Worn", () => {
  it("decision Q4, story 15: turns the position along the length into an angle round the ring, the middle of the length in front", () => {
    // 8 loom rows of 1.6 mm: each row is an eighth of the way round.
    const ring = onRing(filled("loom", 1, 8));

    expect(ring.map((b) => b.angle)).toEqual([-157.5, -112.5, -67.5, -22.5, 22.5, 67.5, 112.5, 157.5]);
  });

  it("decision Q4: makes the ring's circumference the beadwork length, every bead the same radius from the axis", () => {
    // 100 loom rows of 1.6 mm are 160 mm of beadwork: a radius of 160 / 2π = 25.465 mm.
    for (const bead of onRing(filled("loom", 3, 100))) expect(bead.radius).toBeCloseTo(25.465, 2);
  });

  it("decision Q4: makes a peyote ring's circumference its rows, without the half bead of the stagger, at every Drop count", () => {
    // 100 rows of 1.6 mm are 160 mm round (a radius of 25.465 mm), though the strip is 160.8 mm long.
    for (const drop of [1, 2, 3]) {
      for (const bead of onRing(filled("peyote", 6, 100, { drop }))) expect(bead.radius).toBeCloseTo(25.465, 2);
    }
  });

  const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  it("decision Q4, story 16: brings the first and last rows one row pitch apart across the seam, with no clasp gap", () => {
    const rows = 100;
    const z = centres(design3dLayout({ ...filled("loom", 1, rows), mode: "worn" }).meshes[0].instances.centre);

    // The same 1.6 mm that two neighbouring rows are apart anywhere else.
    expect(apart(z[0], z[rows - 1])).toBeCloseTo(1.6, 2);
    expect(apart(z[0], z[1])).toBeCloseTo(1.6, 2);
  });

  it("decision Q4, story 16: interlocks the staggered ends of peyote, every column one row pitch apart across the seam", () => {
    const rows = 100;
    for (const drop of [1, 2, 3]) {
      // Two Stitch groups, so one sits high and the other half a bead low.
      const cols = 2 * drop;
      const at = centres(design3dLayout({ ...filled("peyote", cols, rows, { drop }), mode: "worn" }).meshes[0].instances.centre);

      for (let c = 0; c < cols; c++) expect(apart(at[c], at[(rows - 1) * cols + c]), `drop ${drop}, column ${c}`).toBeCloseTo(1.6, 2);
    }
  });

  it("decision Q4, story 16: leaves no half bead at a brick seam at any Drop count, its stagger being across the work", () => {
    for (const drop of [1, 2, 3]) {
      const ring = onRing(filled("brick", 6, 100, { drop }));

      // 100 rows are 3.6 degrees apart, over the seam too.
      expect(360 - (ring[99 * 6].angle - ring[0].angle), `drop ${drop}`).toBeCloseTo(3.6, 1);
    }
  });

  it("decision Q4: runs the position across the work along the ring's axis, the Flat strip's right edge on top", () => {
    // 3 columns of 1.3 mm.
    expect(onRing(filled("loom", 3, 2)).map((b) => b.y)).toEqual([-1.3, 0, 1.3, -1.3, 0, 1.3]);
    // Peyote's stagger is along the length, so it shows as an angle, not a height.
    const peyote = onRing(filled("peyote", 2, 4));
    expect(peyote.map((b) => b.y).slice(0, 2)).toEqual([-0.65, 0.65]);
    // Odd column half a row on: 0.8 mm of the 6.4 mm round is 45 degrees.
    expect(peyote[1].angle - peyote[0].angle).toBeCloseTo(45, 1);
  });

  it("decision Q3, story 17: closes a strand into a ring", () => {
    // 50 beads of 1.3 mm are 65 mm of strand: one ring of radius 10.345 mm, 7.2 degrees a bead.
    const ring = onRing(filled("stringing", 1, 50));

    for (const bead of ring) expect(bead.radius).toBeCloseTo(10.345, 2);
    expect(ring.map((b) => b.y)).toEqual(Array(50).fill(0));
    expect([ring[0].angle, ring[1].angle, ring[49].angle]).toEqual([-176.4, -169.2, 176.4]);
  });

  it("decision Q4, stories 10 to 13: turns each bead with the ring: loom holes along the axis, brick and strand holes round it", () => {
    // 8 rows: bead k sits (k + 0.5) * 45 - 180 degrees round, and the way round there is (cos, 0, -sin) of that angle.
    // The Flat strip's hole points back along the length (up in Flat), so here it is the reverse: a hole has no front end.
    const round = Array.from({ length: 8 }, (_, k) => {
      const a = (((k + 0.5) * 45 - 180) * Math.PI) / 180;
      return [-Math.cos(a), 0, Math.sin(a)].map((v) => Math.round(v * 1000) / 1000 + 0);
    });
    const holes = (input: Design3dInput) => {
      const { turn } = design3dLayout({ ...input, mode: "worn" }).meshes[0].instances;
      return Array.from({ length: turn.length / 4 }, (_, i) => holeAxis(turn.slice(i * 4, i * 4 + 4)));
    };

    expect(holes(filled("loom", 1, 8))).toEqual(Array(8).fill([0, 1, 0]));
    expect(holes(filled("stringing", 1, 8))).toEqual(round);
    expect(holes(filled("brick", 1, 8))).toEqual(round);
  });

  it("decision Q4: keeps the beads' faces out: a bead's own front looks away from the axis wherever it sits", () => {
    // The bead mesh's +Z is the strip's front in Flat. A turn about the wrong axis would pass the hole-axis check for loom.
    const { centre, turn } = design3dLayout({ ...filled("loom", 1, 8), mode: "worn" }).meshes[0].instances;
    for (let i = 0; i < 8; i++) {
      const [x, y, z, w] = turn.slice(i * 4, i * 4 + 4);
      const front = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
      const [cx, , cz] = centre.slice(i * 3, i * 3 + 3);
      const r = Math.hypot(cx, cz);
      expect(front[0]).toBeCloseTo(cx / r, 5);
      expect(front[1]).toBeCloseTo(0, 5);
      expect(front[2]).toBeCloseTo(cz / r, 5);
    }
  });

  it("decision Q4: frames the whole ring: its outer diameter across and deep, the width of the work up", () => {
    // Radius 25.465 mm plus half a bead of 1.6 mm on each side; 3 columns of 1.3 mm.
    const { framing } = design3dLayout({ ...filled("loom", 3, 100), mode: "worn" });

    expect(framing.width).toBeCloseTo(52.53, 2);
    expect(framing.height).toBeCloseTo(3.9, 5);
    expect(framing.depth).toBeCloseTo(52.53, 2);
  });

  it("decision Q3, story 18: is refused for a brick Design with Fringe", () => {
    expect(() => design3dLayout({ ...filled("brick", 2, 4, { fringeRows: 2 }), mode: "worn" })).toThrow(RangeError);
  });
});

describe("design3dModes", () => {
  it("decision Q3: offers Flat and Worn for every stitch, Flat first", () => {
    for (const stitch of ["loom", "peyote", "brick", "stringing"] as const)
      expect(design3dModes({ stitch, rows: 4 })).toEqual(["flat", "worn"]);
  });

  it("decision Q3, story 18: offers only Flat for a brick Design with Fringe", () => {
    expect(design3dModes({ stitch: "brick", rows: 4, fringeRows: 1 })).toEqual(["flat"]);
    // Near misses: a brick with no Fringe, and a stitch that has none however many rows are said to be it.
    expect(design3dModes({ stitch: "brick", rows: 4, fringeRows: 0 })).toEqual(["flat", "worn"]);
    expect(design3dModes({ stitch: "loom", rows: 4, fringeRows: 2 })).toEqual(["flat", "worn"]);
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
  it("stands back for the height as seen from above: a tilted ring shows its depth too", () => {
    // From 30 degrees above, a box 2 high and 40 deep covers 2 * cos 30 + 40 * sin 30 = 21.732 mm of height:
    // half of it (10.866), a tenth of room around it, from the near face (20 mm out).
    expect(framingDistance({ width: 1, height: 2, depth: 40 }, { fovDeg: 90, aspect: 1, tilt: Math.PI / 6 })).toBeCloseTo(31.953, 3);
  });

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
