/**
 * Bead Mode's view (ticket #32, spec #26 seam B): how the drawing is turned for rotate and flip, and that it agrees
 * with the reducer's key and swipe mapping. Pure modules `~/lib/beading/bead-view` and `~/lib/beading/bead-mode`.
 *
 * Expected points are worked out by hand on a 4 × 2 drawing (x to the right, y down). Flip comes first, then the
 * clockwise turn, as in the reducer's header comment.
 */
import { describe, expect, it } from "vitest";
import { beadMode, FLIPS, type Flip, ROTATIONS, type Rotate, type ScreenDir } from "~/lib/beading/bead-mode";
import { screenDirection, viewTransform } from "~/lib/beading/bead-view";
import { decodeGrid } from "~/lib/beading/grid";
import { stitchRules } from "~/lib/beading/stitches";

describe("viewTransform: where a point of a 4 × 2 drawing lands", () => {
  const at = (rotate: Rotate, flip: Flip) => viewTransform(rotate, flip, 4, 2);

  it("no turn leaves it alone", () => {
    const t = at(0, "none");
    expect([t.width, t.height]).toEqual([4, 2]);
    expect(t.matrix).toEqual([1, 0, 0, 1, 0, 0]);
    expect(t.point(1, 1)).toEqual([1, 1]);
  });

  it("a quarter turn clockwise moves the top left corner to the top right and swaps the sides", () => {
    const t = at(90, "none");
    expect([t.width, t.height]).toEqual([2, 4]);
    expect(t.matrix).toEqual([0, 1, -1, 0, 2, 0]);
    expect(t.point(0, 0)).toEqual([2, 0]);
    expect(t.point(4, 0)).toEqual([2, 4]);
    expect(t.point(0, 2)).toEqual([0, 0]);
  });

  it("a half turn moves the top left corner to the bottom right", () => {
    const t = at(180, "none");
    expect([t.width, t.height]).toEqual([4, 2]);
    expect(t.point(0, 0)).toEqual([4, 2]);
  });

  it("three quarters clockwise moves the top left corner to the bottom left", () => {
    const t = at(270, "none");
    expect([t.width, t.height]).toEqual([2, 4]);
    expect(t.point(0, 0)).toEqual([0, 4]);
  });

  it("flip h mirrors left and right, flip v top and bottom", () => {
    expect(at(0, "h").point(0, 0)).toEqual([4, 0]);
    expect(at(0, "v").point(0, 0)).toEqual([0, 2]);
  });

  it("flip comes first: flip h and then a quarter turn puts the top left corner at the bottom right", () => {
    // Turning first and flipping after would give (0, 0).
    expect(at(90, "h").point(0, 0)).toEqual([2, 4]);
  });

  it("every combination keeps the drawing inside its new size (no negative offsets)", () => {
    for (const rotate of ROTATIONS) {
      for (const flip of FLIPS) {
        const t = at(rotate, flip);
        for (const [x, y] of [
          [0, 0],
          [4, 0],
          [0, 2],
          [4, 2],
        ]) {
          const [px, py] = t.point(x, y);
          expect(px).toBeGreaterThanOrEqual(0);
          expect(py).toBeGreaterThanOrEqual(0);
          expect(px).toBeLessThanOrEqual(t.width);
          expect(py).toBeLessThanOrEqual(t.height);
        }
      }
    }
  });
});

describe("screenDirection: where a chart direction points on screen", () => {
  it("rotates a right-pointing chart direction clockwise", () => {
    expect(screenDirection("right", 0, "none")).toBe("right");
    expect(screenDirection("right", 90, "none")).toBe("down");
    expect(screenDirection("right", 180, "none")).toBe("left");
    expect(screenDirection("right", 270, "none")).toBe("up");
  });

  it("flips first: right, flipped h and turned a quarter, points up (turned first it would point down)", () => {
    expect(screenDirection("right", 90, "h")).toBe("up");
    expect(screenDirection("down", 90, "v")).toBe("right");
  });
});

/** A design from a picture, one string per grid row (every cell a bead). */
function full(stitch: "loom" | "peyote" | "brick", cols: number, rows: number) {
  const grid = decodeGrid("0".repeat(cols * rows), cols, rows, 1);
  if (!grid) throw new Error("bad grid");
  return beadMode(stitchRules({ stitch, cols, rows }), grid);
}

describe("the drawing and the keys agree under every rotate and flip", () => {
  const opposite: Record<ScreenDir, ScreenDir> = { up: "down", down: "up", left: "right", right: "left" };

  for (const rotate of ROTATIONS) {
    for (const flip of FLIPS) {
      it(`rotate ${rotate}, flip ${flip}: the key that points where the Line runs steps to the next bead, the opposite key back`, () => {
        const mode = full("loom", 3, 4);
        const start = mode.reduce(mode.initial(), { type: "setView", rotate, flip });
        const forward = screenDirection("right", rotate, flip); // Line 1 of a loom reads to the right in the chart
        const next = mode.reduce(start, { type: "move", dir: forward });
        expect([next.line, next.bead]).toEqual([0, 1]);
        expect(mode.reduce(next, { type: "move", dir: opposite[forward] })).toEqual(start);
      });

      it(`rotate ${rotate}, flip ${flip}: the key that points down the chart steps to the next Line`, () => {
        const mode = full("loom", 3, 4);
        const start = mode.reduce(mode.initial(), { type: "setView", rotate, flip });
        const next = mode.reduce(start, { type: "move", dir: screenDirection("down", rotate, flip) });
        expect([next.line, next.bead]).toEqual([1, 0]);
      });

      it(`rotate ${rotate}, flip ${flip}: changing the view leaves the place and the Done lines where they were`, () => {
        const mode = full("loom", 3, 4);
        let p = mode.reduce(mode.initial(), { type: "nextBead" });
        p = mode.reduce(p, { type: "setDone", done: true });
        const turned = mode.reduce(p, { type: "setView", rotate, flip });
        expect({ corner: turned.corner, line: turned.line, bead: turned.bead, done: turned.done }).toEqual({
          corner: p.corner,
          line: p.line,
          bead: p.bead,
          done: p.done,
        });
      });
    }
  }
});

describe("auto-turn shows every Line reading the same way on screen", () => {
  for (const stitch of ["peyote", "brick"] as const) {
    it(`${stitch}: with auto-turn the Line's reading direction on screen is the first Line's, down the whole chart`, () => {
      const mode = full(stitch, 4, 6);
      let p = mode.reduce(mode.initial(), { type: "setView", autoTurn: true });
      const seen = new Set<ScreenDir>();
      for (let i = 0; i < 6; i++) {
        const view = mode.effectiveView(p);
        const chartDir = mode.where(p).dir === "ltr" ? "right" : "left";
        seen.add(screenDirection(chartDir, view.rotate, view.flip));
        p = mode.reduce(p, { type: "nextLine" });
      }
      expect([...seen]).toEqual(["right"]);
    });

    it(`${stitch}: near miss, without auto-turn the Lines alternate`, () => {
      const mode = full(stitch, 4, 6);
      let p = mode.initial();
      const seen = new Set<ScreenDir>();
      for (let i = 0; i < 6; i++) {
        const view = mode.effectiveView(p);
        const chartDir = mode.where(p).dir === "ltr" ? "right" : "left";
        seen.add(screenDirection(chartDir, view.rotate, view.flip));
        p = mode.reduce(p, { type: "nextLine" });
      }
      expect([...seen].sort()).toEqual(["left", "right"]);
    });
  }

  it("a strand takes no rotate, flip or auto-turn", () => {
    const grid = decodeGrid("0".repeat(12), 1, 12, 1);
    if (!grid) throw new Error("bad grid");
    const mode = beadMode(stitchRules({ stitch: "stringing", cols: 1, rows: 12 }), grid);
    const p = mode.reduce(mode.initial(), { type: "setView", rotate: 90, flip: "h", autoTurn: true, view: "word" });
    expect(mode.effectiveView(p)).toEqual({ rotate: 0, flip: "none" });
    expect([p.rotate, p.flip, p.autoTurn, p.view]).toEqual([0, "none", false, "word"]);
  });
});
