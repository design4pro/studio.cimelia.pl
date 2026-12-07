/**
 * The pure parts of the Reference image (ticket #61): where it first lies under the grid (decision 12) and how big the
 * browser makes the picture it uploads (decision U2). Layout sizes are millimetres.
 */
import { describe, expect, it } from "vitest";
import { fitReference, moveReference, REFERENCE_LIMITS, scaleReference, uploadSize } from "~/lib/beading/reference-image";

describe("the first placement", () => {
  it("decision 12: a wide picture fills the design's width and is centred down it", () => {
    // 800 x 400 px over 20 x 50 mm: 0.025 mm a pixel, 10 mm tall, 20 mm above and below.
    expect(fitReference({ width: 800, height: 400 }, { width: 20, height: 50 })).toEqual({ x: 0, y: 20, scale: 0.025 });
  });

  it("decision 12: a tall picture fills the design's height and is centred across it", () => {
    // 100 x 1000 px over 40 x 50 mm: 0.05 mm a pixel, 5 mm wide, 17.5 mm either side.
    expect(fitReference({ width: 100, height: 1000 }, { width: 40, height: 50 })).toEqual({ x: 17.5, y: 0, scale: 0.05 });
  });
});

describe("moving and scaling the picture", () => {
  const placement = { x: 2, y: 3, scale: 0.02 };

  it("decision 12: a drag shifts the picture and leaves its size", () => {
    expect(moveReference(placement, 1.5, -4)).toEqual({ x: 3.5, y: -1, scale: 0.02 });
  });

  it("decision 12: scaling keeps the point it is scaled about on the same pixel of the picture", () => {
    // 12 mm, 8 mm is pixel (500, 250) at 0.02 mm a pixel. At 0.04 the corner is 20 mm left of it and 10 mm above.
    expect(scaleReference(placement, 2, { x: 12, y: 8 })).toEqual({ x: -8, y: -2, scale: 0.04 });
  });

  it("decision 12: a picture at its largest does not slide when it is scaled up again", () => {
    const largest = { x: 2, y: 3, scale: REFERENCE_LIMITS.scale[1] };

    expect(scaleReference(largest, 2, { x: 12, y: 8 })).toEqual(largest);
  });
});

describe("the size of the uploaded picture", () => {
  it("decision U2: a long side over 1024 px comes down to 1024, the other side with it", () => {
    expect(uploadSize({ width: 4000, height: 3000 })).toEqual({ width: 1024, height: 768 });
    expect(uploadSize({ width: 1500, height: 3000 })).toEqual({ width: 512, height: 1024 });
  });

  it("decision U2: a picture within 1024 px is left at its size", () => {
    expect(uploadSize({ width: 1024, height: 10 })).toEqual({ width: 1024, height: 10 });
    expect(uploadSize({ width: 30, height: 20 })).toEqual({ width: 30, height: 20 });
  });

  it("decision U2: a very thin picture keeps at least one pixel", () => {
    expect(uploadSize({ width: 20_000, height: 4 })).toEqual({ width: 1024, height: 1 });
  });
});
