/** The drawing of a Stamp in the library (issue #254): the editor's own layout, so a bead sits as it did where it was cut. */
import { describe, expect, it } from "vitest";
import { padToStagger } from "~/lib/beading/stamp";
import { stampDrawing, type StampShape } from "~/lib/designer/stamp-preview";

const geometry = { beadW: 2, beadH: 1 };
const stamp = (over: Partial<StampShape>): StampShape => ({
  stitch: "loom",
  drop: 1,
  cols: 2,
  rows: 2,
  cells: "0000",
  fromFringe: false,
  colors: [{ hex: "#ff0000" }],
  ...over,
});

/** The top left corner of each bead of colour `index`, in mm. */
const corners = (s: StampShape, index = 0) =>
  [
    ...stampDrawing(s, geometry)
      .paths.find((p) => p.index === index)!
      .d.matchAll(/M([\d.]+) ([\d.]+)h/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);

describe("stampDrawing", () => {
  it("draws one path per colour and nothing for an empty cell", () => {
    const drawing = stampDrawing(stamp({ cells: "0.1.", colors: [{ hex: "#ff0000" }, { hex: "#00ff00" }] }), geometry);
    expect(drawing.paths.map((p) => p.fill)).toEqual(["#ff0000", "#00ff00"]);
    expect(corners(stamp({ cells: "0..." }))).toHaveLength(1);
  });

  it("keeps brick's half-bead stagger in body rows", () => {
    // Brick: a bead is 1 mm across and 2 mm along; row 1 sits half a bead to the right.
    expect(corners(stamp({ stitch: "brick" }))).toEqual([
      [0, 0],
      [1, 0],
      [0.5, 2],
      [1.5, 2],
    ]);
  });

  it("hangs the rows of a Fringe Stamp straight", () => {
    const s = stamp({ stitch: "brick", fromFringe: true });
    expect(corners(s)).toEqual([
      [0, 0],
      [1, 0],
      [0, 2],
      [1, 2],
    ]);
    expect(stampDrawing(s, geometry)).toMatchObject({ width: 2, height: 4 });
  });

  it("draws a stringing Stamp as a strand, left to right, wrapping after 40 beads", () => {
    const s = stamp({ stitch: "stringing", cols: 1, rows: 41, cells: "0".repeat(41) });
    const at = corners(s);
    expect(at.slice(0, 3)).toEqual([
      [0, 0],
      [2, 0],
      [4, 0],
    ]);
    // The next line starts again at the left, a bead height and the line gap lower.
    expect(at[40]).toEqual([0, 1.6]);
  });

  it("staggers by the whole Stitch group at Drop count 2", () => {
    // Peyote: two columns together sit half a bead lower.
    expect(corners(stamp({ stitch: "peyote", drop: 2, cols: 4, rows: 1, cells: "0000" })).map(([, y]) => y)).toEqual([0, 0, 0.5, 0.5]);
    // Brick: the second row moves by half a group, one bead of 1 mm.
    expect(corners(stamp({ stitch: "brick", drop: 2, cols: 4, cells: "00000000" })).map(([x]) => x)).toEqual([0, 1, 2, 3, 1, 2, 3, 4]);
  });

  it("keeps the stagger of a cut padded at the top or the left", () => {
    // Brick, cut from row 1: an empty row goes on top, so the beads stay half a bead to the right.
    const brick = { stitch: "brick" as const, drop: 1, col: 0, row: 1, cols: 2, rows: 1, cells: "00", fromFringe: false };
    expect(corners(stamp({ ...brick, ...padToStagger(brick) }))).toEqual([
      [0.5, 2],
      [1.5, 2],
    ]);
    // Peyote, cut from column 1: an empty column goes on the left, so the first bead stays the lower one.
    const peyote = { stitch: "peyote" as const, drop: 1, col: 1, row: 0, cols: 2, rows: 1, cells: "00", fromFringe: false };
    expect(corners(stamp({ ...peyote, ...padToStagger(peyote) }))).toEqual([
      [2, 0.5],
      [4, 0],
    ]);
  });

  it("keeps peyote's half-bead stagger by column", () => {
    // Peyote: the odd column sits half a bead lower.
    expect(corners(stamp({ stitch: "peyote", rows: 1, cells: "00" })).map(([, y]) => y)).toEqual([0, 0.5]);
  });
});
