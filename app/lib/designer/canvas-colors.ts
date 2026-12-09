// Theme colours for the editor canvas (plan bead-designer-phase-2 §3.13). The tokens in app/app.css are
// `oklch(...)`; converting them here means the canvas does not depend on whether a browser's 2D context
// accepts oklch strings. Pure.

export type CanvasTokens = { beadEmpty: string; guide: string; edge: string; centre: string };

/** Used when a token is missing or unreadable (the light-theme values). */
export const CANVAS_TOKEN_FALLBACKS: CanvasTokens = {
  beadEmpty: "rgb(223, 223, 223)",
  guide: "rgba(0, 0, 0, 0.28)",
  edge: "rgba(0, 0, 0, 0.14)",
  centre: "rgb(214, 28, 142)",
};

const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_RE = new RegExp(
  String.raw`^rgba?\(\s*${NUM}%?(?:\s*,\s*|\s+)${NUM}%?(?:\s*,\s*|\s+)${NUM}%?(?:\s*(?:,|\/)\s*${NUM}%?)?\s*\)$`,
  "i",
);
const OKLCH_RE = new RegExp(
  String.raw`^oklch\(\s*(${NUM}%?|none)\s+(${NUM}%?|none)\s+(${NUM}(?:deg)?|none)\s*(?:\/\s*(${NUM}%?|none)\s*)?\)$`,
  "i",
);

/** A number from a CSS component; `percentOf` scales a percentage (100% → percentOf). `none` → 0. */
function component(raw: string, percentOf: number): number {
  const s = raw.toLowerCase();
  if (s === "none") return 0;
  if (s.endsWith("%")) return (Number(s.slice(0, -1)) / 100) * percentOf;
  if (s.endsWith("deg")) return Number(s.slice(0, -3));
  return Number(s);
}

const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const channel = (v: number) => Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255);

/** OKLCH → sRGB 0–255 (clamped), after Björn Ottosson's OKLab matrices. */
export function oklchToRgb(l: number, c: number, hDeg: number): [number, number, number] {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3;
  const M = m_ ** 3;
  const S = s_ ** 3;
  return [
    channel(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S),
    channel(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S),
    channel(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S),
  ];
}

const formatAlpha = (a: number) => String(Math.round(a * 1000) / 1000);

/**
 * Any colour the tokens use (oklch with or without alpha, hex, rgb) as a string a canvas accepts.
 * oklch becomes "rgb(r, g, b)", or "rgba(r, g, b, a)" when alpha is below 1. Hex and rgb()/rgba()
 * pass through unchanged (trimmed). Unknown input gives `fallback`; never throws.
 */
export function toCanvasColor(css: string, fallback: string): string {
  if (typeof css !== "string") return fallback;
  const s = css.trim();
  if (!s) return fallback;
  if (HEX_RE.test(s) || RGB_RE.test(s)) return s;
  const m = OKLCH_RE.exec(s);
  if (!m) return fallback;
  const l = component(m[1], 1);
  const c = component(m[2], 0.4); // CSS: 100% chroma = 0.4
  const h = component(m[3], 0);
  const alpha = m[4] == null ? 1 : Math.min(1, Math.max(0, component(m[4], 1)));
  if (![l, c, h, alpha].every(Number.isFinite)) return fallback;
  const [r, g, b] = oklchToRgb(Math.min(1, Math.max(0, l)), Math.max(0, c), h);
  return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${formatAlpha(alpha)})` : `rgb(${r}, ${g}, ${b})`;
}

/** Reads --bead-empty, --canvas-guide, --swatch-edge and --canvas-centre from a computed style and converts them. */
export function readCanvasTokens(style: Pick<CSSStyleDeclaration, "getPropertyValue">): CanvasTokens {
  const read = (name: string, fallback: string) => {
    try {
      return toCanvasColor(style.getPropertyValue(name), fallback);
    } catch {
      return fallback;
    }
  };
  return {
    beadEmpty: read("--bead-empty", CANVAS_TOKEN_FALLBACKS.beadEmpty),
    guide: read("--canvas-guide", CANVAS_TOKEN_FALLBACKS.guide),
    edge: read("--swatch-edge", CANVAS_TOKEN_FALLBACKS.edge),
    centre: read("--canvas-centre", CANVAS_TOKEN_FALLBACKS.centre),
  };
}
