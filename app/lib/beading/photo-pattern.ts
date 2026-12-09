// Photo to pattern (spec #60, ADR 0006): a framed photo and settings in, a grid and a palette of Beads out. Pure and
// deterministic. The browser part (decoding, the Web Worker) is photo-pattern.client.ts.
import type { DesignStitch } from "~/lib/domain";
import { hexToRgb, nearestColor, rgbToLab, type Lab, type Pixels } from "./color";
import { createGrid, MAX_COLORS, type Grid } from "./grid";
import { designBeadGeometry } from "./sizing";
import { stitchLayout } from "./stitches";

/** A one-column stringing strand shows no photo. */
export type PhotoStitch = Exclude<DesignStitch, "stringing">;

/** The Design's bead: a key of DESIGN_BEADS, or the size and shape a Design stores. */
export type DesignBead = Parameters<typeof designBeadGeometry>[0];

/** A Bead the pattern may use. */
export type CandidateBead = { id: string; hex: string };

export type PatternInput<B extends CandidateBead = CandidateBead> = {
  /** Already cropped, rotated and flipped. It is stretched over the whole drawing of the grid. */
  image: Pixels;
  cols: number;
  rows: number;
  stitch: PhotoStitch;
  /** The Design's Drop count (peyote and brick; default 1): the stagger the cells are sampled at. */
  drop?: number;
  /** A brick Design's Fringe length (default 0): its Fringe rows are drawn straight under the body, and sampled there. */
  fringeRows?: number;
  bead: DesignBead;
  candidates: readonly B[];
  paletteLimit: number;
  dithering: boolean;
  seed: number;
};

export type PhotoPattern<B extends CandidateBead = CandidateBead> = {
  grid: Grid;
  /** A cell holding v is palette[v]. Only Beads some cell uses, each once: the candidate objects as given. */
  palette: B[];
};

/**
 * The pixels a box covers on one axis, as [first, end). A pixel belongs to the box its centre is in; a box too
 * small to hold a centre reads the pixel it lies in.
 */
function pixelSpan(from: number, to: number, size: number): [number, number] {
  const first = Math.max(0, Math.ceil(from - 0.5));
  const end = Math.min(size, Math.ceil(to - 0.5));
  if (end > first) return [first, end];
  const only = Math.min(size - 1, Math.floor((from + to) / 2));
  return [only, only + 1];
}

/** A pixel below this alpha is transparent, as in the colour sampler. */
const OPAQUE_ALPHA = 128;

/**
 * The average Lab colour of the opaque pixels under each cell's box; null for a cell that is mostly transparent
 * (more than half of its pixels), which stays empty.
 */
function cellColors({ image, cols, rows, stitch, drop, fringeRows, bead }: PatternInput): (Lab | null)[] {
  const { beadW, beadH } = designBeadGeometry(bead);
  const layout = stitchLayout({ stitch, cols, rows, drop, fringeRows, beadW, beadH });
  const scaleX = image.width / layout.width;
  const scaleY = image.height / layout.height;
  const { data, width } = image;
  const out: (Lab | null)[] = [];
  for (let i = 0; i < cols * rows; i++) {
    const box = layout.box(i);
    const [x0, x1] = pixelSpan(box.x * scaleX, (box.x + box.w) * scaleX, width);
    const [y0, y1] = pixelSpan(box.y * scaleY, (box.y + box.h) * scaleY, image.height);
    let l = 0;
    let a = 0;
    let b = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const p = (y * width + x) * 4;
        if (data[p + 3] < OPAQUE_ALPHA) continue;
        const lab = rgbToLab([data[p], data[p + 1], data[p + 2]]);
        l += lab.l;
        a += lab.a;
        b += lab.b;
        count++;
      }
    }
    const area = (x1 - x0) * (y1 - y0);
    out.push(count * 2 >= area ? { l: l / count, a: a / count, b: b / count } : null);
  }
  return out;
}

/** mulberry32: a small seeded generator in [0, 1), so the same seed gives the same pattern. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KMEANS_ROUNDS = 20;

/**
 * At most `k` centres for the points, by k-means in Lab, and each point's centre. The seed picks the first
 * centre; each further one is the point farthest from those picked, so a small patch of a distinct colour still
 * gets its own. The coordinates are kept in flat arrays: this is up to 37 million distances.
 */
function kMeans(points: readonly Lab[], k: number, seed: number): { centres: Lab[]; assignment: Int32Array } {
  const n = points.length;
  const assignment = new Int32Array(n);
  if (n === 0) return { centres: [], assignment };
  const ls = Float64Array.from(points, (p) => p.l);
  const as = Float64Array.from(points, (p) => p.a);
  const bs = Float64Array.from(points, (p) => p.b);
  const cl = new Float64Array(k);
  const ca = new Float64Array(k);
  const cb = new Float64Array(k);
  const distance2 = (i: number, c: number) => {
    const dl = ls[i] - cl[c];
    const da = as[i] - ca[c];
    const db = bs[i] - cb[c];
    return dl * dl + da * da + db * db;
  };

  const nearest = new Float64Array(n).fill(Infinity);
  let count = 0;
  let next = Math.floor(seededRandom(seed)() * n);
  while (count < k) {
    cl[count] = ls[next];
    ca[count] = as[next];
    cb[count] = bs[next];
    for (let i = 0; i < n; i++) nearest[i] = Math.min(nearest[i], distance2(i, count));
    count++;
    next = 0;
    for (let i = 1; i < n; i++) if (nearest[i] > nearest[next]) next = i;
    if (nearest[next] === 0) break; // every colour has a centre already
  }

  for (let round = 0; round < KMEANS_ROUNDS; round++) {
    let moved = round === 0;
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestDistance = Infinity;
      for (let c = 0; c < count; c++) {
        const d = distance2(i, c);
        if (d < bestDistance) {
          bestDistance = d;
          best = c;
        }
      }
      if (assignment[i] !== best) moved = true;
      assignment[i] = best;
    }
    if (!moved) break;
    const sumL = new Float64Array(count);
    const sumA = new Float64Array(count);
    const sumB = new Float64Array(count);
    const sizes = new Int32Array(count);
    for (let i = 0; i < n; i++) {
      const c = assignment[i];
      sumL[c] += ls[i];
      sumA[c] += as[i];
      sumB[c] += bs[i];
      sizes[c]++;
    }
    // A centre left with no points stays where it was.
    for (let c = 0; c < count; c++) {
      if (!sizes[c]) continue;
      cl[c] = sumL[c] / sizes[c];
      ca[c] = sumA[c] / sizes[c];
      cb[c] = sumB[c] / sizes[c];
    }
  }
  return { centres: Array.from({ length: count }, (_, c) => ({ l: cl[c], a: ca[c], b: cb[c] })), assignment };
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Floyd-Steinberg over the grid, row by row: each filled cell takes whichever of `beads` (candidate indices) is
 * nearest to its colour plus the error carried to it, and passes its own error to the cells not read yet. Error
 * into an empty cell or past an edge is dropped. Returns a candidate index per cell, -1 for empty.
 */
function dither(colors: readonly (Lab | null)[], cols: number, beads: readonly number[], candidateLabs: readonly Lab[]): Int32Array {
  const labs = beads.map((candidate) => candidateLabs[candidate]);
  const carried: Lab[] = colors.map(() => ({ l: 0, a: 0, b: 0 }));
  const out = new Int32Array(colors.length).fill(-1);
  for (let i = 0; i < colors.length; i++) {
    const color = colors[i];
    if (!color) continue;
    // Held inside Lab's range, so error from a colour the Beads cannot reach does not pile up and smear downwards.
    const target = {
      l: clamp(color.l + carried[i].l, 0, 100),
      a: clamp(color.a + carried[i].a, -128, 127),
      b: clamp(color.b + carried[i].b, -128, 127),
    };
    const nearest = nearestColor(target, labs);
    out[i] = beads[nearest];
    const error = { l: target.l - labs[nearest].l, a: target.a - labs[nearest].a, b: target.b - labs[nearest].b };
    const column = i % cols;
    const pass = (j: number, share: number) => {
      if (j >= colors.length) return;
      carried[j].l += error.l * share;
      carried[j].a += error.a * share;
      carried[j].b += error.b * share;
    };
    if (column < cols - 1) pass(i + 1, 7 / 16);
    if (column > 0) pass(i + cols - 1, 3 / 16);
    pass(i + cols, 5 / 16);
    if (column < cols - 1) pass(i + cols + 1, 1 / 16);
  }
  return out;
}

/**
 * Cell box average in Lab, seeded k-means to the Palette limit (at most 62), the nearest Bead by CIEDE2000 for
 * each colour, and optional Floyd-Steinberg among those Beads. Same input, same output.
 * RangeError for a grid size outside the limits, or when no candidate has a colour.
 */
export function photoToPattern<B extends CandidateBead>(input: PatternInput<B>): PhotoPattern<B> {
  const grid = createGrid(input.cols, input.rows);
  const candidates: B[] = [];
  const candidateLabs: Lab[] = [];
  for (const candidate of input.candidates) {
    const rgb = hexToRgb(candidate.hex);
    if (!rgb) continue;
    candidates.push(candidate);
    candidateLabs.push(rgbToLab(rgb));
  }
  if (candidates.length === 0) throw new RangeError("No candidate Bead has a colour");
  const colors = cellColors(input);
  const filled: number[] = [];
  const points: Lab[] = [];
  colors.forEach((color, i) => {
    if (!color) return;
    filled.push(i);
    points.push(color);
  });
  const limit = clamp(Math.floor(input.paletteLimit), 1, MAX_COLORS);
  const { centres, assignment } = kMeans(points, limit, input.seed);
  const beadOfCentre = centres.map((centre) => nearestColor(centre, candidateLabs));

  // The candidate index of each cell, -1 for empty.
  let chosen: Int32Array;
  if (input.dithering) {
    const beads = [...new Set(Array.from(assignment, (centre) => beadOfCentre[centre]))];
    chosen = dither(colors, input.cols, beads, candidateLabs);
  } else {
    chosen = new Int32Array(colors.length).fill(-1);
    filled.forEach((cell, p) => {
      chosen[cell] = beadOfCentre[assignment[p]];
    });
  }

  // Centres that landed on one Bead share its palette entry, and a Bead no cell took gets none.
  const palette: B[] = [];
  const indexOf = new Map<number, number>();
  for (let i = 0; i < chosen.length; i++) {
    const candidate = chosen[i];
    if (candidate < 0) continue;
    let index = indexOf.get(candidate);
    if (index === undefined) {
      index = palette.push(candidates[candidate]) - 1;
      indexOf.set(candidate, index);
    }
    grid.cells[i] = index;
  }
  return { grid, palette };
}
