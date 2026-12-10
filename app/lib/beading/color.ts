// Colour maths for beads: sRGB <-> CIELAB (D65), CIEDE2000, nearest colour, and the photo
// sampling algorithm from research §6.1. Pure functions: the browser part (canvas) lives in
// sample-image.client.ts, and Phase 3 runs `nearestColor` per pixel.

export type Lab = { l: number; a: number; b: number };

/** Accepts #rgb and #rrggbb (any case). Null for anything else. */
export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** `hexToRgb`, or mid grey for a value that is not a colour: a drawing reads a bad colour as grey rather than as NaN. */
export function hexToRgbOrGrey(hex: string): [number, number, number] {
  return hexToRgb(hex) ?? [128, 128, 128];
}

/** Lowercase #rrggbb. Channels are rounded and clamped to 0–255. */
export function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb
    .map((c) =>
      Math.min(255, Math.max(0, Math.round(c)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// D65 reference white, matching the sRGB matrix below.
const XN = 0.95047;
const YN = 1.0;
const ZN = 1.08883;
const EPS = 216 / 24389;
const KAPPA = 24389 / 27;

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** sRGB (0–255) to CIELAB, D65. */
export function rgbToLab(rgb: [number, number, number]): Lab {
  const [r, g, b] = rgb.map(toLinear);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / XN;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / YN;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / ZN;
  const f = (t: number) => (t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** Black or white text, whichever reads better on this bead colour (CIELAB lightness). */
export function inkFor(hex: string) {
  const rgb = hexToRgb(hex);
  return rgb && rgbToLab(rgb).l > 62 ? "#111111" : "#ffffff";
}

/** CIELAB (D65) to sRGB, clamped to 0–255 and rounded. Used to turn a Lab median back into a colour. */
export function labToRgb(lab: Lab): [number, number, number] {
  const fy = (lab.l + 16) / 116;
  const fx = fy + lab.a / 500;
  const fz = fy - lab.b / 200;
  const inv = (t: number) => (t ** 3 > EPS ? t ** 3 : (116 * t - 16) / KAPPA);
  const x = inv(fx) * XN;
  const y = (lab.l > KAPPA * EPS ? fy ** 3 : lab.l / KAPPA) * YN;
  const z = inv(fz) * ZN;
  const r = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const g = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const b = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  const channel = (v: number) => Math.round(fromLinear(Math.min(1, Math.max(0, v))));
  return [channel(r), channel(g), channel(b)];
}

const DEG = Math.PI / 180;
// Photo to pattern's dithering calls deltaE2000 millions of times: Math.hypot and `** 7` are several times slower.
const chroma = (a: number, b: number) => Math.sqrt(a * a + b * b);
const pow7 = (v: number) => v * v * v * v * v * v * v;
const POW7_25 = pow7(25);

/** CIEDE2000 colour difference (kL = kC = kH = 1), after Sharma, Wu and Dalal (2005). */
export function deltaE2000(x: Lab, y: Lab): number {
  const c1 = chroma(x.a, x.b);
  const c2 = chroma(y.a, y.b);
  const cBar = (c1 + c2) / 2;
  const cBar7 = pow7(cBar);
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + POW7_25)));
  const a1 = (1 + g) * x.a;
  const a2 = (1 + g) * y.a;
  const c1p = chroma(a1, x.b);
  const c2p = chroma(a2, y.b);
  const hue = (b: number, a: number) => {
    if (a === 0 && b === 0) return 0;
    const h = Math.atan2(b, a) / DEG;
    return h < 0 ? h + 360 : h;
  };
  const h1p = hue(x.b, a1);
  const h2p = hue(y.b, a2);

  const dLp = y.l - x.l;
  const dCp = c2p - c1p;
  let dhp = 0;
  if (c1p * c2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((dhp / 2) * DEG);

  const lBarP = (x.l + y.l) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBarP = h1p + h2p;
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hBarP = (h1p + h2p) / 2;
    else hBarP = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const t =
    1 -
    0.17 * Math.cos((hBarP - 30) * DEG) +
    0.24 * Math.cos(2 * hBarP * DEG) +
    0.32 * Math.cos((3 * hBarP + 6) * DEG) -
    0.2 * Math.cos((4 * hBarP - 63) * DEG);
  const dTheta = 30 * Math.exp(-(((hBarP - 275) / 25) ** 2));
  const cBarP7 = pow7(cBarP);
  const rc = 2 * Math.sqrt(cBarP7 / (cBarP7 + POW7_25));
  const l50 = (lBarP - 50) ** 2;
  const sl = 1 + (0.015 * l50) / Math.sqrt(20 + l50);
  const sc = 1 + 0.045 * cBarP;
  const sh = 1 + 0.015 * cBarP * t;
  const rt = -Math.sin(2 * dTheta * DEG) * rc;
  const dl = dLp / sl;
  const dc = dCp / sc;
  const dh = dHp / sh;
  return Math.sqrt(dl * dl + dc * dc + dh * dh + rt * dc * dh);
}

/** Index of the closest candidate by ΔE00, or -1 for an empty list. Ties go to the first. */
export function nearestColor(target: Lab, candidates: readonly Lab[]): number {
  let best = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const d = deltaE2000(target, candidates[i]);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  return best;
}

export type Pixels = { data: Uint8ClampedArray; width: number; height: number }; // RGBA, like ImageData
export type ColorSample = {
  hex: string; // median colour, research §6.1 steps 2–5
  alternatives: string[]; // up to 3 k-means colours, largest cluster first (step 6)
  usedPixels: number; // pixels left after filtering; 0 means "could not sample"
};

const BACKGROUND_DELTA = 10;
const MAX_L = 92;
const MIN_L = 8;
const K = 3;
const KMEANS_ROUNDS = 20;

function median(values: Float64Array) {
  const sorted = values.slice().sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function medianLab(labs: Lab[]): Lab {
  const pick = (k: keyof Lab) => median(Float64Array.from(labs, (p) => p[k]));
  return { l: pick("l"), a: pick("a"), b: pick("b") };
}

const dist2 = (p: Lab, q: Lab) => (p.l - q.l) ** 2 + (p.a - q.a) ** 2 + (p.b - q.b) ** 2;

/**
 * k-means in Lab with deterministic seeds: the median, then repeatedly the pixel farthest from
 * every seed so far. Returns cluster centres, largest cluster first; empty clusters are dropped.
 */
function kMeans(points: Lab[], start: Lab): Lab[] {
  const seeds: Lab[] = [start];
  while (seeds.length < K) {
    let far = -1;
    let farDistance = 0;
    for (let i = 0; i < points.length; i++) {
      const d = Math.min(...seeds.map((s) => dist2(points[i], s)));
      if (d > farDistance) {
        farDistance = d;
        far = i;
      }
    }
    if (far < 0) break;
    seeds.push(points[far]);
  }
  let centres = seeds;
  const assign = new Int32Array(points.length);
  let counts: number[] = [];
  for (let round = 0; round < KMEANS_ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < points.length; i++) {
      let best = 0;
      let bestDistance = Infinity;
      for (let c = 0; c < centres.length; c++) {
        const d = dist2(points[i], centres[c]);
        if (d < bestDistance) {
          bestDistance = d;
          best = c;
        }
      }
      if (assign[i] !== best || round === 0) moved = true;
      assign[i] = best;
    }
    const sums = centres.map(() => ({ l: 0, a: 0, b: 0 }));
    counts = centres.map(() => 0);
    for (let i = 0; i < points.length; i++) {
      const s = sums[assign[i]];
      s.l += points[i].l;
      s.a += points[i].a;
      s.b += points[i].b;
      counts[assign[i]]++;
    }
    centres = centres.map((c, i) => (counts[i] ? { l: sums[i].l / counts[i], a: sums[i].a / counts[i], b: sums[i].b / counts[i] } : c));
    if (!moved) break;
  }
  return centres
    .map((c, i) => ({ c, n: counts[i] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n - x.n)
    .map((x) => x.c);
}

/**
 * Pure version of research §6.1 on an already downsampled image (about 200 px on the long side):
 * centre box (40% of width and height), drop pixels close to the border's median colour (background),
 * drop highlights and deep shadows, median in Lab, plus up to 3 k-means colours. Deterministic.
 * Null when no pixel is left to sample.
 */
export function sampleBeadColor(pixels: Pixels): ColorSample | null {
  const { data, width, height } = pixels;
  if (!width || !height || data.length < width * height * 4) return null;
  const labAt = (x: number, y: number): Lab | null => {
    const i = (y * width + x) * 4;
    if (data[i + 3] < 128) return null; // transparent counts as background
    return rgbToLab([data[i], data[i + 1], data[i + 2]]);
  };

  // Background: median colour of a thin border ring.
  const ring = Math.max(1, Math.round(Math.min(width, height) * 0.02));
  const border: Lab[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= ring && x < width - ring && y >= ring && y < height - ring) continue;
      const p = labAt(x, y);
      if (p) border.push(p);
    }
  }
  const background = border.length ? medianLab(border) : null;

  // Centre box covering 40% of the width and height.
  const x0 = Math.floor(width * 0.3);
  const x1 = Math.max(x0 + 1, Math.ceil(width * 0.7));
  const y0 = Math.floor(height * 0.3);
  const y1 = Math.max(y0 + 1, Math.ceil(height * 0.7));
  const kept: Lab[] = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = labAt(x, y);
      if (!p) continue;
      if (p.l > MAX_L || p.l < MIN_L) continue;
      if (background && deltaE2000(p, background) < BACKGROUND_DELTA) continue;
      kept.push(p);
    }
  }
  if (kept.length === 0) return null;

  const centre = medianLab(kept);
  const hex = rgbToHex(labToRgb(centre));
  const alternatives = [...new Set(kMeans(kept, centre).map((c) => rgbToHex(labToRgb(c))))];
  return { hex, alternatives, usedPixels: kept.length };
}
