/**
 * What Photo to pattern asks the engine for (review of plan 3c, ADR 0010, claim D14): the request of the hook carries the
 * Design's Fringe length, so the Fringe rows are sampled straight under the body and not as staggered body rows. The hook
 * builds its request with `patternRequest` and the engine's input with `engineInput`; both are pure.
 */
import { describe, expect, it } from "vitest";
import type { Pixels } from "~/lib/beading/color";
import { photoToPattern } from "~/lib/beading/photo-pattern";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout } from "~/lib/beading/stitches";
import { engineInput, patternRequest, type PhotoBead } from "~/components/designer/photo-pattern/use-photo-pattern";

const white = { id: "white", hex: "#ffffff" } as PhotoBead;
const grey = { id: "grey", hex: "#808080" } as PhotoBead;
const black = { id: "black", hex: "#000000" } as PhotoBead;

const WHOLE = { turns: 0, flipped: false, crop: { x: 0, y: 0, w: 1, h: 1 } };
const BEAD = { beadSize: "11", beadShape: "cylinder" } as const;

/**
 * A picture the shape of the 2 × 3 brick drawing (so the engine has nothing to pad), white on the left 40 % and black on the
 * rest. The odd body row is drawn half a bead right, so it samples a different part of the picture than the rows at the left.
 */
function picture(): Pixels {
  const { beadW, beadH } = designBeadGeometry(BEAD);
  const { width, height } = stitchLayout({ stitch: "brick", cols: 2, rows: 3, beadW, beadH });
  const h = 150;
  const w = Math.round((h * width) / height);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) data.set(x < w * 0.4 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

function rowsOf(fringeRows: number | undefined): string[] {
  const request = patternRequest(
    { stitch: "brick", fringeRows, ...BEAD },
    { photo: picture(), framing: WHOLE, cols: 2, rows: 3, candidates: [white, grey, black], paletteLimit: 24, dithering: false },
  );
  const { grid, palette } = photoToPattern(engineInput(request));
  return Array.from({ length: 3 }, (_, r) => Array.from(grid.cells.subarray(r * 2, r * 2 + 2), (v) => palette[v].id).join(" "));
}

describe("Photo to pattern request (D14)", () => {
  it("decision D14: the request carries the Fringe length, so a Fringe row is sampled straight under the body's bottom row", () => {
    const rows = rowsOf(1);
    expect(rows[2]).toBe(rows[1]);
    expect(rows[1]).not.toBe(rows[0]);
  });

  it("near miss: a brick design with no Fringe samples its third row at the left again, as a body row", () => {
    for (const fringeRows of [undefined, 0]) {
      const rows = rowsOf(fringeRows);
      expect(rows[2], `fringeRows ${fringeRows}`).toBe(rows[0]);
      expect(rows[2], `fringeRows ${fringeRows}`).not.toBe(rows[1]);
    }
  });

  it("the request keeps the Drop count and the Fringe length of the target beside the photo's run", () => {
    const request = patternRequest(
      { stitch: "brick", drop: 2, fringeRows: 3, ...BEAD },
      { photo: picture(), framing: WHOLE, cols: 4, rows: 8, candidates: [white], paletteLimit: 5, dithering: true },
    );
    expect(request).toMatchObject({ stitch: "brick", drop: 2, fringeRows: 3, cols: 4, rows: 8, paletteLimit: 5, dithering: true });
    expect(engineInput(request)).toMatchObject({ drop: 2, fringeRows: 3, seed: 1 });
  });
});
