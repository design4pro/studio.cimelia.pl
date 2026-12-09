/**
 * The still sprite of the Bead 3D view (issue #178, spec #170, ADR 0013): what the Bead preview draws when WebGL2 is not
 * available or the GL context is lost. `beadSprite` is a pure drawing function over the Bead 3D spec that returns shapes
 * (polygons and ellipses with their fills); the Canvas 2D painter and the fallback switch are tested in e2e.
 */
import { describe, expect, it } from "vitest";
import { type Bead3dSpec, FINISH_MATERIAL } from "~/lib/beading/bead-3d";
import { type BeadSprite, beadSprite, type SpriteEllipse, type SpriteFill, type SpritePolygon } from "~/lib/beading/bead-3d-sprite";
import type { Finish } from "~/lib/domain";

const BOX = { width: 300, height: 225 };

/** An 11/0 round Bead (the shop's most common): 1.6 mm across, 1.3 mm long, 0.7 mm hole. */
function spec(over: Partial<Bead3dSpec> = {}, finish: Finish = "opaque"): Bead3dSpec {
  return {
    shape: "round",
    lengthMm: 1.3,
    diameterMm: 1.6,
    holeMm: 0.7,
    colorHex: "#2980b9",
    material: FINISH_MATERIAL[finish],
    label: { name: "Cobalt", finish },
    ...over,
  };
}

const ellipse = (sprite: BeadSprite, role: SpriteEllipse["role"]) => {
  const found = sprite.shapes.find((s): s is SpriteEllipse => s.kind === "ellipse" && s.role === role);
  if (!found) throw new Error(`no ${role} ellipse`);
  return found;
};
const polygon = (sprite: BeadSprite, role: SpritePolygon["role"]) => {
  const found = sprite.shapes.find((s): s is SpritePolygon => s.kind === "polygon" && s.role === role);
  if (!found) throw new Error(`no ${role} polygon`);
  return found;
};

/** Relative luminance of `#rrggbb`, 0 (black) to 1 (white), by the WCAG formula. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const stops = (fill: SpriteFill) => {
  if (fill.kind !== "linear") throw new Error("not a gradient");
  return fill.stops;
};

describe("stories 8, 25: beadSprite: the hole", () => {
  it("shows a hole inside the end face, as wide as the Bead's hole is against its diameter", () => {
    const sprite = beadSprite(spec({ shape: "cylinder" }), BOX);
    const hole = ellipse(sprite, "hole");
    const face = ellipse(sprite, "face");
    // 0.7 mm hole in a 1.6 mm bead: the hole is 0.7 / 1.6 of the body's width, and sits on the face.
    expect(hole.rx / (sprite.pxPerMm * 0.8)).toBeCloseTo(0.7 / 1.6, 2);
    expect(Math.hypot(hole.center.x - face.center.x, hole.center.y - face.center.y)).toBeLessThan(0.5);
    expect(hole.rx).toBeLessThan(face.rx);
    expect(hole.ry).toBeLessThan(face.ry);
  });

  it("draws the hole darker than the body, so it reads as a hole", () => {
    const sprite = beadSprite(spec(), BOX);
    const body = stops(polygon(sprite, "body").fill);
    const middle = body[Math.floor(body.length / 2)];
    const hole = ellipse(sprite, "hole").fill;
    const brightestHole = Math.max(...(hole.kind === "solid" ? [luminance(hole.color)] : hole.stops.map((s) => luminance(s.color))));
    expect(brightestHole).toBeLessThan(luminance(middle.color));
  });
});

/** The sprite's polygon in its own frame: `across` (up the picture, perpendicular to the axis) and `along` it, in px. */
function frame(sprite: BeadSprite) {
  const face = ellipse(sprite, "face");
  const n = { x: Math.cos(face.rotation), y: Math.sin(face.rotation) };
  const u = { x: -n.y, y: n.x };
  const points = polygon(sprite, "body").points.map((p) => ({ across: p.x * n.x + p.y * n.y, along: p.x * u.x + p.y * u.y }));
  return { points };
}
const widest = (points: { across: number }[]) => Math.max(...points.map((p) => p.across)) - Math.min(...points.map((p) => p.across));

describe("stories 5, 25: beadSprite: the shape", () => {
  it("a round Bead is a barrel: its flat end face is small against its belly, not a full-width end", () => {
    const sprite = beadSprite(spec({ shape: "round" }), BOX);
    // The model's round bead: corner radius 0.98 of the wall, so the face is 0.359 mm of the 0.8 mm radius.
    const share = (2 * ellipse(sprite, "face").rx) / widest(frame(sprite).points);
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.6);
  });

  it("a cylinder Bead keeps a wide flat face and straight sides", () => {
    const sprite = beadSprite(spec({ shape: "cylinder" }), BOX);
    const share = (2 * ellipse(sprite, "face").rx) / widest(frame(sprite).points);
    expect(share).toBeGreaterThan(0.85);
    expect(share).toBeLessThanOrEqual(1.001);
  });

  const outlines: [string, Partial<Bead3dSpec>][] = [
    ["a round Bead", { shape: "round" }],
    ["a cylinder", { shape: "cylinder" }],
    ["a long round Bead", { shape: "round", lengthMm: 4 }],
    ["a short wide cylinder", { shape: "cylinder", lengthMm: 0.4, diameterMm: 3, holeMm: 2.4 }],
  ];
  for (const [name, over] of outlines)
    it(`${name} has one smooth convex silhouette: the belly's bulge past the end face is part of it, with no notches`, () => {
      // Drop repeated points, then walk the edges: the angle turned at each vertex.
      const all = polygon(beadSprite(spec(over), BOX), "body").points;
      const points = all.filter((p, i) => Math.hypot(p.x - all[(i + 1) % all.length].x, p.y - all[(i + 1) % all.length].y) > 1e-6);
      const angles = points.map((p, i) => {
        const a = points[(i + 1) % points.length];
        const b = points[(i + 2) % points.length];
        const [e1x, e1y, e2x, e2y] = [a.x - p.x, a.y - p.y, b.x - a.x, b.y - a.y];
        return Math.atan2(e1x * e2y - e1y * e2x, e1x * e2x + e1y * e2y);
      });
      const total = angles.reduce((s, a) => s + a, 0);
      // Convex and simple: every turn is the same way (float noise aside) and they add up to exactly one full turn.
      const sign = Math.sign(total);
      expect(angles.filter((a) => a * sign < -1e-6)).toEqual([]);
      expect(Math.abs(total)).toBeCloseTo(2 * Math.PI, 3);
    });

  it("near miss: a round and a cylinder of the same size do not share a silhouette", () => {
    const round = ellipse(beadSprite(spec({ shape: "round" }), BOX), "face").rx;
    const cylinder = ellipse(beadSprite(spec({ shape: "cylinder" }), BOX), "face").rx;
    expect(cylinder).toBeGreaterThan(round * 1.5);
  });
});

describe("story 25: beadSprite: the fixed three-quarter view and the fit", () => {
  const extent = (sprite: BeadSprite) => {
    const points = polygon(sprite, "body").points;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };

  it("is a three-quarter view: the face is an ellipse, neither a line nor a circle, and the axis is not level", () => {
    const face = ellipse(beadSprite(spec(), BOX), "face");
    expect(face.ry / face.rx).toBeGreaterThan(0.45);
    expect(face.ry / face.rx).toBeLessThan(0.8);
    // The major axis of the face is across the bead: tipped from the vertical, and not flat on the picture.
    const tip = Math.abs(Math.abs(face.rotation) - Math.PI / 2);
    expect(tip).toBeGreaterThan(0.1);
    expect(tip).toBeLessThan(0.6);
  });

  it("is fixed: the same spec gives the same picture, and a bigger box the same picture scaled", () => {
    expect(beadSprite(spec(), BOX)).toEqual(beadSprite(spec(), BOX));
    const small = beadSprite(spec(), { width: 150, height: 112.5 });
    const big = beadSprite(spec(), { width: 300, height: 225 });
    expect(big.pxPerMm / small.pxPerMm).toBeCloseTo(2, 5);
    const [a, b] = [ellipse(small, "hole"), ellipse(big, "hole")];
    expect(b.rx / a.rx).toBeCloseTo(2, 5);
    expect(b.ry / b.rx).toBeCloseTo(a.ry / a.rx, 5);
  });

  const boxes: [string, { width: number; height: number }][] = [
    ["the 4:3 preview box", BOX],
    ["a tall box", { width: 100, height: 240 }],
    ["a wide box", { width: 400, height: 90 }],
  ];
  const beads: [string, Partial<Bead3dSpec>][] = [
    ["a round Bead", {}],
    ["a long cylinder", { shape: "cylinder", lengthMm: 6, diameterMm: 1.5, holeMm: 0.6 }],
    ["a short wide cylinder", { shape: "cylinder", lengthMm: 0.4, diameterMm: 3, holeMm: 2.4 }],
  ];
  for (const [boxName, box] of boxes)
    for (const [beadName, over] of beads)
      it(`${beadName} sits inside ${boxName} with a margin, centred`, () => {
        const { left, right, top, bottom } = extent(beadSprite(spec(over), box));
        expect(left).toBeGreaterThanOrEqual(box.width * 0.05);
        expect(box.width - right).toBeGreaterThanOrEqual(box.width * 0.05);
        expect(top).toBeGreaterThanOrEqual(box.height * 0.05);
        expect(box.height - bottom).toBeGreaterThanOrEqual(box.height * 0.05);
        expect((left + right) / 2).toBeCloseTo(box.width / 2, 3);
        expect((top + bottom) / 2).toBeCloseTo(box.height / 2, 3);
      });

  it("near miss: a box with no area gives finite numbers, not NaN", () => {
    const sprite = beadSprite(spec(), { width: 0, height: 0 });
    const numbers = sprite.shapes.flatMap((s) =>
      s.kind === "ellipse" ? [s.center.x, s.center.y, s.rx, s.ry] : s.points.flatMap((p) => [p.x, p.y]),
    );
    expect(numbers.every(Number.isFinite)).toBe(true);
  });
});

describe("stories 3, 9, 25: beadSprite: the fixed metallic shading", () => {
  const bodyStops = (over: Partial<Bead3dSpec>, finish: Finish) => stops(polygon(beadSprite(spec(over, finish), BOX), "body").fill);
  const lums = (list: { color: string }[]) => list.map((s) => luminance(s.color));
  const DARK = "#101820";

  it("gives the body a gradient across it, from the lit side to the shadow side, with ordered stops", () => {
    const list = bodyStops({}, "metallic");
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list[0].at).toBe(0);
    expect(list[list.length - 1].at).toBe(1);
    for (let i = 1; i < list.length; i++) expect(list[i].at, `stop ${i}`).toBeGreaterThan(list[i - 1].at);
    for (const s of list) expect(s.color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("a metallic Finish keeps a dark colour from going black: it has a bright reflection and a floor above black", () => {
    for (const finish of ["metallic", "galvanized"] as const) {
      const l = lums(bodyStops({ colorHex: DARK }, finish));
      expect(Math.max(...l), `${finish} brightest`).toBeGreaterThan(0.45);
      expect(Math.min(...l), `${finish} darkest`).toBeGreaterThan(0.04);
    }
    // Even a black metallic bead shows its form.
    const black = lums(bodyStops({ colorHex: "#000000" }, "metallic"));
    expect(Math.min(...black)).toBeGreaterThan(0.02);
    expect(Math.max(...black) - Math.min(...black)).toBeGreaterThan(0.3);
  });

  it("near miss: a matte Finish of the same dark colour has no bright reflection and may stay dark", () => {
    const matte = lums(bodyStops({ colorHex: DARK }, "matte"));
    const metallic = lums(bodyStops({ colorHex: DARK }, "metallic"));
    expect(Math.max(...matte)).toBeLessThan(0.3);
    expect(Math.max(...matte)).toBeLessThan(Math.max(...metallic));
  });

  it("a metal keeps its hue: the body stops of a blue metallic bead lean blue, not grey", () => {
    const list = bodyStops({ colorHex: "#2980b9" }, "metallic");
    const lean = list.filter((s) => {
      const [r, , b] = [1, 3, 5].map((i) => Number.parseInt(s.color.slice(i, i + 2), 16));
      return b > r + 20;
    });
    expect(lean.length).toBeGreaterThanOrEqual(3);
  });

  it("a glossy Finish has a stronger highlight on the lit side than a frosted one, and both stay on the body", () => {
    const glossy = beadSprite(spec({}, "luster"), BOX);
    const frosted = beadSprite(spec({}, "frosted"), BOX);
    const [g, f] = [polygon(glossy, "highlight"), polygon(frosted, "highlight")];
    expect(g.alpha).toBeGreaterThan(f.alpha);
    expect(f.alpha).toBeGreaterThan(0);
    const { points: bodyPoints } = frame(glossy);
    const body = Math.max(...bodyPoints.map((p) => p.across));
    const lowest = Math.min(...bodyPoints.map((p) => p.across));
    const highlight = polygon(glossy, "highlight").points.map(
      (p) => p.x * Math.cos(ellipse(glossy, "face").rotation) + p.y * Math.sin(ellipse(glossy, "face").rotation),
    );
    expect(Math.max(...highlight)).toBeLessThanOrEqual(body);
    expect(Math.min(...highlight)).toBeGreaterThanOrEqual(lowest);
    // On the lit side: the upper half of the body, where the gradient starts.
    expect(highlight.reduce((a, b) => a + b, 0) / highlight.length).toBeGreaterThan((body + lowest) / 2);
  });

  it("the highlight and the face lie inside the silhouette, so nothing is drawn beside the bead", () => {
    for (const shape of ["round", "cylinder"] as const) {
      const sprite = beadSprite(spec({ shape }, "luster"), BOX);
      const body = polygon(sprite, "body").points;
      const sign = Math.sign(body.reduce((s, p, i) => s + (p.x * body[(i + 1) % body.length].y - body[(i + 1) % body.length].x * p.y), 0));
      const inside = (p: { x: number; y: number }) =>
        body.every((a, i) => {
          const b = body[(i + 1) % body.length];
          return sign * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) >= -1e-6;
        });
      expect(
        polygon(sprite, "highlight").points.filter((p) => !inside(p)),
        `${shape} highlight`,
      ).toEqual([]);
      // The face ring: four points of its ellipse, left to a small tolerance for the hull's straight edges.
      const face = ellipse(sprite, "face");
      const [cos, sin] = [Math.cos(face.rotation), Math.sin(face.rotation)];
      const ring = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map((a) => ({
        x: face.center.x + face.rx * Math.cos(a) * cos - face.ry * Math.sin(a) * sin,
        y: face.center.y + face.rx * Math.cos(a) * sin + face.ry * Math.sin(a) * cos,
      }));
      expect(
        ring.filter((p) => !inside(p)),
        `${shape} face`,
      ).toEqual([]);
    }
  });

  it("a see-through Finish draws the bead at its opacity; the hole stays solid", () => {
    const glass = beadSprite(spec({}, "transparent"), BOX);
    expect(polygon(glass, "body").alpha).toBe(FINISH_MATERIAL.transparent.opacity);
    expect(ellipse(glass, "face").alpha).toBe(FINISH_MATERIAL.transparent.opacity);
    expect(ellipse(glass, "hole").alpha).toBe(1);
    const opaque = beadSprite(spec({}, "opaque"), BOX);
    expect(polygon(opaque, "body").alpha).toBe(1);
  });

  it("reads the colour as #rrggbb in either case, and an unreadable one draws grey, not NaN", () => {
    expect(bodyStops({ colorHex: "#2980B9" }, "matte")).toEqual(bodyStops({ colorHex: "#2980b9" }, "matte"));
    for (const bad of ["red", "#12", "#gggggg", "2980b9", ""]) {
      const list = bodyStops({ colorHex: bad }, "matte");
      for (const s of list) expect(s.color, bad).toMatch(/^#[0-9a-f]{6}$/);
    }
    // Grey in, grey out: every stop has three equal channels.
    for (const s of bodyStops({ colorHex: "red" }, "matte")) expect(s.color.slice(1, 3)).toBe(s.color.slice(3, 5));
  });
});
