/**
 * The pure parts of Bead Mode's browser wiring (ticket #30): the unsaved-steps bookkeeping around the reducer
 * (`tracker-sync`), the swipe-to-step mapping, and the strand's line length. The hook that owns the timers, fetch,
 * pagehide and focus listeners is checked in the browser (e2e/tests/bead-mode.spec.ts).
 */
import { describe, expect, it } from "vitest";
import { beadMode } from "~/lib/beading/bead-mode";
import { createGrid } from "~/lib/beading/grid";
import { stitchRules } from "~/lib/beading/stitches";
import { swipeDirection } from "~/lib/beading/swipe";
import { CHART_PAD, STRAND_BEAD_PX, strandWrap } from "~/lib/beading/strand-wrap";
import { initialSync, isDirty, syncReducer } from "~/lib/beading/tracker-sync";

/** A loom 3 × 4 with a bead in every cell: four Lines of three beads. */
function loomMode() {
  const grid = createGrid(3, 4);
  grid.cells.fill(0);
  return beadMode(stitchRules({ stitch: "loom", cols: 3, rows: 4 }), grid);
}

describe("tracker-sync: what the server has and what is still to send", () => {
  const mode = loomMode();
  const reduce = syncReducer(mode);

  it("starts clean", () => {
    expect(isDirty(initialSync(mode.initial()))).toBe(false);
  });

  it("a step makes it dirty; the progress is the reducer's", () => {
    const s = reduce(initialSync(mode.initial()), { type: "nextBead" });
    expect(isDirty(s)).toBe(true);
    expect(s.progress).toMatchObject({ line: 0, bead: 1 });
  });

  it("a step that changes nothing (stepping back at the very start) stays clean", () => {
    const s = reduce(initialSync(mode.initial()), { type: "prevBead" });
    expect(isDirty(s)).toBe(false);
  });

  it("saved(version) makes it clean when nothing newer was done", () => {
    const dirty = reduce(initialSync(mode.initial()), { type: "nextBead" });
    expect(isDirty(reduce(dirty, { type: "saved", version: dirty.version }))).toBe(false);
  });

  it("a step made while a request was in flight stays dirty when that request comes back", () => {
    const first = reduce(initialSync(mode.initial()), { type: "nextBead" });
    const second = reduce(first, { type: "nextBead" });
    const after = reduce(second, { type: "saved", version: first.version });
    expect(isDirty(after)).toBe(true);
    expect(isDirty(reduce(after, { type: "saved", version: second.version }))).toBe(false);
  });

  it("a late answer for an older version never makes a newer save look unsaved", () => {
    const first = reduce(initialSync(mode.initial()), { type: "nextBead" });
    const second = reduce(first, { type: "nextBead" });
    const saved2 = reduce(second, { type: "saved", version: second.version });
    expect(isDirty(reduce(saved2, { type: "saved", version: first.version }))).toBe(false);
  });

  it("touch marks it dirty without changing the place (the first open saves the default corner)", () => {
    const s = initialSync(mode.initial());
    const touched = reduce(s, { type: "touch" });
    expect(isDirty(touched)).toBe(true);
    expect(touched.progress).toEqual(s.progress);
  });

  it("adopt takes the server's Progress when clean, and is then clean", () => {
    const far = mode.reduce(mode.initial(), { type: "nextLine" });
    const s = reduce(initialSync(mode.initial()), { type: "adopt", progress: far });
    expect(s.progress).toEqual(far);
    expect(isDirty(s)).toBe(false);
  });

  it("adopt never replaces steps that are not saved yet (the newest action wins)", () => {
    const dirty = reduce(initialSync(mode.initial()), { type: "nextBead" });
    const far = mode.reduce(mode.initial(), { type: "nextLine" });
    const s = reduce(dirty, { type: "adopt", progress: far });
    expect(s.progress).toEqual(dirty.progress);
    expect(isDirty(s)).toBe(true);
  });

  it("adopt of the same Progress changes nothing (no new render)", () => {
    const s = initialSync(mode.initial());
    expect(reduce(s, { type: "adopt", progress: { ...s.progress } })).toBe(s);
  });
});

describe("swipeDirection: a swipe is the direction the content moves, like turning a page", () => {
  it("a swipe left steps right, a swipe right steps left, up steps down, down steps up", () => {
    expect(swipeDirection(-80, 5, 200)).toBe("right");
    expect(swipeDirection(80, -5, 200)).toBe("left");
    expect(swipeDirection(4, -90, 200)).toBe("down");
    expect(swipeDirection(-4, 90, 200)).toBe("up");
  });

  it("near miss: a short drag is a tap, not a swipe (39 px no, 40 px yes)", () => {
    expect(swipeDirection(-39, 0, 100)).toBeNull();
    expect(swipeDirection(-40, 0, 100)).toBe("right");
  });

  it("near miss: a diagonal drag follows the longer axis only when it is clearly longer", () => {
    expect(swipeDirection(-60, 59, 200)).toBeNull();
    expect(swipeDirection(-60, 30, 200)).toBe("right");
    expect(swipeDirection(30, -61, 200)).toBe("down");
  });

  it("near miss: a slow drag (over 800 ms) is not a swipe", () => {
    expect(swipeDirection(-80, 0, 800)).toBe("right");
    expect(swipeDirection(-80, 0, 801)).toBeNull();
  });
});

describe("strandWrap: beads per drawn line so a strand fits the frame instead of scrolling sideways", () => {
  // Round 11/0 as the designer draws it: about 2.1 mm each way.
  const D = 2.1;

  it("fits the frame: the line, drawn at the target bead size, is no wider than the space inside the padding", () => {
    for (const frame of [327 + 2 * CHART_PAD, 768, 1024]) {
      const wrap = strandWrap(frame, D, D)!;
      expect(wrap).toBeGreaterThanOrEqual(1);
      expect(wrap * STRAND_BEAD_PX).toBeLessThanOrEqual(frame - 2 * CHART_PAD);
      expect((wrap + 1) * STRAND_BEAD_PX).toBeGreaterThan(frame - 2 * CHART_PAD);
    }
  });

  it("a 375 px phone gets 11 beads per line (known value: (375 - 48) / 28 = 11.7)", () => {
    expect(strandWrap(375, D, D)).toBe(11);
  });

  it("a wider frame gets more beads per line", () => {
    expect(strandWrap(1024, D, D)!).toBeGreaterThan(strandWrap(375, D, D)!);
  });

  it("a bead longer than it is tall is sized by its short side", () => {
    // 3 mm long, 2 mm tall: the short side is 2 mm, so a bead is 28 px tall and 42 px long: 7 fit in 327 px.
    expect(strandWrap(375, 3, 2)).toBe(7);
  });

  it("is never below 1, and unknown (0 or less) before the frame is measured", () => {
    expect(strandWrap(10, D, D)).toBe(1);
    expect(strandWrap(0, D, D)).toBeUndefined();
    expect(strandWrap(-5, D, D)).toBeUndefined();
  });
});
