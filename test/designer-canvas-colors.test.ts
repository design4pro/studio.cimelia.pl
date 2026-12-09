/**
 * Theme tokens to canvas colours (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.13;
 * §6 "test/designer-canvas-colors.test.ts"; acceptance A32). Pure module.
 *
 * Reference sRGB values were computed once (2026-12-03) with Björn Ottosson's published OKLab -> linear sRGB
 * matrices and the sRGB transfer function, outside this repo:
 *   oklch(0.905 0 0) -> 223.44 per channel     oklch(0.285 0 0) -> 42.00 per channel
 *   oklch(1 0 0)     -> 255                    oklch(0 0 0)     -> 0
 *   oklch(0.7 0.15 30) -> (236.79, 118.11, 100.53)
 * Token values are the ones in app/app.css (light: --bead-empty, --canvas-guide, --swatch-edge; dark the same).
 */
import { describe, expect, it } from "vitest";
import { readCanvasTokens, toCanvasColor } from "~/lib/designer/canvas-colors";

const FALLBACK = "#123456";

/** Parses "rgb(r, g, b)", "rgb(r g b)", "rgba(r, g, b, a)", "rgb(r g b / a)" or "#rrggbb" into numbers. */
function parse(color: string): { r: number; g: number; b: number; a: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const m = /^rgba?\(\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)(?:\s*[,/]\s*([-\d.]+%?))?\s*\)$/i.exec(color.trim());
  if (!m) throw new Error(`not an rgb()/rgba()/hex colour: ${color}`);
  const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: +m[1], g: +m[2], b: +m[3], a };
}
function expectColor(got: string, want: { r: number; g: number; b: number; a?: number }) {
  expect(got).toMatch(/^(rgba?\(|#)/);
  const c = parse(got);
  expect(Math.abs(c.r - want.r), `r of ${got}`).toBeLessThanOrEqual(1);
  expect(Math.abs(c.g - want.g), `g of ${got}`).toBeLessThanOrEqual(1);
  expect(Math.abs(c.b - want.b), `b of ${got}`).toBeLessThanOrEqual(1);
  expect(Math.abs(c.a - (want.a ?? 1)), `alpha of ${got}`).toBeLessThanOrEqual(0.005);
}

describe("toCanvasColor", () => {
  it("oklch(0.905 0 0) and oklch(0.285 0 0) match the reference sRGB within 1 per channel", () => {
    expectColor(toCanvasColor("oklch(0.905 0 0)", FALLBACK), { r: 223, g: 223, b: 223 });
    expectColor(toCanvasColor("oklch(0.285 0 0)", FALLBACK), { r: 42, g: 42, b: 42 });
  });

  it("the ends: oklch(1 0 0) is white and oklch(0 0 0) is black", () => {
    expectColor(toCanvasColor("oklch(1 0 0)", FALLBACK), { r: 255, g: 255, b: 255 });
    expectColor(toCanvasColor("oklch(0 0 0)", FALLBACK), { r: 0, g: 0, b: 0 });
  });

  it("alpha: oklch(0 0 0 / 14%) is black at 0.14; oklch(1 0 0 / 22%) is white at 0.22", () => {
    const black = toCanvasColor("oklch(0 0 0 / 14%)", FALLBACK);
    expect(black.replace(/\s/g, "")).toBe("rgba(0,0,0,0.14)");
    expectColor(toCanvasColor("oklch(1 0 0 / 22%)", FALLBACK), { r: 255, g: 255, b: 255, a: 0.22 });
  });

  it("alpha as a decimal (oklch(0 0 0 / 0.3)) equals the percent form", () => {
    expectColor(toCanvasColor("oklch(0 0 0 / 0.3)", FALLBACK), { r: 0, g: 0, b: 0, a: 0.3 });
  });

  it("percent lightness oklch(90.5% 0 0) equals the decimal form", () => {
    expect(parse(toCanvasColor("oklch(90.5% 0 0)", FALLBACK))).toEqual(parse(toCanvasColor("oklch(0.905 0 0)", FALLBACK)));
  });

  it("chroma and hue are used (beyond the achromatic tokens): oklch(0.7 0.15 30)", () => {
    expectColor(toCanvasColor("oklch(0.7 0.15 30)", FALLBACK), { r: 237, g: 118, b: 101 });
  });

  it("surrounding whitespace is ignored (getPropertyValue often returns a leading space)", () => {
    expectColor(toCanvasColor("  oklch(0.905 0 0) ", FALLBACK), { r: 223, g: 223, b: 223 });
  });

  it("hex and rgb() pass through", () => {
    expectColor(toCanvasColor("#ff8800", FALLBACK), { r: 255, g: 136, b: 0 });
    expectColor(toCanvasColor("rgb(1, 2, 3)", FALLBACK), { r: 1, g: 2, b: 3 });
    expectColor(toCanvasColor("rgba(1, 2, 3, 0.5)", FALLBACK), { r: 1, g: 2, b: 3, a: 0.5 });
  });

  it("empty or broken input gives the fallback and does not throw", () => {
    for (const bad of ["", "   ", "oklch(", "oklch()", "oklch(abc 0 0)", "oklab(0.5 0 0", "not a colour", "var(--x)"]) {
      expect(() => toCanvasColor(bad, FALLBACK), JSON.stringify(bad)).not.toThrow();
      expect(toCanvasColor(bad, FALLBACK), JSON.stringify(bad)).toBe(FALLBACK);
    }
  });

  it("near miss: 'oklchx(0.5 0 0)' is not oklch and gives the fallback", () => {
    expect(toCanvasColor("oklchx(0.5 0 0)", FALLBACK)).toBe(FALLBACK);
  });
});

describe("readCanvasTokens", () => {
  const style = (vars: Record<string, string>) => ({ getPropertyValue: (name: string) => vars[name] ?? "" });

  it("reads --bead-empty, --canvas-guide and --swatch-edge (light values of app/app.css)", () => {
    const t = readCanvasTokens(
      style({ "--bead-empty": " oklch(0.905 0 0)", "--canvas-guide": " oklch(0 0 0 / 28%)", "--swatch-edge": " oklch(0 0 0 / 14%)" }),
    );
    expectColor(t.beadEmpty, { r: 223, g: 223, b: 223 });
    expectColor(t.guide, { r: 0, g: 0, b: 0, a: 0.28 });
    expectColor(t.edge, { r: 0, g: 0, b: 0, a: 0.14 });
  });

  it("reads the dark values", () => {
    const t = readCanvasTokens(
      style({ "--bead-empty": "oklch(0.285 0 0)", "--canvas-guide": "oklch(1 0 0 / 30%)", "--swatch-edge": "oklch(1 0 0 / 22%)" }),
    );
    expectColor(t.beadEmpty, { r: 42, g: 42, b: 42 });
    expectColor(t.guide, { r: 255, g: 255, b: 255, a: 0.3 });
    expectColor(t.edge, { r: 255, g: 255, b: 255, a: 0.22 });
  });

  it("missing tokens do not throw and still give canvas colours", () => {
    const t = readCanvasTokens(style({}));
    for (const v of [t.beadEmpty, t.guide, t.edge]) expect(typeof v).toBe("string");
    for (const v of [t.beadEmpty, t.guide, t.edge]) expect(v.length).toBeGreaterThan(0);
  });

  it("reads --canvas-centre, the Centre guides' colour (issue #151), and falls back when it is missing", () => {
    const t = readCanvasTokens(style({ "--canvas-centre": "oklch(0.55 0.24 350)" }));
    expect(parse(t.centre).a).toBe(1);
    expect(t.centre).not.toBe(readCanvasTokens(style({})).centre);
    expect(readCanvasTokens(style({})).centre.length).toBeGreaterThan(0);
  });
});
