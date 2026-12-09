/**
 * The resize dialog's rules for a multi-drop peyote Design (spec #137, ticket #141; ADR 0010 "How does resize work?").
 * Pure module `app/lib/designer/resize.ts`: which step each edge moves in, and why a resize is refused.
 */
import { describe, expect, it } from "vitest";
import { checkFringeLength, checkResize, resizeEdges, resizeStep, snapCount } from "~/lib/designer/resize";

describe("decision D11: the step of each edge", () => {
  it("peyote 1-drop: the left edge in pairs, every other edge one at a time (as before)", () => {
    expect(resizeStep("peyote", 1, "left")).toBe(2);
    for (const edge of ["right", "top", "bottom"] as const) expect(resizeStep("peyote", 1, edge), edge).toBe(1);
  });

  it("peyote 2-drop: left 4 (2 × Drop count), right 2, top and bottom 1", () => {
    expect(resizeStep("peyote", 2, "left")).toBe(4);
    expect(resizeStep("peyote", 2, "right")).toBe(2);
    expect(resizeStep("peyote", 2, "top")).toBe(1);
    expect(resizeStep("peyote", 2, "bottom")).toBe(1);
  });

  it("peyote 3-drop: left 6, right 3", () => {
    expect(resizeStep("peyote", 3, "left")).toBe(6);
    expect(resizeStep("peyote", 3, "right")).toBe(3);
  });

  it("brick and loom keep today's steps (brick top in pairs; loom, stringing one)", () => {
    expect(resizeStep("brick", 1, "top")).toBe(2);
    expect(resizeStep("brick", 1, "left")).toBe(1);
    expect(resizeStep("loom", 1, "left")).toBe(1);
    expect(resizeStep("stringing", 1, "top")).toBe(1);
  });

  it("loom and stringing never take a Drop count", () => {
    expect(resizeStep("loom", 3, "left")).toBe(1);
  });
});

describe("snapCount: the count a stepper lands on", () => {
  it("rounds to a multiple of the step in the direction of the click, and never goes under one step", () => {
    expect(snapCount(3, 2, 1)).toBe(4);
    expect(snapCount(3, 2, -1)).toBe(2);
    expect(snapCount(4, 2, 1)).toBe(6);
    expect(snapCount(4, 2, -1)).toBe(2);
    expect(snapCount(2, 2, -1)).toBe(2);
    expect(snapCount(5, 4, 1)).toBe(8);
    expect(snapCount(5, 4, -1)).toBe(4);
    expect(snapCount(8, 4, -1)).toBe(4);
    expect(snapCount(1, 6, 1)).toBe(6);
    expect(snapCount(6, 6, 1)).toBe(12);
  });

  it("a step of 1 moves by one", () => {
    expect(snapCount(5, 1, 1)).toBe(6);
    expect(snapCount(5, 1, -1)).toBe(4);
    expect(snapCount(1, 1, -1)).toBe(1);
  });
});

describe("checkResize: why a resize is refused", () => {
  const check = (
    stitch: "peyote" | "brick" | "loom",
    drop: number,
    cols: number,
    rows: number,
    count: string,
    edge: "left" | "right" | "top" | "bottom",
    change: "add" | "remove",
  ) => checkResize({ stitch, drop, cols, rows, countText: count, edge, change });

  it("2-drop 8 × 4: add 4 on the left is fine, new size 12; add 2 or 1 on the left is refused as a step (near miss)", () => {
    expect(check("peyote", 2, 8, 4, "4", "left", "add")).toMatchObject({ problem: null, next: { cols: 12, rows: 4 } });
    for (const n of ["2", "1", "3", "6"]) expect(check("peyote", 2, 8, 4, n, "left", "add").problem, n).toBe("pairs");
  });

  it("2-drop 8 × 4: the right edge takes 2 and 4, refuses 1 and 3", () => {
    for (const n of ["2", "4", "6"]) expect(check("peyote", 2, 8, 4, n, "right", "add").problem, n).toBeNull();
    for (const n of ["1", "3"]) expect(check("peyote", 2, 8, 4, n, "right", "add").problem, n).toBe("pairs");
  });

  it("removing leaves fewer than two Stitch groups: tooSmall; exactly two groups is fine", () => {
    expect(check("peyote", 2, 8, 4, "4", "right", "remove")).toMatchObject({ problem: null, next: { cols: 4 } });
    expect(check("peyote", 2, 8, 4, "6", "right", "remove").problem).toBe("tooSmall");
    expect(check("peyote", 3, 9, 4, "3", "right", "remove")).toMatchObject({ problem: null, next: { cols: 6 } });
    expect(check("peyote", 3, 9, 4, "6", "right", "remove").problem).toBe("tooSmall");
  });

  it("a count that is not a whole number of 1 or more is `count`", () => {
    for (const n of ["", "0", "-2", "1.5", "abc"]) expect(check("peyote", 2, 8, 4, n, "left", "add").problem, n).toBe("count");
  });

  it("the top and the bottom take any count; the 150-column limit is `tooBig`", () => {
    expect(check("peyote", 2, 8, 4, "1", "top", "add")).toMatchObject({ problem: null, next: { cols: 8, rows: 5 } });
    expect(check("peyote", 2, 8, 4, "3", "bottom", "remove")).toMatchObject({ problem: null, next: { cols: 8, rows: 1 } });
    expect(check("peyote", 2, 148, 4, "4", "right", "add").problem).toBe("tooBig");
    expect(check("peyote", 2, 148, 4, "2", "right", "add").problem).toBeNull(); // near miss: exactly 150
  });

  it("1-drop peyote and brick answer as before", () => {
    expect(check("peyote", 1, 6, 4, "1", "left", "add").problem).toBe("pairs");
    expect(check("peyote", 1, 6, 4, "2", "left", "add").problem).toBeNull();
    expect(check("peyote", 1, 6, 4, "1", "right", "add").problem).toBeNull();
    expect(check("brick", 1, 6, 4, "1", "top", "add").problem).toBe("pairs");
    expect(check("brick", 1, 6, 4, "1", "left", "add").problem).toBeNull();
  });

  it("resizeEdges puts the count on one edge, positive to add and negative to remove", () => {
    expect(resizeEdges("left", "add", 4)).toEqual({ top: 0, bottom: 0, left: 4, right: 0 });
    expect(resizeEdges("right", "remove", 2)).toEqual({ top: 0, bottom: 0, left: 0, right: -2 });
  });
});

// Spec #137, ticket #142 (D12; ADR 0010 "How does resize work?", accepted by the user 2026-12-09): a brick Design's
// left and right edges move in steps of the Drop count, its top edge in pairs of rows (a brick row is one bead tall at
// any Drop count), its bottom edge by one.
describe("decision D12: the step of each edge of a brick design", () => {
  it("2-drop: left and right 2, top 2 (pairs of rows), bottom 1", () => {
    expect(resizeStep("brick", 2, "left")).toBe(2);
    expect(resizeStep("brick", 2, "right")).toBe(2);
    expect(resizeStep("brick", 2, "top")).toBe(2);
    expect(resizeStep("brick", 2, "bottom")).toBe(1);
  });

  it("3-drop: left and right 3, top 2, bottom 1", () => {
    expect(resizeStep("brick", 3, "left")).toBe(3);
    expect(resizeStep("brick", 3, "right")).toBe(3);
    expect(resizeStep("brick", 3, "top")).toBe(2);
    expect(resizeStep("brick", 3, "bottom")).toBe(1);
  });

  const check = (
    drop: number,
    cols: number,
    rows: number,
    count: string,
    edge: "left" | "right" | "top" | "bottom",
    change: "add" | "remove",
  ) => checkResize({ stitch: "brick", drop, cols, rows, countText: count, edge, change });

  it("3-drop 9 × 4: the left and right edges take 3 and 6; near miss: 1, 2 and 4 are refused as a step", () => {
    for (const edge of ["left", "right"] as const) {
      expect(check(3, 9, 4, "3", edge, "add")).toMatchObject({ problem: null, next: { cols: 12, rows: 4 } });
      expect(check(3, 9, 4, "6", edge, "add").problem, edge).toBeNull();
      for (const n of ["1", "2", "4"]) expect(check(3, 9, 4, n, edge, "add").problem, `${edge} ${n}`).toBe("pairs");
    }
  });

  it("the top edge takes pairs of rows at every Drop count; one row is refused; the bottom takes any number", () => {
    for (const drop of [1, 2, 3]) {
      expect(check(drop, 6, 4, "2", "top", "add"), `${drop}-drop`).toMatchObject({ problem: null, next: { cols: 6, rows: 6 } });
      expect(check(drop, 6, 4, "1", "top", "add").problem, `${drop}-drop top 1`).toBe("pairs");
      expect(check(drop, 6, 4, "3", "bottom", "add"), `${drop}-drop bottom`).toMatchObject({ problem: null, next: { cols: 6, rows: 7 } });
    }
  });

  it("removing leaves fewer than two Stitch groups: tooSmall; exactly two groups is fine", () => {
    expect(check(2, 8, 4, "4", "right", "remove")).toMatchObject({ problem: null, next: { cols: 4 } });
    expect(check(2, 8, 4, "6", "left", "remove").problem).toBe("tooSmall");
    expect(check(3, 9, 4, "3", "left", "remove")).toMatchObject({ problem: null, next: { cols: 6 } });
    expect(check(3, 9, 4, "6", "left", "remove").problem).toBe("tooSmall");
  });

  it("the 150-column limit is `tooBig`; near miss: exactly 150 is fine", () => {
    expect(check(3, 147, 4, "6", "right", "add").problem).toBe("tooBig");
    expect(check(3, 147, 4, "3", "right", "add").problem).toBeNull();
  });

  it("the steppers snap to the Drop count: 4 → 6 up and 4 → 3 down for a 3-drop edge", () => {
    expect(snapCount(4, resizeStep("brick", 3, "left"), 1)).toBe(6);
    expect(snapCount(4, resizeStep("brick", 3, "left"), -1)).toBe(3);
  });
});

// Ticket #148, ADR 0010: a brick design with Fringe. The bottom edge moves the Fringe length, and no resize may leave no
// body row. The dialog shows the new size from what `next` says.
describe("checkResize: a brick design with Fringe", () => {
  // 6 columns, 8 rows of which 3 are Fringe: a body of 5.
  const check = (count: string, edge: "left" | "right" | "top" | "bottom", change: "add" | "remove", fringeRows = 3, rows = 8) =>
    checkResize({ stitch: "brick", drop: 1, cols: 6, rows, fringeRows, countText: count, edge, change });

  it("rows added at the bottom lengthen the Fringe: the new size says so", () => {
    expect(check("2", "bottom", "add")).toMatchObject({ problem: null, next: { cols: 6, rows: 10, fringeRows: 5 } });
  });

  it("rows removed at the bottom shorten it, never below 0", () => {
    expect(check("2", "bottom", "remove")).toMatchObject({ problem: null, next: { rows: 6, fringeRows: 1 } });
    expect(check("4", "bottom", "remove")).toMatchObject({ problem: null, next: { rows: 4, fringeRows: 0 } });
  });

  it("the top edge keeps the Fringe length, in pairs", () => {
    expect(check("2", "top", "add")).toMatchObject({ problem: null, next: { rows: 10, fringeRows: 3 } });
    expect(check("1", "top", "add").problem).toBe("pairs");
  });

  it("a cut that would leave no body row is `noBody`, not a step problem; one row of body left is fine (near miss)", () => {
    // body of 5: the top edge may take 4 (two pairs), not 6
    expect(check("4", "top", "remove")).toMatchObject({ problem: null, next: { rows: 4, fringeRows: 3 } });
    expect(check("6", "top", "remove").problem).toBe("noBody");
    // body of 1 and Fringe of 3: removing 2 at the top leaves no body row
    expect(check("2", "top", "remove", 3, 4).problem).toBe("noBody");
  });

  it("a design with no Fringe answers as before, and its `next` carries no Fringe", () => {
    expect(check("2", "bottom", "add", 0)).toMatchObject({ problem: null, next: { rows: 10, fringeRows: 0 } });
    expect(check("8", "bottom", "remove", 0).problem).toBe("tooSmall");
  });

  it("peyote and loom carry no Fringe through a resize (near miss)", () => {
    const peyote = checkResize({
      stitch: "peyote",
      drop: 1,
      cols: 6,
      rows: 8,
      fringeRows: 3,
      countText: "2",
      edge: "bottom",
      change: "add",
    });

    expect(peyote).toMatchObject({ problem: null, next: { rows: 10, fringeRows: 0 } });
  });
});

describe("checkFringeLength: the Fringe length the control is given", () => {
  // 6 columns, 8 rows of which 3 are Fringe
  const check = (countText: string, over: Partial<Parameters<typeof checkFringeLength>[0]> = {}) =>
    checkFringeLength({ cols: 6, rows: 8, fringeRows: 3, countText, ...over });

  it("a whole number from 0: the new rows are the body plus the length", () => {
    expect(check("5")).toEqual({ next: { rows: 10, fringeRows: 5 }, problem: null });
    expect(check("0")).toEqual({ next: { rows: 5, fringeRows: 0 }, problem: null });
    expect(check("3")).toEqual({ next: { rows: 8, fringeRows: 3 }, problem: null });
  });

  it("text that is not a whole number of 0 or more is `count`", () => {
    for (const text of ["", "-1", "1.5", "abc", " ", "1e2"]) expect(check(text).problem, text).toBe("count");
  });

  it("the cell limit is `tooBig`; one row under it is fine (near miss)", () => {
    // 150 columns, 100 body rows: 200 rows is the limit
    const big = { cols: 150, rows: 100, fringeRows: 0 };
    expect(check("101", big).problem).toBe("tooBig");
    expect(check("100", big)).toMatchObject({ problem: null, next: { rows: 200 } });
  });
});
