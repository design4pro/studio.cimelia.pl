/**
 * Framing a photo for Photo to pattern (spec #60, decision 5; ticket #66). Pictures are written as lines of letters,
 * one letter per pixel and "." for a transparent one, so what comes out is read off the picture.
 */
import { describe, expect, it } from "vitest";
import type { Pixels } from "~/lib/beading/color";
import {
  type Crop,
  fitPhoto,
  flipFraming,
  framePhoto,
  type Framing,
  moveCrop,
  resizeCrop,
  shapeCrop,
  turnFraming,
} from "~/lib/beading/photo-frame";
import { photoToPattern } from "~/lib/beading/photo-pattern";
import { designBeadGeometry } from "~/lib/beading/sizing";
import { stitchLayout } from "~/lib/beading/stitches";

function picture(...lines: string[]): Pixels {
  const width = lines[0].length;
  const data = new Uint8ClampedArray(width * lines.length * 4);
  lines
    .join("")
    .split("")
    .forEach((letter, i) => {
      if (letter !== ".") data.set([letter.charCodeAt(0), 0, 0, 255], i * 4);
    });
  return { data, width, height: lines.length };
}

function lines({ data, width, height }: Pixels): string[] {
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const p = (y * width + x) * 4;
      return data[p + 3] === 0 ? "." : String.fromCharCode(data[p]);
    }).join(""),
  );
}

const framing = (over: Partial<Framing> = {}): Framing => ({ turns: 0, flipped: false, crop: { x: 0, y: 0, w: 1, h: 1 }, ...over });

describe("decision 5: quarter turns and flip", () => {
  const photo = picture("abc", "def");

  it("each quarter turn turns the photo clockwise, and four bring it back", () => {
    expect(lines(framePhoto(photo, framing({ turns: 1 })))).toEqual(["da", "eb", "fc"]);
    expect(lines(framePhoto(photo, framing({ turns: 2 })))).toEqual(["fed", "cba"]);
    expect(lines(framePhoto(photo, framing({ turns: 3 })))).toEqual(["cf", "be", "ad"]);
    expect(lines(framePhoto(photo, framing()))).toEqual(["abc", "def"]);
  });

  it("flip mirrors left to right what the turn shows", () => {
    expect(lines(framePhoto(photo, framing({ flipped: true })))).toEqual(["cba", "fed"]);
    expect(lines(framePhoto(photo, framing({ turns: 1, flipped: true })))).toEqual(["ad", "be", "cf"]);
  });
});

describe("decision 5: crop", () => {
  const photo = picture("abcd", "efgh");

  it("keeps the part inside the box, taken from the photo as turned and flipped", () => {
    expect(lines(framePhoto(photo, framing({ crop: { x: 0.25, y: 0, w: 0.5, h: 0.5 } })))).toEqual(["bc"]);
    // Turned once the photo is "ea", "fb", "gc", "hd": the lower half of its left column.
    expect(lines(framePhoto(photo, framing({ turns: 1, crop: { x: 0, y: 0.5, w: 0.5, h: 0.5 } })))).toEqual(["g", "h"]);
  });

  it("a box smaller than a pixel still keeps one", () => {
    expect(lines(framePhoto(photo, framing({ crop: { x: 0.99, y: 0.99, w: 0.001, h: 0.001 } })))).toEqual(["h"]);
  });
});

const box = ({ x, y, w, h }: Crop) => [x, y, w, h].map((v) => Math.round(v * 1000) / 1000);

describe("decision 5: crop shapes and the crop box", () => {
  it("each shape starts as its largest box in the middle of the photo; free starts as the whole photo", () => {
    // A 400 × 200 photo.
    expect(box(shapeCrop("free", 400, 200))).toEqual([0, 0, 1, 1]);
    expect(box(shapeCrop("1:1", 400, 200))).toEqual([0.25, 0, 0.5, 1]);
    expect(box(shapeCrop("4:5", 400, 200))).toEqual([0.3, 0, 0.4, 1]);
    expect(box(shapeCrop("3:2", 400, 200))).toEqual([0.125, 0, 0.75, 1]);
    expect(box(shapeCrop("16:9", 400, 200))).toEqual([0.056, 0, 0.889, 1]);
    // Wider than the photo: the width limits it.
    expect(box(shapeCrop("16:9", 200, 200))).toEqual([0, 0.219, 1, 0.563]);
  });

  it("a moved box stops at the photo's edges", () => {
    const crop = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    expect(box(moveCrop(crop, 0.1, -0.1))).toEqual([0.35, 0.15, 0.5, 0.5]);
    expect(box(moveCrop(crop, 9, -9))).toEqual([0.5, 0, 0.5, 0.5]);
  });

  it("free: a dragged corner follows the pointer, the opposite one stays, and the box never turns inside out", () => {
    const crop = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
    expect(box(resizeCrop(crop, "se", { x: 0.5, y: 0.9 }, "free", 400, 200))).toEqual([0.2, 0.2, 0.3, 0.7]);
    expect(box(resizeCrop(crop, "nw", { x: -1, y: 0.4 }, "free", 400, 200))).toEqual([0, 0.4, 0.8, 0.4]);
    expect(box(resizeCrop(crop, "se", { x: 0, y: 0 }, "free", 400, 200))).toEqual([0.2, 0.2, 0.05, 0.05]);
  });

  it("a fixed shape keeps its shape while a corner is dragged, inside the photo", () => {
    // A square in a 400 × 200 photo is half as wide in fractions as it is tall.
    const crop = { x: 0.25, y: 0, w: 0.25, h: 0.5 };
    expect(box(resizeCrop(crop, "se", { x: 0.65, y: 0.6 }, "1:1", 400, 200))).toEqual([0.25, 0, 0.4, 0.8]);
    expect(box(resizeCrop(crop, "se", { x: 2, y: 2 }, "1:1", 400, 200))).toEqual([0.25, 0, 0.5, 1]);
  });
});

describe("decision 5: turn and flip act on what is shown", () => {
  const photo = picture("abcd", "efgh");
  const shown = (f: Framing) => framePhoto(photo, f);
  const turnedRight = (p: Pixels) => framePhoto(p, framing({ turns: 1 }));
  const mirrored = (p: Pixels) => framePhoto(p, framing({ flipped: true }));
  const start = framing({ crop: { x: 0.25, y: 0, w: 0.5, h: 0.5 } });

  it("flip mirrors the framed picture", () => {
    expect(lines(shown(flipFraming(start)))).toEqual(lines(mirrored(shown(start))));
  });

  it("turn turns the framed picture clockwise, also when it is flipped", () => {
    for (const from of [start, flipFraming(start)]) {
      expect(lines(shown(turnFraming(from, "free", 4, 2))), `flipped ${from.flipped}`).toEqual(lines(turnedRight(shown(from))));
    }
  });

  it("a fixed shape stays that shape after a turn: the largest box of the turned photo", () => {
    const turned = turnFraming(framing({ crop: shapeCrop("1:1", 4, 2) }), "1:1", 4, 2);
    expect(turned.turns).toBe(1);
    expect(box(turned.crop)).toEqual([0, 0.25, 1, 0.5]);
  });
});

describe("decision 6: in the editor the photo is fitted into the design's drawing, never stretched", () => {
  const photo = picture("ab", "cd");

  it("a wider drawing gets transparent sides, a taller one a transparent top and bottom, the photo centred", () => {
    expect(lines(fitPhoto(photo, 2))).toEqual([".ab.", ".cd."]);
    expect(lines(fitPhoto(photo, 0.5))).toEqual(["..", "ab", "cd", ".."]);
  });

  it("near miss: a drawing of the photo's own shape gets no margin", () => {
    expect(lines(fitPhoto(photo, 1))).toEqual(["ab", "cd"]);
  });

  it("the cells of the margin stay empty and the others take the photo", () => {
    const square = picture("rrrr", "rrrr", "rrrr", "rrrr");
    // 12 × 3 round 11/0 beads draw more than twice as wide as tall.
    const { width, height } = stitchLayout({ stitch: "loom", cols: 12, rows: 3, ...designBeadGeometry("round-11") });
    expect(width / height).toBeGreaterThan(2);
    const { grid } = photoToPattern({
      image: fitPhoto(square, width / height),
      cols: 12,
      rows: 3,
      stitch: "loom",
      bead: "round-11",
      candidates: [{ id: "red", hex: "#720000" }],
      paletteLimit: 24,
      dithering: false,
      seed: 1,
    });
    for (let row = 0; row < 3; row++) {
      const cells = [...grid.cells.slice(row * 12, row * 12 + 12)];
      expect([cells[0], cells[5], cells[6], cells[11]], `row ${row}`).toEqual([-1, 0, 0, -1]);
    }
  });

  it("a very long design does not make a very large picture, and the photo is still in it", () => {
    const wide = picture("r".repeat(1000));
    const fitted = fitPhoto(wide, 0.001);
    expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(2048);
    expect(fitted.width / fitted.height).toBeCloseTo(0.001, 3);
    expect(lines(fitted).filter((line) => line.includes("r")).length).toBeGreaterThan(0);
  });
});
