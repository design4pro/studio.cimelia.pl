/**
 * Bead Mode reducer (spec #26 seam B, ticket #28; ADR 0003). Pure module `~/lib/beading/bead-mode`.
 *
 * Expected values are literals worked out by hand from the stitch rules' reading order (cell i: column i % cols,
 * grid row floor(i / cols), row 0 at the top) and from the mask encoding (6 Lines per character, Line i is bit i % 6
 * of character floor(i / 6), base64url alphabet). Pictures use `.` for an empty cell and `0`-`9` for a bead.
 */
import { describe, expect, it } from "vitest";
import {
  type BeadMode,
  beadMode,
  FLIPS,
  MAX_DONE_LINES,
  type Progress,
  type ProgressAction,
  ROTATIONS,
  type ScreenDir,
} from "~/lib/beading/bead-mode";
import { decodeGrid, encodeMask, type Grid, isMaskText } from "~/lib/beading/grid";
import { type Corner, stitchRules } from "~/lib/beading/stitches";

type Stitch = "loom" | "peyote" | "brick" | "stringing";

/** A design from a picture, one string per grid row. */
function design(stitch: Stitch, picture: string[]): BeadMode {
  const cols = picture[0].length;
  const grid = decodeGrid(picture.join(""), cols, picture.length, 10);
  if (!grid) throw new Error("bad picture");
  return beadMode(stitchRules({ stitch, cols, rows: picture.length }), grid);
}

const full = (cols: number, rows: number) => new Array<string>(rows).fill("0".repeat(cols));

/** Progress at the start of `corner`, with the given overrides. */
function at(bm: BeadMode, over: Partial<Progress> = {}, corner?: Corner): Progress {
  const base = corner ? bm.reduce(bm.initial(), { type: "setCorner", corner }) : bm.initial();
  return { ...base, ...over };
}

const run = (bm: BeadMode, p: Progress, ...actions: ProgressAction[]) => actions.reduce(bm.reduce, p);
/** [line, bead] of a Progress. */
const pos = (p: Progress) => [p.line, p.bead];
const ok = (bm: BeadMode, raw: unknown) => {
  const r = bm.normalise(raw);
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r.progress;
};

describe("starting place", () => {
  it("starts on the first bead of the first Line that has one, nothing done, default view", () => {
    const bm = design("loom", ["....", "..0.", "01.1"]);
    expect(bm.initial()).toEqual({
      corner: "top-left",
      line: 1,
      bead: 0,
      done: "A",
      rotate: 0,
      flip: "none",
      autoTurn: false,
      view: "chart",
    });
    expect(bm.where(bm.initial()).cell).toBe(6);
  });

  it("null and non-objects normalise to the starting place", () => {
    const bm = design("loom", full(3, 2));
    for (const raw of [null, undefined, "x", 7]) expect(ok(bm, raw)).toEqual(bm.initial());
  });

  it("refuses rules and a grid of different sizes", () => {
    const grid = decodeGrid("00000000", 4, 2, 1) as Grid;
    expect(() => beadMode(stitchRules({ stitch: "loom", cols: 2, rows: 4 }), grid)).toThrow(RangeError);
  });
});

describe("Bead steps", () => {
  // Top-left loom: Line 0 reads cells 0, 1, 3 (cell 2 is empty); Line 1 is empty; Line 2 reads 8, 10, 11.
  const bm = design("loom", ["01.2", "....", "3.45"]);

  it("a step lands on a bead each time: empty cells are skipped and counted out", () => {
    let p = bm.initial();
    const cells = [bm.where(p).cell];
    for (let i = 0; i < 5; i++) {
      p = bm.reduce(p, { type: "nextBead" });
      cells.push(bm.where(p).cell);
    }
    expect(cells).toEqual([0, 1, 3, 8, 10, 11]);
  });

  it("counts the bead within the Line over beads only", () => {
    const p = run(bm, bm.initial(), { type: "nextBead" }, { type: "nextBead" });
    expect(bm.where(p)).toMatchObject({ cell: 3, beadNumber: 3, beadCount: 3 });
  });

  it("rolls over at a Line end, over a Line with no beads, and back", () => {
    const end = at(bm, { line: 0, bead: 2 });
    expect(pos(bm.reduce(end, { type: "nextBead" }))).toEqual([2, 0]);
    expect(pos(bm.reduce(at(bm, { line: 2, bead: 0 }), { type: "prevBead" }))).toEqual([0, 2]);
  });

  it("stops at the first and the last bead and returns the same Progress", () => {
    const first = bm.initial();
    expect(bm.reduce(first, { type: "prevBead" })).toBe(first);
    const last = at(bm, { line: 2, bead: 2 });
    expect(bm.reduce(last, { type: "nextBead" })).toBe(last);
  });

  it("a grid with no bead has nowhere to go", () => {
    const empty = design("loom", ["...", "..."]);
    const p = empty.initial();
    expect(pos(p)).toEqual([0, 0]);
    for (const type of ["nextBead", "prevBead", "nextLine", "prevLine"] as const) expect(empty.reduce(p, { type })).toBe(p);
    expect(empty.where(p)).toMatchObject({ cell: -1, beadNumber: 0, beadCount: 0 });
  });
});

describe("Line steps", () => {
  const bm = design("loom", ["01.2", "....", "3.45", "....", "6..."]);

  it("skip Lines with no beads and keep the chart's numbering", () => {
    let p = bm.initial();
    const rows = [bm.where(p).rows];
    p = bm.reduce(p, { type: "nextLine" });
    rows.push(bm.where(p).rows);
    p = bm.reduce(p, { type: "nextLine" });
    rows.push(bm.where(p).rows);
    expect(rows).toEqual([[1], [3], [5]]);
    expect(p.line).toBe(4);
  });

  it("go back to the first bead of the previous Line that has beads", () => {
    const p = bm.reduce(at(bm, { line: 4, bead: 0 }), { type: "prevLine" });
    expect(pos(p)).toEqual([2, 0]);
    expect(bm.where(p).rows).toEqual([3]);
  });

  it("start at the first bead of the next Line, from anywhere in this one", () => {
    expect(pos(bm.reduce(at(bm, { line: 0, bead: 2 }), { type: "nextLine" }))).toEqual([2, 0]);
  });

  it("stay put on the first and the last Line", () => {
    const first = at(bm, { bead: 1 });
    expect(bm.reduce(first, { type: "prevLine" })).toBe(first);
    const last = at(bm, { line: 4 });
    expect(bm.reduce(last, { type: "nextLine" })).toBe(last);
  });
});

describe("reading order by stitch", () => {
  it("peyote's first Line is Rows 1-2, then one Line per row", () => {
    // 4 columns x 3 rows, bottom-left: 5 Lines. Rows 1-2 is the whole bottom grid row, left to right (cells 8-11).
    const bm = design("peyote", full(4, 3));
    const p = at(bm, {}, "bottom-left");
    expect(bm.where(p)).toMatchObject({ rows: [1, 2], dir: "ltr", cell: 8, beadCount: 4 });
    const second = bm.reduce(p, { type: "nextLine" });
    // Row 3 runs against it: the odd columns of grid row 1, right to left (cells 7, 5).
    expect(bm.where(second)).toMatchObject({ rows: [3], dir: "rtl", cell: 7, beadCount: 2 });
    expect(bm.where(run(bm, second, { type: "nextLine" }, { type: "nextLine" }, { type: "nextLine" })).rows).toEqual([6]);
  });

  it("peyote's Done lines are 2 x rows - 1 Lines long, not chartRowCount", () => {
    const bm = design("peyote", full(4, 3));
    expect(bm.initial().done).toBe("A"); // 5 Lines: one character
    const tall = design("peyote", full(2, 7)); // 13 Lines: three characters
    expect(tall.initial().done).toBe("AAA");
    // 12 Lines would be two characters; peyote has 2 x 7 - 1 = 13, so a two-character text is refused.
    expect(tall.normalise({ done: "AA" })).toEqual({ ok: false, reason: "done" });
  });

  it("brick alternates the direction from the ladder", () => {
    const bm = design("brick", full(3, 3));
    const p = at(bm, {}, "top-right");
    expect(bm.where(p)).toMatchObject({ rows: [1], dir: "rtl", cell: 2 });
    expect(bm.where(bm.reduce(p, { type: "nextLine" }))).toMatchObject({ rows: [2], dir: "ltr", cell: 3 });
  });

  it("a stringing design is one Line with bead steps only", () => {
    const bm = design("stringing", ["0.12"]);
    const p = bm.initial();
    expect(bm.where(p)).toMatchObject({ rows: [], cell: 0, beadCount: 3 });
    expect(bm.reduce(p, { type: "nextLine" })).toBe(p);
    expect(bm.reduce(p, { type: "prevLine" })).toBe(p);
    expect(run(bm, p, { type: "nextBead" }, { type: "nextBead" }).bead).toBe(2);
    expect(bm.where(run(bm, p, { type: "nextBead" }, { type: "nextBead" })).cell).toBe(3);
  });

  it("a stringing design ignores rotate, flip and auto-turn, stored or set", () => {
    const bm = design("stringing", ["0123"]);
    const stored = ok(bm, { rotate: 90, flip: "h", autoTurn: true, view: "split" });
    expect(stored).toMatchObject({ rotate: 0, flip: "none", autoTurn: false, view: "split" });
    const set = bm.reduce(bm.initial(), { type: "setView", rotate: 270, flip: "v", autoTurn: true, view: "word" });
    expect(set).toMatchObject({ rotate: 0, flip: "none", autoTurn: false, view: "word" });
  });

  it("a stringing design steps beads with left and right and ignores up and down", () => {
    const bm = design("stringing", ["012"]);
    const p = bm.initial();
    expect(pos(bm.reduce(p, { type: "move", dir: "right" }))).toEqual([0, 1]);
    expect(bm.reduce(p, { type: "move", dir: "left" })).toBe(p);
    const mid = at(bm, { bead: 1 });
    expect(bm.reduce(mid, { type: "move", dir: "up" })).toBe(mid);
    expect(bm.reduce(mid, { type: "move", dir: "down" })).toBe(mid);
  });
});

describe("keys and swipes follow the view", () => {
  // Where the chart's right and down axes point on screen for each view: flip first, then rotate clockwise.
  // Worked out by hand on a screen with y down. Key: `${rotate}/${flip}`.
  const AXES: Record<string, { right: ScreenDir; down: ScreenDir }> = {
    "0/none": { right: "right", down: "down" },
    "0/h": { right: "left", down: "down" },
    "0/v": { right: "right", down: "up" },
    "90/none": { right: "down", down: "left" },
    "90/h": { right: "up", down: "left" },
    "90/v": { right: "down", down: "right" },
    "180/none": { right: "left", down: "up" },
    "180/h": { right: "right", down: "up" },
    "180/v": { right: "left", down: "down" },
    "270/none": { right: "up", down: "right" },
    "270/h": { right: "down", down: "right" },
    "270/v": { right: "up", down: "left" },
  };
  const opposite: Record<ScreenDir, ScreenDir> = { up: "down", down: "up", left: "right", right: "left" };

  // 3 x 3 loom from the top-left: Lines read left to right and advance down. Standing on the middle bead.
  const bm = design("loom", full(3, 3));
  const middle = at(bm, { line: 1, bead: 1 });

  it("covers all twelve rotate and flip combinations", () => {
    expect(Object.keys(AXES)).toHaveLength(ROTATIONS.length * FLIPS.length);
  });

  for (const rotate of ROTATIONS) {
    for (const flip of FLIPS) {
      const axes = AXES[`${rotate}/${flip}`];
      const view = { rotate, flip };
      it(`rotate ${rotate}, flip ${flip}: a direction on screen steps the way it points, Progress staying in chart terms`, () => {
        const p = { ...middle, ...view };
        const press = (dir: ScreenDir) => bm.reduce(p, { type: "move", dir });
        // Toward the chart's right: next bead; its left: previous bead; its down: next Line; its up: previous Line.
        expect(pos(press(axes.right))).toEqual([1, 2]);
        expect(pos(press(opposite[axes.right]))).toEqual([1, 0]);
        expect(pos(press(axes.down))).toEqual([2, 0]);
        expect(pos(press(opposite[axes.down]))).toEqual([0, 0]);
        // The view settings, the corner and the Done lines are not touched by a step.
        expect(press(axes.right)).toMatchObject({ ...view, corner: "top-left", done: "A" });
      });
    }
  }

  it("changing the view never moves the place or the Done lines", () => {
    const marked = run(bm, middle, { type: "setDone", done: true });
    for (const rotate of ROTATIONS)
      for (const flip of FLIPS) {
        const p = bm.reduce(marked, { type: "setView", rotate, flip, autoTurn: true, view: "split" });
        expect(p).toMatchObject({ corner: "top-left", line: 1, bead: 1, done: marked.done });
      }
  });

  it("from a bottom-right start the Lines read right to left and advance up", () => {
    const p = at(bm, { line: 1, bead: 1 }, "bottom-right");
    // Unrotated: chart right is against the reading direction, chart up is the way Lines advance.
    expect(pos(bm.reduce(p, { type: "move", dir: "left" }))).toEqual([1, 2]);
    expect(pos(bm.reduce(p, { type: "move", dir: "right" }))).toEqual([1, 0]);
    expect(pos(bm.reduce(p, { type: "move", dir: "up" }))).toEqual([2, 0]);
    expect(pos(bm.reduce(p, { type: "move", dir: "down" }))).toEqual([0, 0]);
  });

  it("a key at a Line end rolls over like a step", () => {
    const end = at(bm, { line: 0, bead: 2 });
    expect(pos(bm.reduce(end, { type: "move", dir: "right" }))).toEqual([1, 0]);
  });

  describe("auto-turn", () => {
    // 3 columns x 2 rows peyote, top-left: Rows 1-2 read left to right, Row 3 right to left, and so on.
    const peyote = design("peyote", full(3, 2));
    const start = at(peyote, { autoTurn: true });
    const row3 = peyote.reduce(start, { type: "nextLine" });

    it("turns the view half a turn on Lines that run against Line 1", () => {
      expect(peyote.effectiveView(start)).toEqual({ rotate: 0, flip: "none" });
      expect(peyote.effectiveView(row3)).toEqual({ rotate: 180, flip: "none" });
      expect(peyote.effectiveView({ ...row3, rotate: 90 })).toEqual({ rotate: 270, flip: "none" });
      expect(peyote.effectiveView({ ...row3, rotate: 270, flip: "h" })).toEqual({ rotate: 90, flip: "h" });
      expect(peyote.effectiveView({ ...row3, autoTurn: false })).toEqual({ rotate: 0, flip: "none" });
    });

    it("makes the right arrow the next bead on every Line", () => {
      const turned = { ...row3, bead: 0 };
      expect(pos(peyote.reduce(turned, { type: "move", dir: "right" }))).toEqual([1, 1]);
      // Without auto-turn Row 3 reads right to left on screen: left is the next bead, right the previous one.
      const plain = { ...turned, autoTurn: false };
      expect(pos(peyote.reduce(plain, { type: "move", dir: "left" }))).toEqual([1, 1]);
      expect(pos(peyote.reduce({ ...plain, bead: 1 }, { type: "move", dir: "right" }))).toEqual([1, 0]);
    });

    it("loom reads every Line the same way, so auto-turn never turns it", () => {
      const loom = design("loom", full(3, 2));
      const p = loom.reduce(at(loom, { autoTurn: true }), { type: "nextLine" });
      expect(loom.effectiveView(p)).toEqual({ rotate: 0, flip: "none" });
    });
  });
});

describe("Done lines", () => {
  const bm = design("loom", full(2, 8)); // 8 Lines: two characters

  it("are one bit per Line in the mask encoding, as long as the chart", () => {
    expect(bm.initial().done).toBe("AA");
    const p = run(bm, bm.initial(), { type: "setDone", done: true }, { type: "setDone", done: true, line: 6 });
    // Line 0 is bit 0 of character 0 (B = 1); Line 6 is bit 0 of character 1.
    expect(p.done).toBe("BB");
    const all = [0, 1, 2, 3, 4, 5, 6, 7].reduce((q, line) => bm.reduce(q, { type: "setDone", done: true, line }), bm.initial());
    expect(all.done).toBe("_D"); // 63 = "_"; Lines 6 and 7 are bits 0 and 1 = 3 = "D"
  });

  it("match the encoding the rest of the app uses for masks", () => {
    const lines = [1, 5, 6];
    const p = lines.reduce((q, line) => bm.reduce(q, { type: "setDone", done: true, line }), bm.initial());
    const mask = new Uint8Array(8);
    for (const line of lines) mask[line] = 1;
    expect(p.done).toBe(encodeMask(mask));
  });

  it("marks the current Line, and unmarks it again", () => {
    const p = bm.reduce(at(bm, { line: 3, bead: 0 }), { type: "setDone", done: true });
    expect(bm.isDone(p, 3)).toBe(true);
    expect(bm.isDone(p, 2)).toBe(false);
    expect(bm.where(p).lineDone).toBe(true);
    const back = bm.reduce(p, { type: "setDone", done: false });
    expect(back.done).toBe("AA");
  });

  it("changes nothing for a Line that is out of range or already in that state", () => {
    const p = bm.initial();
    expect(bm.reduce(p, { type: "setDone", done: false })).toBe(p);
    expect(bm.reduce(p, { type: "setDone", done: true, line: 8 })).toBe(p);
    expect(bm.reduce(p, { type: "setDone", done: true, line: -1 })).toBe(p);
    expect(bm.reduce(p, { type: "setDone", done: true, line: 1.5 })).toBe(p);
    expect(bm.isDone(p, 8)).toBe(false);
  });

  it("are checked against the chart's length: wrong length, bad character or a bit past the last Line is refused", () => {
    const refused = (done: string) => bm.normalise({ done });
    expect(refused("AA")).toMatchObject({ ok: true });
    expect(refused("A")).toEqual({ ok: false, reason: "done" });
    expect(refused("AAA")).toEqual({ ok: false, reason: "done" });
    expect(refused("A!")).toEqual({ ok: false, reason: "done" });
    expect(refused("A+")).toEqual({ ok: false, reason: "done" });
    // 8 Lines: character 1 holds Lines 6 and 7 (bits 0 and 1); bit 2 (E = 4) is past the last Line.
    expect(refused("AD")).toMatchObject({ ok: true });
    expect(refused("AE")).toEqual({ ok: false, reason: "done" });
    expect(bm.normalise({ done: 5 })).toEqual({ ok: false, reason: "done" });
  });

  it("story 35 (ticket #139): refuse more than 4 000 Lines, and take exactly 4 000", () => {
    const loomLines = (n: number) => {
      const grid = { cols: 1, rows: n, cells: new Int8Array(n) };
      return beadMode(stitchRules({ stitch: "loom", cols: 1, rows: n }), grid);
    };
    const exact = loomLines(MAX_DONE_LINES);
    expect(exact.normalise({})).toMatchObject({ ok: true });
    expect(MAX_DONE_LINES).toBe(4000);
    expect(exact.initial().done).toHaveLength(667);
    expect(isMaskText(exact.initial().done, MAX_DONE_LINES)).toBe(true);
    expect(loomLines(MAX_DONE_LINES + 1).normalise({})).toEqual({ ok: false, reason: "lines" });
    // A text longer than 4 000 Lines can encode is refused before it is read.
    expect(exact.normalise({ done: "A".repeat(668) })).toEqual({ ok: false, reason: "lines" });
    expect(exact.normalise({ done: "A".repeat(666) })).toEqual({ ok: false, reason: "done" });
  });

  it("the tallest peyote the editor allows (1 000 rows) is 1 999 Lines and fits", () => {
    const grid = decodeGrid("0".repeat(2000), 2, 1000, 1) as Grid;
    const tall = beadMode(stitchRules({ stitch: "peyote", cols: 2, rows: 1000 }), grid);
    expect(tall.initial().done).toHaveLength(334);
    expect(tall.normalise({})).toMatchObject({ ok: true });
  });
});

describe("Start corner", () => {
  it("is checked against the corners the stitch allows, with a near miss on each side", () => {
    const even = design("peyote", full(4, 3));
    expect(even.corners).toEqual(["bottom-left", "top-right"]);
    expect(even.normalise({ corner: "top-right" })).toMatchObject({ ok: true });
    expect(even.normalise({ corner: "top-left" })).toEqual({ ok: false, reason: "corner" }); // odd count's corner
    expect(even.normalise({ corner: "bottom-right" })).toEqual({ ok: false, reason: "corner" });
    const odd = design("peyote", full(3, 3));
    expect(odd.normalise({ corner: "top-left" })).toMatchObject({ ok: true });
    expect(odd.normalise({ corner: "bottom-left" })).toEqual({ ok: false, reason: "corner" });
    expect(odd.normalise({ corner: "TOP-LEFT" })).toEqual({ ok: false, reason: "corner" });
    expect(odd.normalise({ corner: 3 })).toEqual({ ok: false, reason: "corner" });
    expect(odd.normalise({ corner: null })).toEqual({ ok: false, reason: "corner" });
  });

  it("defaults to the first allowed corner; stringing allows only top-left", () => {
    expect(design("peyote", full(4, 3)).initial().corner).toBe("bottom-left");
    const strand = design("stringing", ["012"]);
    expect(strand.corners).toEqual(["top-left"]);
    expect(strand.normalise({ corner: "top-right" })).toEqual({ ok: false, reason: "corner" });
  });

  it("changing it resets the place and the Done lines and keeps the view", () => {
    const bm = design("loom", full(3, 3));
    const worked = run(
      bm,
      bm.initial(),
      { type: "nextLine" },
      { type: "setDone", done: true },
      { type: "setView", rotate: 90, flip: "h", autoTurn: true, view: "split" },
    );
    const moved = bm.reduce(worked, { type: "setCorner", corner: "bottom-right" });
    expect(moved).toEqual({
      corner: "bottom-right",
      line: 0,
      bead: 0,
      done: "A",
      rotate: 90,
      flip: "h",
      autoTurn: true,
      view: "split",
    });
  });

  it("an unknown corner, or the corner already set, changes nothing", () => {
    const peyote = design("peyote", full(4, 3));
    const p = run(peyote, peyote.initial(), { type: "nextLine" });
    expect(peyote.reduce(p, { type: "setCorner", corner: "top-left" })).toBe(p);
    expect(peyote.reduce(p, { type: "setCorner", corner: "bottom-left" })).toBe(p);
    expect(peyote.reduce(p, { type: "setCorner", corner: "top-right" }).corner).toBe("top-right");
  });

  it("reset goes back to the first bead and clears the Done lines, keeping corner and view", () => {
    const bm = design("loom", full(3, 3));
    const worked = run(bm, at(bm, { rotate: 180, view: "word" }, "top-right"), { type: "nextLine" }, { type: "setDone", done: true });
    expect(bm.reduce(worked, { type: "reset" })).toEqual({
      corner: "top-right",
      line: 0,
      bead: 0,
      done: "A",
      rotate: 180,
      flip: "none",
      autoTurn: false,
      view: "word",
    });
  });
});

describe("Start method (ticket #146, ADR 0010)", () => {
  // Peyote 4 × 4: "Rows 1–2" reads 7 Lines, the starter strip 8 (Row 1 and Row 2 each on their own).
  const peyote = () => design("peyote", full(4, 4));
  const brick = () => design("brick", full(4, 4));

  it("stories 26 and 34: is absent from today's Progress, so the default start reads and stores as before", () => {
    const bm = peyote();
    expect(bm.initial()).not.toHaveProperty("method");
    expect(ok(bm, { corner: "bottom-left", line: 1, bead: 1 })).not.toHaveProperty("method");
    expect(bm.where(bm.initial()).rows).toEqual([1, 2]);
  });

  it("story 27: is kept in Progress next to the Start corner", () => {
    const bm = peyote();
    const p = bm.reduce(bm.initial(), { type: "setMethod", method: "starter-strip" });
    expect(p).toMatchObject({ corner: "bottom-left", method: "starter-strip" });
    expect(bm.where(p).rows).toEqual([1]);
    expect(bm.where(bm.reduce(p, { type: "nextLine" })).rows).toEqual([2]);
  });

  it("story 28: a different valid method resets the place and the Done lines and keeps the view and the corner", () => {
    const bm = brick();
    const worked = run(
      bm,
      at(bm, {}, "top-right"),
      { type: "nextLine" },
      { type: "nextBead" },
      { type: "setDone", done: true },
      { type: "setView", rotate: 90, flip: "h", autoTurn: true, view: "split" },
    );
    expect(worked.done).not.toBe("A");
    expect(bm.reduce(worked, { type: "setMethod", method: "two-row" })).toEqual({
      corner: "top-right",
      method: "two-row",
      line: 0,
      bead: 0,
      done: "A",
      rotate: 90,
      flip: "h",
      autoTurn: true,
      view: "split",
    });
  });

  it("the method already set changes nothing, and neither does the default named when none is stored", () => {
    const bm = peyote();
    const p = run(bm, bm.initial(), { type: "nextLine" });
    expect(bm.reduce(p, { type: "setMethod", method: "rows-1-2" })).toBe(p); // default, none stored
    const strip = bm.reduce(p, { type: "setMethod", method: "starter-strip" });
    const moved = run(bm, strip, { type: "nextLine" });
    expect(bm.reduce(moved, { type: "setMethod", method: "starter-strip" })).toBe(moved);
  });

  it("a method the stitch does not have or does not know changes nothing", () => {
    const bm = peyote();
    const p = run(bm, bm.initial(), { type: "nextLine" });
    expect(bm.reduce(p, { type: "setMethod", method: "ladder" })).toBe(p); // brick's
    expect(bm.reduce(p, { type: "setMethod", method: "starter" as never })).toBe(p);
    const loom = design("loom", full(3, 3));
    const q = run(loom, loom.initial(), { type: "nextLine" });
    expect(loom.reduce(q, { type: "setMethod", method: "starter-strip" })).toBe(q);
  });

  it("a corner change and a reset keep the method", () => {
    const bm = peyote();
    const strip = bm.reduce(bm.initial(), { type: "setMethod", method: "starter-strip" });
    expect(bm.reduce(strip, { type: "setCorner", corner: "top-right" })).toMatchObject({ corner: "top-right", method: "starter-strip" });
    expect(bm.reduce(run(bm, strip, { type: "nextLine" }), { type: "reset" })).toMatchObject({ method: "starter-strip", line: 0 });
  });

  it("steps through the Lines of the method it is set to", () => {
    const bm = peyote();
    const strip = bm.reduce(bm.initial(), { type: "setMethod", method: "starter-strip" });
    const rowsSeen: number[][] = [];
    let p = strip;
    for (let i = 0; i < 3; i++) {
      rowsSeen.push([...bm.where(p).rows]);
      p = bm.reduce(p, { type: "nextLine" });
    }
    expect(rowsSeen).toEqual([[1], [2], [3]]);
  });

  describe("normalising", () => {
    it("keeps a method the stitch has, with a near miss on each side", () => {
      const bm = peyote();
      expect(ok(bm, { method: "starter-strip" })).toMatchObject({ method: "starter-strip" });
      expect(ok(bm, { method: "rows-1-2" })).toMatchObject({ method: "rows-1-2" });
      expect(bm.normalise({ method: "ladder" })).toEqual({ ok: false, reason: "method" }); // brick's
      expect(bm.normalise({ method: "Starter-Strip" })).toEqual({ ok: false, reason: "method" });
      expect(bm.normalise({ method: "starter-strip " })).toEqual({ ok: false, reason: "method" });
      expect(bm.normalise({ method: 3 })).toEqual({ ok: false, reason: "method" });
      expect(bm.normalise({ method: null })).toEqual({ ok: false, reason: "method" });
      expect(brickOk({ method: "two-row" })).toMatchObject({ method: "two-row" });
    });

    function brickOk(raw: unknown) {
      return ok(brick(), raw);
    }

    it("refuses any method on a stitch that has none", () => {
      expect(design("loom", full(3, 3)).normalise({ method: "starter-strip" })).toEqual({ ok: false, reason: "method" });
      expect(design("stringing", ["012"]).normalise({ method: "ladder" })).toEqual({ ok: false, reason: "method" });
    });

    it("checks the Done lines against the Lines of the method: the starter strip has one more", () => {
      const bm = peyote(); // 4 × 4: 7 Lines with "Rows 1–2", 8 with the strip; "AC" marks Line 8 (index 7) done
      expect(bm.normalise({ done: "AC" })).toEqual({ ok: false, reason: "done" });
      expect(bm.normalise({ method: "rows-1-2", done: "AC" })).toEqual({ ok: false, reason: "done" });
      expect(ok(bm, { method: "starter-strip", done: "AC" })).toMatchObject({ method: "starter-strip", done: "AC" });
    });

    it("returns the same Progress for one that carries a method", () => {
      const bm = peyote();
      const p = run(
        bm,
        bm.reduce(bm.initial(), { type: "setMethod", method: "starter-strip" }),
        { type: "nextLine" },
        { type: "setDone", done: true },
      );
      expect(ok(bm, p)).toEqual(p);
    });
  });
});

describe("normalising stored Progress", () => {
  // Line 0: cells 0, 1; Line 1: empty; Line 2: cell 8; Line 3: empty.
  const bm = design("loom", ["01..", "....", "2...", "...."]);

  it("keeps a place that is on a bead", () => {
    expect(pos(ok(bm, { line: 0, bead: 1 }))).toEqual([0, 1]);
  });

  it("clamps the Bead step to the Line and the Line to the chart", () => {
    expect(pos(ok(bm, { line: 0, bead: 9 }))).toEqual([0, 1]);
    expect(pos(ok(bm, { line: 0, bead: -3 }))).toEqual([0, 0]);
    expect(pos(ok(bm, { line: 99, bead: 0 }))).toEqual([2, 0]);
    expect(pos(ok(bm, { line: -5, bead: 1 }))).toEqual([0, 1]);
  });

  it("moves a place on a Line that has no beads to the next Line with beads, else back to the last one", () => {
    expect(pos(ok(bm, { line: 1, bead: 4 }))).toEqual([2, 0]);
    expect(pos(ok(bm, { line: 3, bead: 0 }))).toEqual([2, 0]);
  });

  it("treats numbers that are not whole as the nearest whole number toward zero, and junk as 0", () => {
    expect(pos(ok(bm, { line: 0.9, bead: 1.9 }))).toEqual([0, 1]);
    expect(pos(ok(bm, { line: "2", bead: Number.NaN }))).toEqual([0, 0]);
    expect(pos(ok(bm, { line: Number.POSITIVE_INFINITY, bead: 0 }))).toEqual([0, 0]);
  });

  it("gives a view setting that is not a known value its default, and keeps the known ones", () => {
    expect(ok(bm, { rotate: 45, flip: "x", autoTurn: "yes", view: "list" })).toMatchObject({
      rotate: 0,
      flip: "none",
      autoTurn: false,
      view: "chart",
    });
    expect(ok(bm, { rotate: 270, flip: "v", autoTurn: true, view: "word" })).toMatchObject({
      rotate: 270,
      flip: "v",
      autoTurn: true,
      view: "word",
    });
  });

  it("returns the same Progress for one it already produced", () => {
    const p = run(bm, bm.initial(), { type: "nextBead" }, { type: "setDone", done: true }, { type: "setView", rotate: 90 });
    expect(ok(bm, p)).toEqual(p);
  });

  it("is checked against the grid as it is now: erased cells move the place", () => {
    const before = design("loom", full(3, 3));
    const stored = ok(before, { line: 1, bead: 2, done: "B" });
    const after = design("loom", ["000", "...", "000"]);
    expect(pos(ok(after, stored))).toEqual([2, 0]);
    expect(ok(after, stored).done).toBe("B");
  });
});

describe("setView", () => {
  const bm = design("loom", full(3, 3));

  it("changes only what it names, and returns the same Progress when nothing changes", () => {
    const p = bm.initial();
    expect(bm.reduce(p, { type: "setView", rotate: 90 })).toEqual({ ...p, rotate: 90 });
    expect(bm.reduce(p, { type: "setView", view: "split" })).toEqual({ ...p, view: "split" });
    expect(bm.reduce(p, { type: "setView" })).toBe(p);
    expect(bm.reduce(p, { type: "setView", rotate: 0, flip: "none", autoTurn: false, view: "chart" })).toBe(p);
  });

  it("ignores a value that is not a known one", () => {
    const p = bm.initial();
    expect(bm.reduce(p, { type: "setView", rotate: 45 as never, flip: "x" as never, view: "list" as never })).toBe(p);
  });
});

describe("2- and 3-drop designs step one bead at a time (ticket #144, ADR 0010)", () => {
  /** A full peyote design of `drop`. */
  function dropDesign(cols: number, rows: number, drop: number): BeadMode {
    const grid = decodeGrid("0".repeat(cols * rows), cols, rows, 10);
    if (!grid) throw new Error("bad grid");
    return beadMode(stitchRules({ stitch: "peyote", cols, rows, drop }), grid);
  }

  /** The cell under the place after each step from the first bead to the last, as [line, bead, cell]. */
  function walk(bm: BeadMode, corner: Corner) {
    let p = bm.reduce(bm.initial(), { type: "setCorner", corner });
    const out = [[p.line, p.bead, bm.where(p).cell]];
    for (;;) {
      const next = bm.reduce(p, { type: "nextBead" });
      if (next === p) return out;
      p = next;
      out.push([p.line, p.bead, bm.where(p).cell]);
    }
  }

  it("2-drop, 4 × 3, bottom-left: every step is one bead, through the split rows", () => {
    // Rows 1-2 is the bottom grid row (8-11); then rows 3, 4, 5 and 6 each hold one Stitch group per pass: 7 6 | 4 5 | 3 2 | 0 1.
    const cells = walk(dropDesign(4, 3, 2), "bottom-left");
    expect(cells.map((c) => c[2])).toEqual([8, 9, 10, 11, 7, 6, 4, 5, 3, 2, 0, 1]);
    expect(cells.map((c) => [c[0], c[1]])).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
      [3, 0],
      [3, 1],
      [4, 0],
      [4, 1],
    ]);
  });

  it("3-drop, 6 × 2, bottom-left: every step is one bead, through the split rows", () => {
    // Rows 1-2 is the bottom grid row (6-11); then 5 4 3 (the odd Stitch group of the top row) and 0 1 2.
    const cells = walk(dropDesign(6, 2, 3), "bottom-left");
    expect(cells.map((c) => c[2])).toEqual([6, 7, 8, 9, 10, 11, 5, 4, 3, 0, 1, 2]);
  });

  it("3-drop, 9 × 2 (an odd number of Stitch groups), top-left: every bead once, one per step, back again", () => {
    const bm = dropDesign(9, 2, 3);
    const forward = walk(bm, "top-left").map((c) => c[2]);
    expect(forward).toHaveLength(18);
    expect(new Set(forward).size, "every bead once").toBe(18);
    let p = run(
      bm,
      bm.reduce(bm.initial(), { type: "setCorner", corner: "top-left" }),
      ...forward.slice(1).map(() => ({ type: "nextBead" }) as const),
    );
    const back = [bm.where(p).cell];
    for (let i = 1; i < forward.length; i++) {
      p = bm.reduce(p, { type: "prevBead" });
      back.push(bm.where(p).cell);
    }
    expect(back).toEqual([...forward].reverse());
  });

  it("a 2-drop Design's Progress keeps the keys it always had and normalises to itself", () => {
    const bm = dropDesign(4, 3, 2);
    const p = run(bm, bm.initial(), { type: "nextBead" }, { type: "nextLine" }, { type: "setDone", done: true });
    expect(Object.keys(p).sort()).toEqual(["autoTurn", "bead", "corner", "done", "flip", "line", "rotate", "view"]);
    expect(ok(bm, JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it("Progress stored before the Drop count existed opens as it was saved", () => {
    // A 1-drop peyote 4 × 3 and the Progress its Bead Mode saved: line 2 (rows [4]), third bead.
    const bm = dropDesign(4, 3, 1);
    const stored = { corner: "bottom-left", line: 2, bead: 1, done: "B", rotate: 90, flip: "h", autoTurn: true, view: "split" };
    expect(ok(bm, stored)).toEqual(stored);
    expect(bm.where(ok(bm, stored))).toMatchObject({ rows: [4], beadNumber: 2, lineDone: false });
  });
});

// ─── Brick Fringe (spec #137 ticket #147, claim D14) ───────────────────────────────────────────────
// A brick design from a picture whose last `fringeRows` rows are the Fringe. Cell i: column i % cols, grid row ⌊i / cols⌋.
function fringeDesign(picture: string[], fringeRows: number, drop = 1): BeadMode {
  const cols = picture[0].length;
  const grid = decodeGrid(picture.join(""), cols, picture.length, 10);
  if (!grid) throw new Error("bad picture");
  return beadMode(stitchRules({ stitch: "brick", cols, rows: picture.length, drop, fringeRows }), grid);
}
/** Cells of the beads stepped over, in order, from the start of the top-left corner (a brick's default is bottom-left) to the end. */
function walk(bm: BeadMode, from: Progress = at(bm, {}, "top-left")): number[] {
  const cells = [bm.where(from).cell];
  let p = from;
  for (let guard = 0; guard < 500; guard++) {
    const next = bm.reduce(p, { type: "nextBead" });
    if (pos(next).join() === pos(p).join()) break;
    p = next;
    cells.push(bm.where(p).cell);
  }
  return cells;
}

describe("decision D14: Bead Mode walks the Fringe strand by strand, after the body", () => {
  // 4 × 5, 2 Fringe rows: body rows 0-2 (cells 0-11), Fringe rows 3-4 (cells 12-19), one strand per column.
  const full4x5 = full(4, 5);

  it("from top-left one nextBead at a time: the body rows, then strand 1 top to bottom (12, 16), strand 2 (13, 17), and so on", () => {
    const bm = fringeDesign(full4x5, 2);
    expect(walk(bm)).toEqual([0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 12, 16, 13, 17, 14, 18, 15, 19]);
  });

  it("from top-right the strands start at the right: 15, 19, then 14, 18, ...", () => {
    const bm = fringeDesign(full4x5, 2);
    const start = at(bm, {}, "top-right");
    expect(walk(bm, start).slice(-8)).toEqual([15, 19, 14, 18, 13, 17, 12, 16]);
  });

  it("a Fringe strand is one Line: where() says so (no rows, running down), with its beads counted", () => {
    const bm = fringeDesign(full4x5, 2);
    const p = at(bm, { line: 4, bead: 1 });
    expect(bm.where(p)).toMatchObject({ cell: 17, rows: [], dir: "down", beadNumber: 2, beadCount: 2 });
    // near miss: the last body line is a row, read across
    expect(bm.where(at(bm, { line: 2, bead: 0 }))).toMatchObject({ cell: 0, rows: [3], dir: "ltr", beadCount: 4 });
  });

  it("nextLine and prevLine go from strand to strand, and from the last body Line to strand 1", () => {
    const bm = fringeDesign(full4x5, 2);
    const lastBody = at(bm, { line: 2, bead: 2 });
    expect(pos(run(bm, lastBody, { type: "nextLine" }))).toEqual([3, 0]);
    expect(pos(run(bm, lastBody, { type: "nextLine" }, { type: "nextLine" }))).toEqual([4, 0]);
    expect(pos(run(bm, at(bm, { line: 3, bead: 1 }), { type: "prevLine" }))).toEqual([2, 0]);
    // the last strand is the end
    expect(pos(run(bm, at(bm, { line: 6, bead: 0 }), { type: "nextLine" }))).toEqual([6, 0]);
  });

  it("an empty cell ends a strand early: a strand that is shorter has fewer beads, and one that starts with a gap is skipped", () => {
    // 2 Fringe rows. c0: bead then gap (1 bead); c1: two beads; c2: gap then a bead (none read); c3: two beads
    const bm = fringeDesign(["0000", "0000", "0000", "00.0", ".000"], 2);
    expect(walk(bm)).toEqual([0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 12, 13, 17, 15, 19]);
    expect(bm.where(at(bm, { line: 3, bead: 0 }))).toMatchObject({ cell: 12, beadCount: 1 });
  });

  it("the beads below a gap are never stepped to, and every step is one bead", () => {
    // 3 Fringe rows under a body of 2: c1 has a gap in its second Fringe row, so its third bead (cell 17) is not read
    const bm = fringeDesign(["0000", "0000", "0000", "0.00", "0000"], 3);
    expect(walk(bm)).toEqual([0, 1, 2, 3, 7, 6, 5, 4, 8, 12, 16, 9, 10, 14, 18, 11, 15, 19]);
    expect(walk(bm)).not.toContain(17);
  });

  it("near miss: an empty cell in a body row still just skips that cell (the Line goes on)", () => {
    const bm = fringeDesign(["0.00", "0000", "0000", "0000", "0000"], 2);
    expect(walk(bm).slice(0, 5)).toEqual([0, 2, 3, 7, 6]);
  });

  it("Done lines mark strands one by one (each strand has its own bit), and a design of 150 strands stays within the Done lines cap", () => {
    const bm = fringeDesign(full4x5, 2);
    let p = at(bm, { line: 4, bead: 0 });
    p = run(bm, p, { type: "setDone", done: true });
    expect([0, 1, 2, 3, 4, 5, 6].map((line) => bm.isDone(p, line))).toEqual([false, false, false, false, true, false, false]);
    // 150 strands + a body of 1 row = 151 Lines, far below MAX_DONE_LINES
    const wide = fringeDesign(["0".repeat(150), "0".repeat(150), "0".repeat(150)], 2);
    const r = wide.normalise({ corner: "top-left", line: 150, bead: 1, done: "A".repeat(26) });
    expect(r.ok).toBe(true);
    expect(MAX_DONE_LINES).toBeGreaterThan(151);
  });

  it("the Start method works with Fringe: a two-row start pairs body rows 1 and 2, then strands follow (3 Lines fewer)", () => {
    const bm = fringeDesign(full4x5, 2);
    const p = run(bm, at(bm, {}, "top-left"), { type: "setMethod", method: "two-row" });
    expect(p.method).toBe("two-row");
    expect(walk(bm, p).slice(0, 8)).toEqual([0, 4, 1, 5, 2, 6, 3, 7]);
    // 1 pair + 1 row + 4 strands = 6 Lines: line index 5 is the last strand (cells 15, 19)
    expect(bm.where(at(bm, { method: "two-row", line: 5, bead: 1 }))).toMatchObject({ cell: 19, rows: [], dir: "down", beadCount: 2 });
  });

  it("2- and 3-drop Fringe: one strand per bead, each one Line", () => {
    const bm = fringeDesign(["000000", "000000", "000000", "000000"], 2, 3);
    expect(walk(bm).slice(-12)).toEqual([12, 18, 13, 19, 14, 20, 15, 21, 16, 22, 17, 23]);
  });
});

describe("decision D14: auto-turn is off on Fringe strands", () => {
  const bm = fringeDesign(full(4, 5), 2);

  it("on a body row that reads against the first Line, auto-turn adds the half turn, as ever", () => {
    const p = at(bm, { autoTurn: true, rotate: 0, line: 1, bead: 0 });
    expect(bm.effectiveView(p)).toEqual({ rotate: 180, flip: "none" });
  });

  it("on a strand the view is the one the user set: no half turn, whatever the rotation", () => {
    for (const rotate of ROTATIONS) {
      const p = at(bm, { autoTurn: true, rotate, line: 4, bead: 0 });
      expect(bm.effectiveView(p), `rotate ${rotate}`).toEqual({ rotate, flip: "none" });
    }
  });

  it("near miss: a body row that reads the first Line's way is not turned either, before or after the strands", () => {
    expect(bm.effectiveView(at(bm, { autoTurn: true, line: 2, bead: 0 }))).toEqual({ rotate: 0, flip: "none" });
  });
});

describe("decision D14: keys on a Fringe strand", () => {
  const bm = fringeDesign(full(4, 5), 2);
  const onStrand = (over: Partial<Progress> = {}, corner?: Corner) => at(bm, { line: 4, bead: 0, ...over }, corner);

  it("down is the next bead and up the previous one, as the strand runs down the screen", () => {
    expect(pos(run(bm, onStrand(), { type: "move", dir: "down" }))).toEqual([4, 1]);
    expect(pos(run(bm, onStrand({ bead: 1 }), { type: "move", dir: "up" }))).toEqual([4, 0]);
  });

  it("right is the next strand and left the previous one from a left corner, and the other way from a right corner", () => {
    expect(pos(run(bm, onStrand(), { type: "move", dir: "right" }))).toEqual([5, 0]);
    expect(pos(run(bm, onStrand(), { type: "move", dir: "left" }))).toEqual([3, 0]);
    const right = onStrand({}, "top-right");
    expect(pos(run(bm, right, { type: "move", dir: "left" }))).toEqual([5, 0]);
    expect(pos(run(bm, right, { type: "move", dir: "right" }))).toEqual([3, 0]);
  });

  it("the view maps the keys first: rotated a quarter turn, the screen's right is down the chart", () => {
    // rotate 90 clockwise: chart down appears as screen left, so the screen key left is the next bead
    expect(pos(run(bm, onStrand({ rotate: 90 }), { type: "move", dir: "left" }))).toEqual([4, 1]);
  });

  it("near miss: on a body row the keys are what they were (right is the next bead of a left-to-right Line, up the next row from a bottom corner)", () => {
    expect(pos(run(bm, at(bm, { line: 0, bead: 0 }), { type: "move", dir: "right" }))).toEqual([0, 1]);
    expect(pos(run(bm, at(bm, { line: 0, bead: 0 }), { type: "move", dir: "up" }))).toEqual([1, 0]);
  });
});
