/**
 * Colour module (plan docs/plans/bead-designer-phase-1-catalog.md §3.3, §3.4, §6).
 * CIEDE2000 reference data: Sharma, Wu, Dalal (2005), "The CIEDE2000 colour-difference formula:
 * implementation notes, supplementary test data, and mathematical observations", Table 1.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deltaE2000,
  hexToRgb,
  hexToRgbOrGrey,
  type Lab,
  labToRgb,
  nearestColor,
  type Pixels,
  rgbToHex,
  rgbToLab,
  sampleBeadColor,
} from "~/lib/beading/color";

// L1, a1, b1, L2, a2, b2, ΔE00
const SHARMA_2005: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
  [50.0, 2.6772, -79.7751, 50.0, 0.0, -82.7485, 2.0425],
  [50.0, 3.1571, -77.2803, 50.0, 0.0, -82.7485, 2.8615],
  [50.0, 2.8361, -74.02, 50.0, 0.0, -82.7485, 3.4412],
  [50.0, -1.3802, -84.2814, 50.0, 0.0, -82.7485, 1.0],
  [50.0, -1.1848, -84.8006, 50.0, 0.0, -82.7485, 1.0],
  [50.0, -0.9009, -85.5211, 50.0, 0.0, -82.7485, 1.0],
  [50.0, 0.0, 0.0, 50.0, -1.0, 2.0, 2.3669],
  [50.0, -1.0, 2.0, 50.0, 0.0, 0.0, 2.3669],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.0009, 7.1792],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.001, 7.1792],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.0011, 7.2195],
  [50.0, 2.49, -0.001, 50.0, -2.49, 0.0012, 7.2195],
  [50.0, -0.001, 2.49, 50.0, 0.0009, -2.49, 4.8045],
  [50.0, -0.001, 2.49, 50.0, 0.001, -2.49, 4.8045],
  [50.0, -0.001, 2.49, 50.0, 0.0011, -2.49, 4.7461],
  [50.0, 2.5, 0.0, 50.0, 0.0, -2.5, 4.3065],
  [50.0, 2.5, 0.0, 73.0, 25.0, -18.0, 27.1492],
  [50.0, 2.5, 0.0, 61.0, -5.0, 29.0, 22.8977],
  [50.0, 2.5, 0.0, 56.0, -27.0, -3.0, 31.903],
  [50.0, 2.5, 0.0, 58.0, 24.0, 15.0, 19.4535],
  [50.0, 2.5, 0.0, 50.0, 3.1736, 0.5854, 1.0],
  [50.0, 2.5, 0.0, 50.0, 3.2972, 0.0, 1.0],
  [50.0, 2.5, 0.0, 50.0, 1.8634, 0.5757, 1.0],
  [50.0, 2.5, 0.0, 50.0, 3.2592, 0.335, 1.0],
  [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644],
  [63.0109, -31.0961, -5.8663, 62.8187, -29.7946, -4.0864, 1.263],
  [61.2901, 3.7196, -5.3901, 61.4292, 2.248, -4.962, 1.8731],
  [35.0831, -44.1164, 3.7933, 35.0232, -40.0716, 1.5901, 1.8645],
  [22.7233, 20.0904, -46.694, 23.0331, 14.973, -42.5619, 2.0373],
  [36.4612, 47.858, 18.3852, 36.2715, 50.5065, 21.2231, 1.4146],
  [90.8027, -2.0831, 1.441, 91.1528, -1.6435, 0.0447, 1.4441],
  [90.9257, -0.5406, -0.9208, 88.6381, -0.8985, -0.7239, 1.5381],
  [6.7747, -0.2908, -2.4247, 5.8714, -0.0985, -2.2286, 0.6377],
  [2.0776, 0.0795, -1.135, 0.9033, -0.0636, -0.5514, 0.9082],
];

describe("hexToRgb / rgbToHex", () => {
  it.each([
    ["#fff", [255, 255, 255]],
    ["#FFFFFF", [255, 255, 255]],
    ["#1a2b3c", [26, 43, 60]],
    ["#000", [0, 0, 0]],
  ] as const)("%s -> %j", (hex, rgb) => {
    expect(hexToRgb(hex)).toEqual(rgb);
  });

  it.each(["", "fff", "#ff", "#ffff", "#12345", "#1234567", "#gggggg", "red", "#ff00zz"])("%j is invalid -> null", (hex) => {
    expect(hexToRgb(hex)).toBeNull();
  });

  it("rgbToHex writes lowercase #rrggbb with zero padding", () => {
    expect(rgbToHex([26, 43, 60])).toBe("#1a2b3c");
    expect(rgbToHex([255, 0, 10])).toBe("#ff000a");
    expect(rgbToHex([0, 0, 0])).toBe("#000000");
  });

  it("round trip hex -> rgb -> hex is lowercase", () => {
    expect(rgbToHex(hexToRgb("#ABCDEF")!)).toBe("#abcdef");
    expect(rgbToHex(hexToRgb("#0047ab")!)).toBe("#0047ab");
  });
});

describe("hexToRgbOrGrey: what the Bead 3D renderer and its sprite both read a colour with", () => {
  it("reads a colour as hexToRgb does, in either case", () => {
    expect(hexToRgbOrGrey("#2980B9")).toEqual([41, 128, 185]);
    expect(hexToRgbOrGrey("#2980b9")).toEqual([41, 128, 185]);
  });

  it.each(["", "red", "#12", "#12345", "#gggggg", "2980b9", "#2980b9ff"])(
    "near miss: %j is not a colour, so mid grey rather than NaN",
    (hex) => {
      expect(hexToRgbOrGrey(hex)).toEqual([128, 128, 128]);
    },
  );
});

describe("rgbToLab (sRGB, D65)", () => {
  function close(lab: Lab, want: [number, number, number], tol: number) {
    expect(Math.abs(lab.l - want[0]), `L* ${lab.l}`).toBeLessThanOrEqual(tol);
    expect(Math.abs(lab.a - want[1]), `a* ${lab.a}`).toBeLessThanOrEqual(tol);
    expect(Math.abs(lab.b - want[2]), `b* ${lab.b}`).toBeLessThanOrEqual(tol);
  }

  it("white -> (100, 0, 0) ± 0.01", () => close(rgbToLab([255, 255, 255]), [100, 0, 0], 0.01));
  it("black -> (0, 0, 0)", () => close(rgbToLab([0, 0, 0]), [0, 0, 0], 0.01));
  it("#ff0000 -> (53.24, 80.09, 67.20) ± 0.05", () => close(rgbToLab([255, 0, 0]), [53.24, 80.09, 67.2], 0.05));

  it("labToRgb inverts rgbToLab and clamps out-of-gamut values", () => {
    for (const rgb of [
      [0, 71, 171],
      [212, 160, 23],
      [30, 58, 30],
    ] as const) {
      const back = labToRgb(rgbToLab([...rgb]));
      back.forEach((c, i) => expect(Math.abs(c - rgb[i])).toBeLessThanOrEqual(1));
    }
    const clamped = labToRgb({ l: 100, a: 127, b: -127 });
    for (const c of clamped) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(255);
    }
  });
});

describe("deltaE2000", () => {
  it.each(SHARMA_2005.map((row, i) => [i + 1, row] as const))("Sharma 2005 pair %i matches to 4 decimals", (_n, row) => {
    const [L1, a1, b1, L2, a2, b2, want] = row;
    const d = deltaE2000({ l: L1, a: a1, b: b1 }, { l: L2, a: a2, b: b2 });
    expect(Math.round(d * 1e4) / 1e4).toBe(want);
  });

  it("is symmetric for every Sharma pair", () => {
    for (const [L1, a1, b1, L2, a2, b2] of SHARMA_2005) {
      const x = { l: L1, a: a1, b: b1 };
      const y = { l: L2, a: a2, b: b2 };
      expect(deltaE2000(x, y)).toBeCloseTo(deltaE2000(y, x), 10);
    }
  });

  it("is 0 for identical colours", () => {
    for (const [L1, a1, b1] of SHARMA_2005) expect(deltaE2000({ l: L1, a: a1, b: b1 }, { l: L1, a: a1, b: b1 })).toBe(0);
  });
});

describe("nearestColor", () => {
  const red = rgbToLab([255, 0, 0]);
  const green = rgbToLab([0, 255, 0]);
  const blue = rgbToLab([0, 0, 255]);

  it("picks the index of the closest candidate", () => {
    expect(nearestColor(rgbToLab([10, 20, 240]), [red, green, blue])).toBe(2);
    expect(nearestColor(rgbToLab([240, 10, 10]), [red, green, blue])).toBe(0);
  });

  it("empty list -> -1", () => {
    expect(nearestColor(red, [])).toBe(-1);
  });

  it("ties -> first index", () => {
    expect(nearestColor(blue, [red, blue, blue])).toBe(1);
  });
});

// --- sampleBeadColor on synthetic images -----------------------------------------------------

type RGB = [number, number, number];
const SIZE = 200;
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
const COBALT: RGB = [0, 71, 171];
const DARK_GREEN: RGB = [30, 58, 30];
const GOLD: RGB = [212, 160, 23];
const BLUE: RGB = [31, 79, 191];

/** A SIZE×SIZE RGBA image: `paint(x, y)` gives each pixel's colour. */
function image(paint: (x: number, y: number) => RGB): Pixels {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * SIZE + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { data, width: SIZE, height: SIZE };
}

const C = SIZE / 2;
const inDisc = (x: number, y: number, r: number) => (x - C) ** 2 + (y - C) ** 2 <= r * r;
const dE = (hex: string, rgb: RGB) => deltaE2000(rgbToLab(hexToRgb(hex)!), rgbToLab(rgb));

describe("sampleBeadColor (research §6.1)", () => {
  it("white background, cobalt disc in the centre -> cobalt within ΔE00 < 2", () => {
    const s = sampleBeadColor(image((x, y) => (inDisc(x, y, 70) ? COBALT : WHITE)));
    expect(s).not.toBeNull();
    expect(s!.usedPixels).toBeGreaterThan(0);
    expect(s!.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(dE(s!.hex, COBALT)).toBeLessThan(2);
  });

  it("5% pure-white highlight pixels inside the disc are dropped -> still within ΔE00 < 2", () => {
    // Every 20th pixel of the disc is a pure white highlight (L* 100 > 92).
    const s = sampleBeadColor(
      image((x, y) => {
        if (!inDisc(x, y, 70)) return WHITE;
        return (y * SIZE + x) % 20 === 0 ? WHITE : COBALT;
      }),
    );
    expect(s).not.toBeNull();
    expect(dE(s!.hex, COBALT)).toBeLessThan(2);
  });

  it("black background, dark bead -> background removed, bead colour returned", () => {
    // Small disc: the centre box (40% of 200 = 80 px) also holds black background corners.
    const s = sampleBeadColor(image((x, y) => (inDisc(x, y, 35) ? DARK_GREEN : BLACK)));
    expect(s).not.toBeNull();
    expect(dE(s!.hex, DARK_GREEN)).toBeLessThan(2);
    expect(dE(s!.hex, BLACK)).toBeGreaterThan(10);
  });

  it("an image that is all background -> null or usedPixels 0", () => {
    const s = sampleBeadColor(image(() => WHITE));
    expect(s === null || s.usedPixels === 0).toBe(true);
  });

  it("two-colour bead (half gold, half blue) -> alternatives contain both within ΔE00 < 5", () => {
    const s = sampleBeadColor(image((x, y) => (!inDisc(x, y, 70) ? WHITE : x < C ? GOLD : BLUE)));
    expect(s).not.toBeNull();
    expect(s!.alternatives.length).toBeGreaterThanOrEqual(2);
    expect(s!.alternatives.length).toBeLessThanOrEqual(3);
    for (const alt of s!.alternatives) expect(alt).toMatch(/^#[0-9a-f]{6}$/);
    expect(s!.alternatives.some((h) => dE(h, GOLD) < 5)).toBe(true);
    expect(s!.alternatives.some((h) => dE(h, BLUE) < 5)).toBe(true);
  });

  it("same input twice -> identical output (deterministic k-means)", () => {
    const px = () => image((x, y) => (!inDisc(x, y, 70) ? WHITE : (x * 7 + y * 13) % 3 === 0 ? GOLD : x < C ? BLUE : COBALT));
    expect(sampleBeadColor(px())).toEqual(sampleBeadColor(px()));
  });
});

describe("sampleImageColor (browser part) refuses anything but a same-origin /images/ path", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["https://royal-stone.pl/img/x.jpg", "//royal-stone.pl/x.jpg", "/api/x", "data:image/png;base64,AAAA"])(
    "%s is refused without a request",
    async (src) => {
      const spy = vi.spyOn(globalThis, "fetch");
      const { sampleImageColor } = await import("~/lib/beading/sample-image.client");
      const out = await sampleImageColor(src).then(
        (v) => ({ ok: true as const, v }),
        () => ({ ok: false as const }),
      );
      // Refusing may resolve null or reject; it must never fetch the URL.
      if (out.ok) expect(out.v).toBeNull();
      expect(spy).not.toHaveBeenCalled();
    },
  );
});
