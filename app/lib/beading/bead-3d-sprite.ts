// The still sprite of the Bead 3D view (issue #178, spec #170, ADR 0013): a pure drawing function over the Bead 3D spec.
// No DOM and no canvas: `beadSprite` returns shapes with their fills, `bead-3d-sprite.client.ts` paints them. Not imported
// by server code.
import type { Bead3dSpec, FinishMaterial } from "./bead-3d";
import { beadProfile } from "./bead-3d-render";

export type Point = { x: number; y: number };

export type SpriteFill =
  | { kind: "solid"; color: string }
  /** A gradient along `from` to `to` (px); each stop is `#rrggbb` at 0 to 1 along it. */
  | { kind: "linear"; from: Point; to: Point; stops: { at: number; color: string }[] };

export type SpritePolygon = { kind: "polygon"; role: "body" | "highlight"; points: Point[]; fill: SpriteFill; alpha: number };

/** `rx` is along `rotation` (radians, y down), `ry` across it. */
export type SpriteEllipse = {
  kind: "ellipse";
  role: "face" | "hole";
  center: Point;
  rx: number;
  ry: number;
  rotation: number;
  fill: SpriteFill;
  alpha: number;
};

export type SpriteShape = SpritePolygon | SpriteEllipse;

/** Shapes in the order they are painted, and the px per mm they were scaled by. */
export type BeadSprite = { pxPerMm: number; shapes: SpriteShape[] };

/** The fixed view: the bead's near end tilted toward the viewer by `TILT`, its axis running down to the right by `TURN`. */
const TILT = (40 * Math.PI) / 180;
const TURN = (18 * Math.PI) / 180;
/** The share of each side of the box left empty. */
const MARGIN = 0.1;
/** Steps along each rounded corner, and around each section of the wall. */
const ARC_STEPS = 8;
const AROUND = 32;

/** The convex hull of `points`, walked in one direction without repeats (Andrew's monotone chain). */
function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-9) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

const hex = (n: number) =>
  Math.round(Math.max(0, Math.min(255, n)))
    .toString(16)
    .padStart(2, "0");

type Rgb = [number, number, number];

/** `#rrggbb` as 0 to 255 channels; anything else is mid grey rather than NaN. */
function channels(color: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim());
  return m ? [Number.parseInt(m[1], 16), Number.parseInt(m[2], 16), Number.parseInt(m[3], 16)] : [128, 128, 128];
}

/** `from` to `to` by `t` (0 to 1). */
function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
}
const css = (c: Rgb) => `#${hex(c[0])}${hex(c[1])}${hex(c[2])}`;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Relative luminance of a colour, 0 to 1 (the WCAG formula). */
function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The grey of the same luminance as `c`. */
function luminanceGrey(c: Rgb): Rgb {
  const l = luminance(c);
  const v = 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
  return [v, v, v];
}

/** `c`, mixed toward white just far enough to reach `floor` luminance: a dark metal still shows its form, hue kept as far as it can be. */
function liftTo(c: Rgb, floor: number): Rgb {
  if (luminance(c) >= floor) return c;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (luminance(mix(c, WHITE, mid)) < floor) lo = mid;
    else hi = mid;
  }
  return mix(c, WHITE, hi);
}

/** The thin-film glints along the highlight of an AB or rainbow Finish, from one end of the bead to the other. */
const FILM: Rgb[] = [
  [255, 170, 220],
  [200, 255, 220],
  [255, 255, 255],
  [170, 210, 255],
  [230, 180, 255],
];

/** Where the stops of the body gradient sit, from the lit side (0) to the shadow side (1). */
const RAMP_AT = [0, 0.16, 0.38, 0.62, 0.84, 1];

/**
 * The colours of the body gradient, one per `RAMP_AT`. A plain Finish steps from a lit tone through the colour to a shadow
 * tone with a little bounce light at the edge. A metal reflects a fixed studio instead (a bright sky, a dark horizon, a
 * lighter ground) tinted by the colour, so it never turns to black; the two are mixed by the Finish's metalness. The
 * highlight stop takes white in proportion to how glossy the Finish is.
 */
function bodyRamp(base: Rgb, m: FinishMaterial): Rgb[] {
  const diffuse = [
    mix(base, WHITE, 0.18),
    mix(base, WHITE, 0.3),
    base,
    mix(base, BLACK, 0.25),
    mix(base, BLACK, 0.45),
    mix(base, BLACK, 0.3),
  ];
  // The studio as a brightness per stop, 1 being the colour itself: above 1 the colour runs toward white, below 1 toward black,
  // so the hue stays (a grey studio multiplied by the colour turned every dark metal grey, issue #182). An untinted metal
  // reflects the studio in grey.
  const studio = [1.2, 1.6, 1, 0.5, 0.7, 1];
  const grey = luminanceGrey(base);
  const metal = studio.map((g): Rgb => {
    const c = mix(grey, base, m.tint);
    return g >= 1 ? mix(c, WHITE, Math.min(1, (g - 1) * 0.95)) : mix(BLACK, c, g);
  });
  const sheen = Math.min(1, (0.25 + 0.65 * (1 - m.roughness)) * (0.5 + 0.5 * Math.max(m.metalness, m.clearcoat)));
  // Just enough to show the form of a black metal; higher, it greys every dark metal toward white.
  const floor = 0.03 + 0.035 * m.metalness;
  return diffuse.map((d, i) => {
    const c = mix(d, metal[i], m.metalness);
    return liftTo(i === 1 ? mix(c, WHITE, sheen) : c, floor);
  });
}

/** What a renderer draws, in px, when it cannot use WebGL2: the bead of `spec` in a fixed three-quarter view, filling `size`. */
export function beadSprite(spec: Bead3dSpec, size: { width: number; height: number }): BeadSprite {
  const R = spec.diameterMm / 2;
  const r = Math.min(spec.holeMm / 2, R);
  const hl = spec.lengthMm / 2;
  const sinT = Math.sin(TILT);
  const cosT = Math.cos(TILT);
  // On the picture: `u` runs along the axis toward the near end, `n` across it, pointing up.
  const u = { x: Math.cos(TURN), y: Math.sin(TURN) };
  const n = { x: Math.sin(TURN), y: -Math.cos(TURN) };
  // A point of the bead in mm on the picture: `x` along the axis, `across` it, and `depth` more along the axis (the near side
  // of a circle seen at a tilt lies nearer the viewer, so it sits further along `u`).
  const mm = (x: number, across: number, depth = 0): Point => ({
    x: u.x * (x * cosT + depth) + n.x * across,
    y: u.y * (x * cosT + depth) + n.y * across,
  });

  // The silhouette: every section of the outer wall is a circle seen as an ellipse, and the bead is convex, so its outline is
  // the hull of all of them (the belly of a barrel reaches past its end face, which a ring of the face alone would miss).
  const profile = beadProfile(spec.shape, spec.lengthMm, spec.diameterMm, spec.holeMm, ARC_STEPS).outer.slice(1, -1);
  const faceMm = profile[0][1];
  const outline = convexHull(
    profile.flatMap(([x, radius]) =>
      Array.from({ length: AROUND }, (_, i) => {
        const a = (i / AROUND) * Math.PI * 2;
        return mm(x, radius * Math.cos(a), radius * sinT * Math.sin(a));
      }),
    ),
  );

  // Fit the outline to the box, centred.
  const xs = outline.map((p) => p.x);
  const ys = outline.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pxPerMm = Math.min((size.width * (1 - 2 * MARGIN)) / (x1 - x0), (size.height * (1 - 2 * MARGIN)) / (y1 - y0));
  const px = (p: Point): Point => ({
    x: size.width / 2 + (p.x - (x0 + x1) / 2) * pxPerMm,
    y: size.height / 2 + (p.y - (y0 + y1) / 2) * pxPerMm,
  });

  const base = channels(spec.colorHex);
  const ring = (radiusMm: number) => ({
    center: px(mm(hl, 0)),
    rx: radiusMm * pxPerMm,
    ry: radiusMm * pxPerMm * sinT,
    rotation: Math.atan2(n.y, n.x),
  });

  const m = spec.material;
  const ramp = bodyRamp(base, m);
  const body: SpritePolygon = {
    kind: "polygon",
    role: "body",
    points: outline.map(px),
    alpha: m.opacity,
    fill: { kind: "linear", from: px(mm(0, R)), to: px(mm(0, -R)), stops: ramp.map((color, i) => ({ at: RAMP_AT[i], color: css(color) })) },
  };

  // A soft-box reflection along the lit side: narrow and strong on a glossy Finish, wide and faint on a rough one.
  const gloss = 1 - m.roughness;
  const half = 0.05 + 0.1 * m.roughness;
  const lit = profile.filter(([x]) => Math.abs(x) <= hl * 0.8);
  // A line along the wall at `share` of its radius up the picture, on the side facing the viewer (which sits toward the far end).
  const along = (share: number) => lit.map(([x, radius]) => mm(x, radius * share, -radius * sinT * Math.sqrt(1 - share * share)));
  const highlightPoints = [...along(0.5 + half), ...along(0.5 - half).reverse()];
  const highlight: SpritePolygon = {
    kind: "polygon",
    role: "highlight",
    points: highlightPoints.map(px),
    alpha: Math.min(0.9, 0.12 + 0.75 * gloss * (0.5 + 0.5 * Math.max(m.metalness, m.clearcoat))),
    // AB and rainbow: the thin-film glints run along the reflection, white at its middle; a plain Finish reflects white.
    fill:
      m.iridescence > 0
        ? {
            kind: "linear",
            from: px(mm(-hl, R * 0.5)),
            to: px(mm(hl, R * 0.5)),
            stops: FILM.map((c, i) => ({ at: i / (FILM.length - 1), color: css(mix(WHITE, c, m.iridescence)) })),
          }
        : { kind: "solid", color: "#ffffff" },
  };

  const face: SpriteEllipse = {
    kind: "ellipse",
    role: "face",
    ...ring(faceMm),
    alpha: m.opacity,
    fill: { kind: "solid", color: css(mix(ramp[2], WHITE, 0.08)) },
  };
  // The bore: dark where the near rim shades it, lighter where its far wall catches the light.
  const hole: SpriteEllipse = {
    kind: "ellipse",
    role: "hole",
    ...ring(r),
    alpha: 1,
    fill: {
      kind: "linear",
      from: px(mm(hl, r)),
      to: px(mm(hl, -r)),
      stops: [
        { at: 0, color: css(mix(base, BLACK, 0.88)) },
        { at: 1, color: css(mix(base, BLACK, 0.6)) },
      ],
    },
  };
  return { pxPerMm, shapes: [body, highlight, face, hole] };
}
