/**
 * Photo to pattern, the pure module (spec #60 seam A, ADR 0006, ticket #63). Images are built pixel by pixel, so
 * what each cell must come out as is read off the picture, not recomputed the way the module does it.
 */
import { describe, expect, inject, it } from "vitest";
import type { Pixels } from "~/lib/beading/color";
import { photoToPattern, type CandidateBead, type PatternInput } from "~/lib/beading/photo-pattern";

// Set in vitest.config.ts from the STRICT_SPEED variable, which workerd itself does not see.
declare module "vitest" {
  interface ProvidedContext {
    strictSpeed: boolean;
  }
}

type Rgba = readonly [number, number, number, number?];

const RED: Rgba = [200, 20, 20];
const BLUE: Rgba = [20, 40, 200];

/** One row of the picture per array row. */
function image(lines: readonly (readonly Rgba[])[]): Pixels {
  const height = lines.length;
  const width = lines[0].length;
  const data = new Uint8ClampedArray(width * height * 4);
  lines.flat().forEach(([r, g, b, a = 255], i) => {
    data.set([r, g, b, a], i * 4);
  });
  return { data, width, height };
}

const WHITE: Rgba = [255, 255, 255];
const BLACK: Rgba = [0, 0, 0];

const white: CandidateBead = { id: "white", hex: "#ffffff" };
const grey: CandidateBead = { id: "grey", hex: "#808080" };
const black: CandidateBead = { id: "black", hex: "#000000" };
const red: CandidateBead = { id: "red", hex: "#c81414" };
const blue: CandidateBead = { id: "blue", hex: "#1428c8" };
const green: CandidateBead = { id: "green", hex: "#10a030" };

const input = (over: Partial<PatternInput> & Pick<PatternInput, "image" | "cols" | "rows">): PatternInput => ({
  stitch: "loom",
  bead: "round-11",
  candidates: [red, blue, green],
  paletteLimit: 24,
  dithering: false,
  seed: 1,
  ...over,
});

/** The grid as rows of Bead ids, "." for an empty cell. */
function beadRows(pattern: ReturnType<typeof photoToPattern>): string[] {
  const { cols, rows, cells } = pattern.grid;
  return Array.from({ length: rows }, (_, r) =>
    Array.from(cells.subarray(r * cols, (r + 1) * cols), (v) => (v < 0 ? "." : pattern.palette[v].id)).join(" "),
  );
}

describe("decision 4: cells take the nearest Bead of their colour", () => {
  it("a two-colour picture becomes a grid of palette indexes and a palette of the Beads used", () => {
    const pattern = photoToPattern(
      input({
        image: image([
          [RED, BLUE],
          [BLUE, RED],
        ]),
        cols: 2,
        rows: 2,
      }),
    );
    expect(beadRows(pattern)).toEqual(["red blue", "blue red"]);
    expect(pattern.grid.cols).toBe(2);
    expect(pattern.grid.rows).toBe(2);
    expect(pattern.grid.cells).toBeInstanceOf(Int8Array);
    // Green is a candidate no cell uses, so it is not in the palette.
    expect(pattern.palette).toEqual([red, blue]);
  });
});

const toHex = ([r, g, b]: Rgba) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
/** A Bead of exactly this colour for each pixel, so only the Palette limit can reduce them. */
const beadsFor = (pixels: readonly Rgba[]): CandidateBead[] => pixels.map((p, i) => ({ id: `b${i}`, hex: toHex(p) }));
/** 100 clearly different colours. */
const MANY: Rgba[] = Array.from({ length: 100 }, (_, i) => [(i % 5) * 60, Math.floor(i / 5) * 13, (i % 4) * 80]);

describe("decision 3: the Palette limit counts distinct Beads", () => {
  it("groups near colours so each group gets one Bead", () => {
    const pixels: Rgba[] = [
      [200, 20, 20],
      [210, 28, 26],
      [20, 40, 200],
      [28, 48, 210],
      [16, 160, 48],
      [22, 170, 54],
    ];
    const pattern = photoToPattern(input({ image: image([pixels]), cols: 6, rows: 1, candidates: beadsFor(pixels), paletteLimit: 3 }));
    const [a, b, c, d, e, f] = pattern.grid.cells;
    expect(pattern.palette).toHaveLength(3);
    expect([b, d, f]).toEqual([a, c, e]);
    expect(new Set([a, c, e]).size).toBe(3);
  });

  it.each([1, 2, 5, 24, 62])("never uses more than %i Beads, and every cell points into the palette", (paletteLimit) => {
    const pattern = photoToPattern(input({ image: image([MANY]), cols: 100, rows: 1, candidates: beadsFor(MANY), paletteLimit }));
    expect(pattern.palette.length).toBeLessThanOrEqual(paletteLimit);
    expect(new Set(pattern.grid.cells).size).toBe(pattern.palette.length);
    expect(Math.max(...pattern.grid.cells)).toBe(pattern.palette.length - 1);
  });

  // The corners of a 4 × 4 × 4 colour cube: 64 colours well apart.
  const CUBE: Rgba[] = Array.from({ length: 64 }, (_, i) => [(i % 4) * 85, (Math.floor(i / 4) % 4) * 85, Math.floor(i / 16) * 85]);
  const ofCube = (count: number, paletteLimit: number) => {
    const pixels = CUBE.slice(0, count);
    return photoToPattern(input({ image: image([pixels]), cols: count, rows: 1, candidates: beadsFor(pixels), paletteLimit }));
  };

  it("62 colours at limit 62 all stay", () => {
    expect(ofCube(62, 62).palette).toHaveLength(62);
  });

  it("63 is over the 62 palette symbols: 63 colours at limit 63 still give at most 62 Beads", () => {
    expect(ofCube(63, 63).palette.length).toBeLessThanOrEqual(62);
  });
});

describe("decision 4: each colour takes the nearest Bead", () => {
  it("nearest by CIEDE2000, not by straight distance in Lab", () => {
    // For this blue, CIEDE2000 picks the dark blue; straight Lab distance would pick the light violet.
    const pattern = photoToPattern(
      input({
        image: image([[[30, 60, 220]]]),
        cols: 1,
        rows: 1,
        candidates: [
          { id: "violet", hex: "#8080ff" },
          { id: "navy", hex: "#004080" },
        ],
      }),
    );
    expect(beadRows(pattern)).toEqual(["navy"]);
  });

  it("two colours that land on one Bead merge into one palette entry", () => {
    const pattern = photoToPattern(
      input({
        image: image([
          [
            [190, 20, 20],
            [225, 35, 30],
          ],
        ]),
        cols: 2,
        rows: 1,
        candidates: [green, red],
        paletteLimit: 2,
      }),
    );
    expect(pattern.palette).toEqual([red]);
    expect([...pattern.grid.cells]).toEqual([0, 0]);
  });
});

describe("decision 4: Floyd-Steinberg dithering", () => {
  // Black to white, left to right, 16 steps on each of 4 rows.
  const ramp: Rgba[] = Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17]);
  const run = (dithering: boolean) =>
    beadRows(
      photoToPattern(
        input({ image: image([ramp, ramp, ramp, ramp]), cols: 16, rows: 4, candidates: [black, white], paletteLimit: 2, dithering }),
      ),
    ).map((row) => row.replaceAll("black", "#").replaceAll("white", "-").replaceAll(" ", ""));

  it("off: a gradient becomes two flat areas", () => {
    for (const row of run(false)) expect(row).toMatch(/^#+-+$/);
  });

  it("on: the two Beads mix across the same gradient", () => {
    const rows = run(true);
    expect(rows).not.toEqual(run(false));
    for (const row of rows) expect(row.match(/#-|-#/g)!.length).toBeGreaterThan(1);
    // The ends are the two Beads themselves, so they stay solid.
    for (const row of rows) expect(row).toMatch(/^#.*-$/);
  });

  it("on: a colour no Bead reaches does not smear down into the area below it", () => {
    const flat = (rgb: Rgba, rows: number): Rgba[][] => Array.from({ length: rows }, () => Array<Rgba>(40).fill(rgb));
    // 40 rows of white with nothing lighter than light grey to bead them, then 10 rows of the dark Bead's colour.
    const pattern = photoToPattern(
      input({
        image: image([...flat(WHITE, 40), ...flat([50, 50, 50], 10)]),
        cols: 40,
        rows: 50,
        candidates: [
          { id: "light", hex: "#c8c8c8" },
          { id: "dark", hex: "#323232" },
        ],
        paletteLimit: 2,
        dithering: true,
      }),
    );
    for (const row of beadRows(pattern).slice(43)) expect(row).toBe(Array(40).fill("dark").join(" "));
  });

  it("on: empty cells stay empty and the palette is still the Beads of the Palette limit", () => {
    const CLEAR: Rgba = [0, 0, 0, 0];
    const pattern = photoToPattern(
      input({
        image: image([[...ramp, CLEAR]]),
        cols: 17,
        rows: 1,
        candidates: beadsFor(ramp),
        paletteLimit: 3,
        dithering: true,
      }),
    );
    expect(pattern.grid.cells[16]).toBe(-1);
    expect(pattern.palette).toHaveLength(3);
  });
});

describe("decision 15: speed", () => {
  // Budget: 500 ms on an Apple silicon Mac, 2 s on an iPhone. A wall clock on a shared or loaded machine says
  // little about that, so the ceiling is far above it (it only catches a run gone badly wrong) and the measured
  // time is logged. The clock does run during CPU work in local workerd.
  // The budget itself is opt-in, for an idle machine: STRICT_SPEED=1 pnpm exec vitest run test/beading-photo-pattern.test.ts
  const CEILING_MS = 10_000;
  const BUDGET_MS = 500;

  /** 30 000 cells, 62 colours, 1000 candidate Beads, dithering on, a 768 × 1024 picture. */
  function largestRun() {
    let state = 1;
    const byte = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state >>> 24;
    };
    const width = 768;
    const height = 1024;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Two gradients and a diagonal one, with noise, so the colours are spread widely.
        const noise = byte() >> 3;
        data.set([(x * 255) / width + noise, (y * 255) / height + noise, ((x + y) % 256) + noise, 255], (y * width + x) * 4);
      }
    }
    const candidates = Array.from({ length: 1000 }, (_, i) => ({ id: `b${i}`, hex: toHex([byte(), byte(), byte()]) }));
    const settings = input({
      image: { data, width, height },
      cols: 150,
      rows: 200,
      stitch: "peyote",
      candidates,
      paletteLimit: 62,
      dithering: true,
    });

    const started = performance.now();
    const pattern = photoToPattern(settings);
    const took = performance.now() - started;

    console.log(`photoToPattern, 30 000 cells, dithering: ${Math.round(took)} ms, ${pattern.palette.length} Beads`);
    return { pattern, took };
  }

  it("30 000 cells, 62 colours, 1000 candidate Beads, dithering on, a 768 × 1024 picture", () => {
    const { pattern, took } = largestRun();
    expect(pattern.grid.cells).toHaveLength(30_000);
    expect(pattern.palette.length).toBeGreaterThan(40);
    expect(took).toBeGreaterThan(0);
    expect(took).toBeLessThan(CEILING_MS);
  }, 20_000);

  it.runIf(inject("strictSpeed"))(
    "decision 15: the same run stays within the 500 ms budget (STRICT_SPEED=1)",
    () => {
      expect(largestRun().took).toBeLessThan(BUDGET_MS);
    },
    20_000,
  );
});

describe("decision 4: the same input gives the same pattern", () => {
  it("same picture, settings and seed: same grid and palette, and the picture is left as it was", () => {
    const picture = image([MANY, [...MANY].reverse()]);
    const before = picture.data.slice();
    const settings = input({ image: picture, cols: 100, rows: 2, candidates: beadsFor(MANY), paletteLimit: 12, seed: 7 });
    const first = photoToPattern(settings);
    const second = photoToPattern(settings);
    expect(second).toEqual(first);
    expect(picture.data).toEqual(before);
  });
});

describe("decision 2: only Beads with a colour can be picked", () => {
  const picture = image([[RED]]);

  it("a candidate whose hex is not a colour is passed over", () => {
    const candidates = [{ id: "bad", hex: "#c8141" }, blue];
    expect(beadRows(photoToPattern(input({ image: picture, cols: 1, rows: 1, candidates })))).toEqual(["blue"]);
  });

  it("no candidate with a colour: refused, rather than a pattern of nothing", () => {
    expect(() => photoToPattern(input({ image: picture, cols: 1, rows: 1, candidates: [] }))).toThrow(RangeError);
    expect(() => photoToPattern(input({ image: picture, cols: 1, rows: 1, candidates: [{ id: "bad", hex: "" }] }))).toThrow(RangeError);
  });
});

describe("decision 4: a mostly transparent cell stays empty", () => {
  const CLEAR: Rgba = [0, 0, 0, 0];
  /** One cell over a 2 × 2 picture. */
  const cell = (pixels: [Rgba, Rgba, Rgba, Rgba]) =>
    photoToPattern(
      input({
        image: image([pixels.slice(0, 2), pixels.slice(2)]),
        cols: 1,
        rows: 1,
        // Maroon is about what red comes to when mixed half and half with black.
        candidates: [white, grey, black, red, { id: "maroon", hex: "#551a10" }],
      }),
    );

  it("three transparent pixels of four: empty, and no Bead in the palette", () => {
    const pattern = cell([RED, CLEAR, CLEAR, CLEAR]);
    expect(beadRows(pattern)).toEqual(["."]);
    expect(pattern.palette).toEqual([]);
  });

  it("half transparent is not mostly transparent: filled with the colour of the opaque half alone", () => {
    // The clear pixels are black underneath; counting their colour would darken the red.
    expect(beadRows(cell([RED, RED, CLEAR, CLEAR]))).toEqual(["red"]);
  });

  it("a pixel counts as transparent below alpha 128, not from it", () => {
    const faint = (alpha: number): Rgba => [200, 20, 20, alpha];
    expect(beadRows(cell([faint(127), faint(127), faint(127), faint(127)]))).toEqual(["."]);
    expect(beadRows(cell([faint(128), faint(128), faint(128), faint(128)]))).toEqual(["red"]);
  });
});

describe("decision 4: cells are sampled where the stitch draws them", () => {
  const GREEN: Rgba = [16, 160, 48];

  // Round 11/0 peyote, 2 × 1: the drawing is one and a half beads tall, so over 3 pixel rows the even column's
  // bead covers rows 0–1 and the odd column's, half a bead lower, rows 1–2.
  it("peyote: an odd column is sampled half a bead lower", () => {
    const picture = image([
      [WHITE, WHITE],
      [WHITE, BLACK],
      [BLACK, BLACK],
    ]);
    // Boxes the full height of the drawing would mix black and white in both columns and give grey.
    const pattern = photoToPattern(input({ image: picture, cols: 2, rows: 1, stitch: "peyote", candidates: [white, grey, black] }));
    expect(beadRows(pattern)).toEqual(["white black"]);
  });

  // Round 11/0 brick, 2 × 2: the drawing is two and a half beads wide, so over 5 pixel columns an even row's beads
  // cover columns 0–1 and 2–3, an odd row's, half a bead right, columns 1–2 and 3–4.
  it("brick: an odd row is sampled half a bead to the right", () => {
    const picture = image([
      [RED, RED, BLUE, BLUE, GREEN],
      [GREEN, RED, RED, BLUE, BLUE],
    ]);
    expect(beadRows(photoToPattern(input({ image: picture, cols: 2, rows: 2, stitch: "brick" })))).toEqual(["red blue", "red blue"]);
  });

  it("a picture smaller than the grid still gives every cell a colour", () => {
    const pattern = photoToPattern(input({ image: image([[RED, BLUE]]), cols: 4, rows: 3 }));
    expect(beadRows(pattern)).toEqual(["red red blue blue", "red red blue blue", "red red blue blue"]);
  });

  // Spec #137, ticket #141: a 2-drop peyote 4 × 1 draws columns 0 and 1 high and columns 2 and 3 half a bead lower
  // (D11), so over 3 pixel rows the first group covers rows 0–1 and the second rows 1–2.
  it("decision D11: 2-drop peyote samples the whole Stitch group half a bead lower, not every other column", () => {
    const picture = image([
      [WHITE, WHITE, WHITE, WHITE],
      [WHITE, WHITE, BLACK, BLACK],
      [BLACK, BLACK, BLACK, BLACK],
    ]);
    const pattern = photoToPattern(
      input({ image: picture, cols: 4, rows: 1, stitch: "peyote", drop: 2, candidates: [white, grey, black] }),
    );
    expect(beadRows(pattern)).toEqual(["white white black black"]);
  });

  it("near miss: the same picture as 1-drop peyote does not give the 2-drop answer (the odd columns are 1 and 3)", () => {
    const picture = image([
      [WHITE, WHITE, WHITE, WHITE],
      [WHITE, WHITE, BLACK, BLACK],
      [BLACK, BLACK, BLACK, BLACK],
    ]);
    expect(
      beadRows(photoToPattern(input({ image: picture, cols: 4, rows: 1, stitch: "peyote", candidates: [white, grey, black] }))),
    ).not.toEqual(["white white black black"]);
  });

  // Spec #137, ticket #148: a brick design with Fringe draws its Fringe row straight under the body's bottom row (D14), so
  // the picture is sampled where the Fringe is drawn. A 2 × 3 brick is 2.5 beads wide: the picture below is 10 pixels wide,
  // so a bead is 4 pixels, the odd body row is 2 pixels to the right, white fills pixels 0-3 and black the rest.
  // Row 0 (offset 0): pixels 0-3 white, 4-7 black. Row 1 (offset 2): 2-5 half white, half black = grey; 6-9 black.
  const stripes = image(Array.from({ length: 3 }, () => [WHITE, WHITE, WHITE, WHITE, BLACK, BLACK, BLACK, BLACK, BLACK, BLACK]));
  const brickRows = (fringeRows?: number) =>
    beadRows(photoToPattern(input({ image: stripes, cols: 2, rows: 3, stitch: "brick", fringeRows, candidates: [white, grey, black] })));

  it("decision D14: a Fringe row is sampled where it is drawn, under the body's bottom row, not at the stagger of a third row", () => {
    expect(brickRows(1)).toEqual(["white black", "grey black", "grey black"]);
  });

  it("near miss: the same grid with no Fringe has its third row back at the left, as before", () => {
    expect(brickRows()).toEqual(["white black", "grey black", "white black"]);
    expect(brickRows(0)).toEqual(["white black", "grey black", "white black"]);
  });
});
