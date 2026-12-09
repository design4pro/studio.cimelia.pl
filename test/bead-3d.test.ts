/**
 * The pure model of the Bead 3D view (issue #174, spec #170, ADR 0013): the Bead 3D spec a renderer and the fallback sprite
 * both read, the Finish to material table, the turning state and the bead mesh. No WebGL and no DOM: the renderer and its
 * toggle are tested in e2e.
 */
import { describe, expect, it } from "vitest";
import {
  type Bead3dDesign,
  type Bead3dEntry,
  type Bead3dSpec,
  bead3dSpec,
  FINISH_MATERIAL,
  MAX_HOLE_SHARE,
  sameBead3dSpec,
} from "~/lib/beading/bead-3d";
import {
  AUTO_TURN_SPEED,
  advanceTurning,
  buildBeadMesh,
  DRAG_SPEED,
  dragTurning,
  drawPasses,
  keyTurning,
  type MeshData,
  RENDER_MARKER,
  startTurning,
  TURN_STEP,
} from "~/lib/beading/bead-3d-render";
import { resolveGeometry } from "~/lib/beading/geometry";
import { type BeadShapeForDesign, FINISHES, type Finish, type Shape } from "~/lib/domain";

const ROUND_DESIGN: Bead3dDesign = { beadSize: "11/0", beadShape: "round" };
const CYLINDER_DESIGN: Bead3dDesign = { beadSize: "11/0", beadShape: "cylinder" };
const DESIGNS: [string, Bead3dDesign][] = [
  ["round", ROUND_DESIGN],
  ["cylinder", CYLINDER_DESIGN],
];

type BeadOver = Partial<NonNullable<Bead3dEntry["bead"]>>;

/** A Palette entry with a Bead; `over` replaces fields of the Bead. */
function beadEntry(over: BeadOver = {}, hex = "#aabbcc"): Bead3dEntry {
  return {
    hex,
    bead: {
      name: "Cobalt",
      colorHex: "#112233",
      shape: null,
      finish: null,
      geometry: resolveGeometry({ sizeLabel: null, shape: null }),
      ...over,
    },
  };
}

const customColour: Bead3dEntry = { hex: "#c0392b", bead: null };

describe("bead3dSpec: shape", () => {
  const cases: [Shape | null, BeadShapeForDesign, "round" | "cylinder"][] = [
    // the Bead's own shape wins when it is round or cylinder, against both Design shapes
    ["round", "round", "round"],
    ["round", "cylinder", "round"],
    ["cylinder", "round", "cylinder"],
    ["cylinder", "cylinder", "cylinder"],
    // a third shape and none take the Design's shape
    ["bicone", "round", "round"],
    ["bicone", "cylinder", "cylinder"],
    [null, "round", "round"],
    [null, "cylinder", "cylinder"],
  ];
  it.each(cases)("a Bead of shape %s in a %s Design is drawn %s", (beadShape, designShape, expected) => {
    const design: Bead3dDesign = { beadSize: "11/0", beadShape: designShape };

    expect(bead3dSpec(beadEntry({ shape: beadShape }), design)?.shape).toBe(expected);
  });

  it("near miss: the other catalog shapes do not count as round or cylinder", () => {
    const others: Shape[] = ["cube", "bugle", "drop", "triangle", "hex", "magatama", "peanut", "rondelle", "other"];

    for (const shape of others) {
      expect(bead3dSpec(beadEntry({ shape }), CYLINDER_DESIGN)?.shape, shape).toBe("cylinder");
      expect(bead3dSpec(beadEntry({ shape }), ROUND_DESIGN)?.shape, shape).toBe("round");
    }
  });
});

const mm = (over: Parameters<typeof resolveGeometry>[0]) => resolveGeometry(over);

describe("bead3dSpec: mm per value", () => {
  it("takes the Bead's own length, diameter and hole", () => {
    const geometry = mm({ lengthMm: 1.8, diameterMm: 2.5, holeMm: 0.9 });

    const spec = bead3dSpec(beadEntry({ geometry }), ROUND_DESIGN);

    expect(spec).toMatchObject({ lengthMm: 1.8, diameterMm: 2.5, holeMm: 0.9 });
  });

  it("fills each missing value from the Design's size defaults, keeping the ones the Bead has", () => {
    // a generic round 11/0 row (Miyuki and Toho averaged): D 2.1, H 1.43, hole 0.725
    const geometry = mm({ diameterMm: 2.5 });

    const spec = bead3dSpec(beadEntry({ geometry }), ROUND_DESIGN);

    expect(spec).toMatchObject({ diameterMm: 2.5 });
    expect(spec?.lengthMm).toBeCloseTo(1.43, 3);
    expect(spec?.holeMm).toBeCloseTo(0.725, 3);
  });

  it("uses the defaults of the Design's own shape and size", () => {
    // Delica 11/0: D 1.6, H 1.3, hole 0.8
    const spec = bead3dSpec(beadEntry(), CYLINDER_DESIGN);

    expect(spec).toMatchObject({ diameterMm: 1.6, lengthMm: 1.3, holeMm: 0.8 });
  });

  it("falls back to 1.3 / 1.6 / 0.7 mm when the Bead and the Design's size give nothing", () => {
    const spec = bead3dSpec(beadEntry(), { beadSize: "not a size", beadShape: "round" });

    expect(spec).toMatchObject({ lengthMm: 1.3, diameterMm: 1.6, holeMm: 0.7 });
  });

  it("near miss: a value that is zero, negative or not a number counts as missing", () => {
    const geometry = { ...mm({}), lengthMm: 0, diameterMm: -2, holeMm: Number.NaN };

    const spec = bead3dSpec(beadEntry({ geometry }), CYLINDER_DESIGN);

    expect(spec).toMatchObject({ lengthMm: 1.3, diameterMm: 1.6, holeMm: 0.8 });
  });

  it("caps the hole at 0.8 of the diameter", () => {
    const spec = bead3dSpec(beadEntry({ geometry: mm({ diameterMm: 2, lengthMm: 1.5, holeMm: 1.9 }) }), ROUND_DESIGN);

    expect(spec?.holeMm).toBeCloseTo(1.6, 6);
  });

  it("near miss: a hole at or just under the cap stays as it is", () => {
    const atCap = bead3dSpec(beadEntry({ geometry: mm({ diameterMm: 2, lengthMm: 1.5, holeMm: 1.6 }) }), ROUND_DESIGN);
    const under = bead3dSpec(beadEntry({ geometry: mm({ diameterMm: 2, lengthMm: 1.5, holeMm: 1.59 }) }), ROUND_DESIGN);

    expect(atCap?.holeMm).toBeCloseTo(1.6, 6);
    expect(under?.holeMm).toBeCloseTo(1.59, 6);
  });

  it("caps a default hole against the diameter it ends up with", () => {
    // the Bead's own 0.9 mm diameter with the Design's 0.725 mm hole: 0.725 > 0.8 * 0.9
    const spec = bead3dSpec(beadEntry({ geometry: mm({ diameterMm: 0.9 }) }), ROUND_DESIGN);

    expect(spec?.holeMm).toBeCloseTo(0.72, 6);
  });
});

describe("bead3dSpec: colour and Custom colour", () => {
  it("draws the Bead's own colour, not the entry's", () => {
    expect(bead3dSpec(beadEntry({ colorHex: "#112233" }, "#aabbcc"), ROUND_DESIGN)?.colorHex).toBe("#112233");
  });

  it("falls back to the entry's hex when the Bead has no colour", () => {
    expect(bead3dSpec(beadEntry({ colorHex: null }, "#aabbcc"), ROUND_DESIGN)?.colorHex).toBe("#aabbcc");
  });

  it("near miss: an empty colour counts as no colour", () => {
    expect(bead3dSpec(beadEntry({ colorHex: "" }, "#aabbcc"), ROUND_DESIGN)?.colorHex).toBe("#aabbcc");
  });

  it.each(DESIGNS)("a Custom colour has no Bead 3D spec in a %s Design", (_name, design) => {
    expect(bead3dSpec(customColour, design)).toBeNull();
  });
});

/** Finishes of glass that lets light through, so a material may be under full opacity. */
const SEE_THROUGH: Finish[] = ["transparent", "silver-lined", "gold-lined", "color-lined", "gilt-lined", "inside-color"];

describe("FINISH_MATERIAL", () => {
  it("has a material for every Finish and none for anything else", () => {
    // The compiler enforces the same through `Record<Finish, FinishMaterial>`; this guards the table's runtime keys.
    expect(Object.keys(FINISH_MATERIAL).sort()).toEqual([...FINISHES].sort());
  });

  it.each(FINISHES)("%s: every value is in range", (finish) => {
    const m = FINISH_MATERIAL[finish];

    for (const key of ["roughness", "metalness", "clearcoat", "iridescence", "tint"] as const) {
      expect(m[key], key).toBeGreaterThanOrEqual(0);
      expect(m[key], key).toBeLessThanOrEqual(1);
    }
    // opacity 0 draws nothing
    expect(m.opacity).toBeGreaterThan(0);
    expect(m.opacity).toBeLessThanOrEqual(1);
  });

  it("is under full opacity for see-through Finishes only", () => {
    const underOne = FINISHES.filter((f) => FINISH_MATERIAL[f].opacity < 1);

    for (const finish of underOne) expect(SEE_THROUGH, finish).toContain(finish);
    // near miss: plain, matte, metal and shimmer Finishes stay opaque
    for (const finish of ["opaque", "matte", "metallic", "galvanized", "frosted", "luster", "ab", "rainbow", "ceylon", "other"] as const) {
      expect(FINISH_MATERIAL[finish].opacity, finish).toBe(1);
    }
  });

  it("lets light through a transparent Finish", () => {
    expect(FINISH_MATERIAL.transparent.opacity).toBeLessThan(1);
  });
});

describe("bead3dSpec: material and label", () => {
  it("gives a Bead with no Finish the opaque material", () => {
    const spec = bead3dSpec(beadEntry({ finish: null }), ROUND_DESIGN);

    expect(spec?.material).toEqual(FINISH_MATERIAL.opaque);
    expect(spec?.material.opacity).toBe(1);
  });

  it.each(FINISHES)("gives a Bead with the %s Finish that Finish's material", (finish) => {
    expect(bead3dSpec(beadEntry({ finish }), ROUND_DESIGN)?.material).toEqual(FINISH_MATERIAL[finish]);
  });

  it("names a Bead and its Finish in the label parts", () => {
    expect(bead3dSpec(beadEntry({ name: "Cobalt AB", finish: "ab" }), ROUND_DESIGN)?.label).toEqual({ name: "Cobalt AB", finish: "ab" });
  });

  it("names the Bead alone when it has no Finish", () => {
    expect(bead3dSpec(beadEntry({ name: "Cobalt", finish: null }), ROUND_DESIGN)?.label).toEqual({ name: "Cobalt", finish: null });
  });
});

const TAU = Math.PI * 2;

describe("turning", () => {
  it("starts turning on its own, from angle 0", () => {
    const state = startTurning({ reducedMotion: false });

    expect(state).toMatchObject({ angle: 0, auto: true });
  });

  it("never turns on its own under reduced motion, whatever the time", () => {
    const state = startTurning({ reducedMotion: true });

    expect(state.auto).toBe(false);
    expect(advanceTurning(state, 60).angle).toBe(0);
  });

  it("turns by speed times time while auto-turn is on", () => {
    const state = startTurning({ reducedMotion: false });

    expect(advanceTurning(state, 2).angle).toBeCloseTo(2 * AUTO_TURN_SPEED, 9);
  });

  it("near miss: no time passed means no turn, and a negative time never turns back", () => {
    const state = startTurning({ reducedMotion: false });

    expect(advanceTurning(state, 0).angle).toBe(0);
    expect(advanceTurning(state, -1).angle).toBe(0);
  });

  it("stops auto-turn for good at the first drag and turns by the drag", () => {
    const dragged = dragTurning(startTurning({ reducedMotion: false }), 100);

    expect(dragged.auto).toBe(false);
    expect(dragged.angle).toBeCloseTo(100 * DRAG_SPEED, 9);
    expect(advanceTurning(dragged, 60).angle).toBe(dragged.angle);
  });

  it("stops auto-turn at a drag of no distance too, and a drag to the left turns back", () => {
    expect(dragTurning(startTurning({ reducedMotion: false }), 0).auto).toBe(false);
    expect(dragTurning({ angle: 1, auto: false, step: TURN_STEP }, -10).angle).toBeCloseTo(1 - 10 * DRAG_SPEED, 9);
  });

  it("turns by one fixed step on an arrow key, right forward and left back, and stops auto-turn", () => {
    const start = startTurning({ reducedMotion: false });

    const right = keyTurning(start, "ArrowRight");
    const left = keyTurning({ ...start, angle: 1 }, "ArrowLeft");

    expect(right).toMatchObject({ auto: false });
    expect(right.angle).toBeCloseTo(start.step, 9);
    expect(left.angle).toBeCloseTo(1 - start.step, 9);
    expect(keyTurning(right, "ArrowRight").angle).toBeCloseTo(2 * start.step, 9);
  });

  it("near miss: another key changes nothing, auto-turn included", () => {
    const start = startTurning({ reducedMotion: false });

    for (const key of ["ArrowUp", "ArrowDown", "a", " ", "Enter", "Right", "arrowright"]) {
      expect(keyTurning(start, key), key).toEqual(start);
    }
  });

  it("keeps the angle in [0, 2 pi): it wraps going on and going back", () => {
    const nearEnd = { angle: TAU - 0.01, auto: false, step: 0.05 };

    expect(keyTurning(nearEnd, "ArrowRight").angle).toBeCloseTo(0.04, 9);
    expect(keyTurning({ angle: 0.01, auto: false, step: 0.05 }, "ArrowLeft").angle).toBeCloseTo(TAU - 0.04, 9);
    expect(dragTurning({ angle: 0, auto: false, step: 0.05 }, -1).angle).toBeGreaterThanOrEqual(0);
    expect(advanceTurning({ angle: TAU - 0.01, auto: true, step: 0.05 }, 1).angle).toBeLessThan(TAU);
  });

  it("near miss: a whole turn lands on 0, not on 2 pi", () => {
    expect(keyTurning({ angle: TAU - 0.05, auto: false, step: 0.05 }, "ArrowRight").angle).toBe(0);
    expect(keyTurning({ angle: 0, auto: false, step: 0.05 }, "ArrowLeft").angle).toBeLessThan(TAU);
  });

  it("does not change the state it is given", () => {
    const start = startTurning({ reducedMotion: false });
    const copy = { ...start };

    advanceTurning(start, 1);
    dragTurning(start, 5);
    keyTurning(start, "ArrowRight");

    expect(start).toEqual(copy);
  });
});

type Dims = Pick<Bead3dSpec, "shape" | "lengthMm" | "diameterMm" | "holeMm">;
const MESH_CASES: [string, Dims][] = [
  ["a round 11/0 bead", { shape: "round", lengthMm: 1.43, diameterMm: 2.1, holeMm: 0.725 }],
  ["a Delica", { shape: "cylinder", lengthMm: 1.3, diameterMm: 1.6, holeMm: 0.8 }],
  ["a long cylinder", { shape: "cylinder", lengthMm: 6, diameterMm: 2, holeMm: 0.5 }],
  ["a round bead with a hole over the cap", { shape: "round", lengthMm: 1.5, diameterMm: 2, holeMm: 1.9 }],
  ["a cylinder with a hole over the cap", { shape: "cylinder", lengthMm: 1.5, diameterMm: 2, holeMm: 1.9 }],
  ["a flat round bead", { shape: "round", lengthMm: 0.4, diameterMm: 3, holeMm: 1 }],
];

type Tri = [number, number, number];
type Vec3 = [number, number, number];
const vertex = (m: MeshData, i: number): Vec3 => [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]];
const normalOf = (m: MeshData, i: number): Vec3 => [m.normal[i * 3], m.normal[i * 3 + 1], m.normal[i * 3 + 2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const radius = (p: Vec3) => Math.hypot(p[1], p[2]);
const triangles = (m: MeshData): Tri[] => {
  const out: Tri[] = [];
  for (let i = 0; i < m.index.length; i += 3) out.push([m.index[i], m.index[i + 1], m.index[i + 2]]);
  return out;
};
/** Vertices at the same place (a ring's seam repeats its first vertex) get one id. */
function weld(m: MeshData) {
  const ids = new Map<string, number>();
  const of: number[] = [];
  for (let i = 0; i < m.position.length / 3; i++) {
    const key = vertex(m, i)
      .map((v) => Math.round(v * 1e5))
      .join(",");
    if (!ids.has(key)) ids.set(key, ids.size);
    of.push(ids.get(key) as number);
  }
  return of;
}

describe("buildBeadMesh", () => {
  it.each(MESH_CASES)("%s: every index points at a vertex and every value is finite", (_name, dims) => {
    const mesh = buildBeadMesh(dims);

    expect(mesh.index.length % 3).toBe(0);
    expect(mesh.index.length).toBeGreaterThan(0);
    expect(Math.max(...mesh.index)).toBeLessThan(mesh.position.length / 3);
    expect(mesh.normal.length).toBe(mesh.position.length);
    expect([...mesh.position, ...mesh.normal].every(Number.isFinite)).toBe(true);
  });

  it.each(MESH_CASES)("%s: every normal has unit length", (_name, dims) => {
    const mesh = buildBeadMesh(dims);

    for (let i = 0; i < mesh.position.length / 3; i++) expect(Math.hypot(...normalOf(mesh, i))).toBeCloseTo(1, 5);
  });

  it.each(MESH_CASES)("%s: the surface is closed, with the bore joined to both faces", (_name, dims) => {
    const mesh = buildBeadMesh(dims);
    const id = weld(mesh);
    const uses = new Map<string, number>();
    for (const [a, b, c] of triangles(mesh)) {
      // a triangle with two vertices in one place has no area
      expect(new Set([id[a], id[b], id[c]]).size, "degenerate triangle").toBe(3);
      for (const [p, q] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = [id[p], id[q]].sort((x, y) => x - y).join("-");
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }

    // every edge is shared by exactly two triangles: no gap between the faces, the barrel and the bore
    expect([...uses.values()].every((n) => n === 2)).toBe(true);
  });

  it.each(MESH_CASES)("%s: the bore is a tube of the hole's radius along the X axis, open at both faces", (_name, dims) => {
    const mesh = buildBeadMesh(dims);
    const wall = Math.min(dims.holeMm / 2, (dims.diameterMm / 2) * MAX_HOLE_SHARE);
    const rim = [...Array(mesh.position.length / 3).keys()].filter((i) => Math.abs(radius(vertex(mesh, i)) - wall) < 1e-6);
    const xs = rim.map((i) => vertex(mesh, i)[0]);

    expect(rim.length).toBeGreaterThan(0);
    expect(Math.min(...xs)).toBeCloseTo(-dims.lengthMm / 2, 6);
    expect(Math.max(...xs)).toBeCloseTo(dims.lengthMm / 2, 6);
    // a ring of the bore halfway along the hole
    expect(xs.some((x) => Math.abs(x) < 1e-6)).toBe(true);
    // nothing is nearer the axis than the bore
    for (let i = 0; i < mesh.position.length / 3; i++) expect(radius(vertex(mesh, i))).toBeGreaterThanOrEqual(wall - 1e-6);
  });

  it.each(MESH_CASES)("%s: fits its length and diameter", (_name, dims) => {
    const mesh = buildBeadMesh(dims);
    const points = [...Array(mesh.position.length / 3).keys()].map((i) => vertex(mesh, i));

    expect(Math.max(...points.map((p) => radius(p)))).toBeCloseTo(dims.diameterMm / 2, 6);
    expect(Math.max(...points.map((p) => Math.abs(p[0])))).toBeCloseTo(dims.lengthMm / 2, 6);
  });

  it.each(MESH_CASES)("%s: the bore's normals face the axis and the outside's face away from it", (_name, dims) => {
    const mesh = buildBeadMesh(dims);
    const wall = Math.min(dims.holeMm / 2, (dims.diameterMm / 2) * MAX_HOLE_SHARE);
    let bore = 0;
    let barrel = 0;

    for (let i = 0; i < mesh.position.length / 3; i++) {
      const p = vertex(mesh, i);
      const n = normalOf(mesh, i);
      const radial: Vec3 = [0, p[1] / radius(p), p[2] / radius(p)];
      const inBore = Math.abs(radius(p) - wall) < 1e-6 && Math.abs(p[0]) < dims.lengthMm / 2 - 1e-6;
      if (inBore) {
        bore++;
        expect(dot(n, radial)).toBeCloseTo(-1, 5);
      }
      // the widest ring: the top of the barrel
      if (Math.abs(radius(p) - dims.diameterMm / 2) < 1e-6) {
        barrel++;
        // smooth shading tilts a ring a little toward its neighbours on the curve
        expect(dot(n, radial)).toBeGreaterThan(0.95);
      }
    }
    expect(bore).toBeGreaterThan(0);
    expect(barrel).toBeGreaterThan(0);
  });

  it.each(MESH_CASES)("%s: each triangle winds the way its normals point", (_name, dims) => {
    const mesh = buildBeadMesh(dims);

    for (const [a, b, c] of triangles(mesh)) {
      const facing = cross(sub(vertex(mesh, b), vertex(mesh, a)), sub(vertex(mesh, c), vertex(mesh, a)));
      const mean: Vec3 = [0, 1, 2].map((k) => normalOf(mesh, a)[k] + normalOf(mesh, b)[k] + normalOf(mesh, c)[k]) as Vec3;
      expect(dot(facing, mean)).toBeGreaterThan(0);
    }
  });

  it("near miss: a bigger hole cuts a wider bore, and the cap stops it short of the wall", () => {
    const small = buildBeadMesh({ shape: "round", lengthMm: 1.5, diameterMm: 2, holeMm: 0.5 });
    const large = buildBeadMesh({ shape: "round", lengthMm: 1.5, diameterMm: 2, holeMm: 5 });
    const nearest = (m: MeshData) => Math.min(...[...Array(m.position.length / 3).keys()].map((i) => radius(vertex(m, i))));

    expect(nearest(small)).toBeCloseTo(0.25, 6);
    expect(nearest(large)).toBeCloseTo(0.8, 6);
  });

  it("draws a round bead rounder than a cylinder: its face is smaller, with the same length and diameter", () => {
    const dims = { lengthMm: 1.5, diameterMm: 2, holeMm: 0.6 };
    // the flat part of the face at x = -L/2: vertices of the end plane
    const flat = (shape: "round" | "cylinder") => {
      const mesh = buildBeadMesh({ shape, ...dims });
      const onFace = [...Array(mesh.position.length / 3).keys()].map((i) => vertex(mesh, i)).filter((p) => Math.abs(p[0] + 0.75) < 1e-6);
      return Math.max(...onFace.map((p) => radius(p))) - Math.min(...onFace.map((p) => radius(p)));
    };

    expect(flat("cylinder")).toBeGreaterThan(flat("round") + 0.1);
  });
});

describe("drawPasses: how a material is drawn (ADR 0013, Q1)", () => {
  it("an opaque material is one pass over the front faces with depth writes on", () => {
    expect(drawPasses(FINISH_MATERIAL.opaque)).toEqual([{ cull: "back", blend: false, depthWrite: true }]);
  });

  it("a see-through material draws its back faces first, then its front faces, blended, with depth writes off", () => {
    expect(drawPasses(FINISH_MATERIAL.transparent)).toEqual([
      { cull: "front", blend: true, depthWrite: false },
      { cull: "back", blend: true, depthWrite: false },
    ]);
  });

  it("near misses: opacity of exactly 1 is opaque, a hair under 1 is see-through", () => {
    expect(drawPasses({ ...FINISH_MATERIAL.opaque, opacity: 1 })).toHaveLength(1);
    expect(drawPasses({ ...FINISH_MATERIAL.opaque, opacity: 0.99 })).toHaveLength(2);
  });

  it("every Finish gets passes that agree with its opacity: the lined ones are opaque, so they need no blending", () => {
    for (const finish of FINISHES) {
      const passes = drawPasses(FINISH_MATERIAL[finish]);
      expect(passes.length, finish).toBe(FINISH_MATERIAL[finish].opacity < 1 ? 2 : 1);
    }
    expect(drawPasses(FINISH_MATERIAL["silver-lined"])).toHaveLength(1);
    expect(drawPasses(FINISH_MATERIAL["color-lined"])).toHaveLength(1);
  });
});

describe("sameBead3dSpec: a spec drawn again only when what it draws changed", () => {
  const spec = (over: BeadOver = {}, design: Bead3dDesign = ROUND_DESIGN) => bead3dSpec(beadEntry(over), design);

  it("is true for two specs of equal value built from separate entries", () => {
    expect(sameBead3dSpec(spec(), spec())).toBe(true);
    expect(sameBead3dSpec(null, null)).toBe(true);
  });

  it("is false for a change of colour, Finish, name, shape or size, and for a Custom colour against a Bead", () => {
    const base = spec();
    expect(sameBead3dSpec(base, spec({ colorHex: "#112234" }))).toBe(false);
    expect(sameBead3dSpec(base, spec({ finish: "matte" }))).toBe(false);
    expect(sameBead3dSpec(base, spec({ name: "Cobalt 2" }))).toBe(false);
    expect(sameBead3dSpec(base, spec({}, CYLINDER_DESIGN))).toBe(false);
    expect(sameBead3dSpec(base, spec({ geometry: mm({ diameterMm: 2.5 }) }))).toBe(false);
    expect(sameBead3dSpec(base, null)).toBe(false);
    expect(sameBead3dSpec(null, base)).toBe(false);
  });

  it("near miss: a change the spec does not read (the entry's symbol-side data, the unused entry hex) is not a change", () => {
    const base = bead3dSpec(beadEntry({}, "#aabbcc"), ROUND_DESIGN);
    const other = bead3dSpec(beadEntry({}, "#000000"), ROUND_DESIGN); // the Bead's own colour wins over the entry's hex
    expect(sameBead3dSpec(base, other)).toBe(true);
  });
});

describe("buildBeadMesh: steps it cannot build with", () => {
  const dims: Dims = { shape: "round", lengthMm: 1.43, diameterMm: 2.1, holeMm: 0.725 };

  it("throws RENDER_MARKER, the string the budget check looks for, on too few or fractional steps", () => {
    for (const [segs, arcSteps] of [
      [2, 4],
      [16, 0],
      [16.5, 4],
      [16, 2.5],
      [Number.NaN, 4],
    ])
      expect(() => buildBeadMesh(dims, segs, arcSteps), `${segs}/${arcSteps}`).toThrow(RENDER_MARKER);
  });

  it("near miss: the smallest steps it accepts (3 around, 1 along a corner) build a mesh", () => {
    expect(buildBeadMesh(dims, 3, 1).index.length).toBeGreaterThan(0);
  });
});
