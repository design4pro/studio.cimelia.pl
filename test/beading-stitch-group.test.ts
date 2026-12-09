/**
 * The Stitch group of a bead (spec #137, ticket #144; ADR 0010; glossary "Stitch group"). Pure module
 * `~/lib/beading/stitches`, written red first.
 *
 * A Stitch group is `drop` neighbouring beads of one grid row, group g = ⌊column ÷ drop⌋. Bead Mode steps one bead at a
 * time, so the chart asks which beads belong to the group of the current bead, to mark them. Cell i: column
 * c = i % cols, grid row k = ⌊i / cols⌋. Expected values are literals worked out by hand.
 */
import { describe, expect, it } from "vitest";
import { beadMode } from "~/lib/beading/bead-mode";
import { createGrid } from "~/lib/beading/grid";
import { stitchGroup, stitchRules } from "~/lib/beading/stitches";

const group = (input: Parameters<typeof stitchGroup>[0], cell: number) => [...stitchGroup(input, cell)];

describe("Stitch group of a bead", () => {
  it("2-drop peyote, 6 columns: a bead's group is the pair it sits in, on its own row", () => {
    const input = { stitch: "peyote", cols: 6, rows: 3, drop: 2 } as const;
    expect(group(input, 0)).toEqual([0, 1]);
    expect(group(input, 1)).toEqual([0, 1]);
    // Row 1 starts at cell 6: its groups are (6, 7), (8, 9) and (10, 11).
    expect(group(input, 9)).toEqual([8, 9]);
    expect(group(input, 10)).toEqual([10, 11]);
    // The last row.
    expect(group(input, 17)).toEqual([16, 17]);
  });

  it("3-drop peyote, 6 columns: a bead's group is the three it sits in", () => {
    const input = { stitch: "peyote", cols: 6, rows: 2, drop: 3 } as const;
    expect(group(input, 2)).toEqual([0, 1, 2]);
    expect(group(input, 3)).toEqual([3, 4, 5]);
    expect(group(input, 7)).toEqual([6, 7, 8]);
    expect(group(input, 11)).toEqual([9, 10, 11]);
  });

  it("near miss: the bead beside a group, the bead above it and the bead below it are not in it", () => {
    const g = group({ stitch: "peyote", cols: 6, rows: 3, drop: 2 }, 8);
    expect(g).toEqual([8, 9]);
    expect(g).not.toContain(7); // the left neighbour, the last bead of the group before
    expect(g).not.toContain(10); // the right neighbour, the first bead of the group after
    expect(g).not.toContain(2); // the bead above
    expect(g).not.toContain(14); // the bead below
  });

  it("brick groups beads the same way: `drop` neighbours of one row", () => {
    const input = { stitch: "brick", cols: 6, rows: 3, drop: 3 } as const;
    expect(group(input, 4)).toEqual([3, 4, 5]);
    expect(group(input, 6)).toEqual([6, 7, 8]);
  });

  it("a Fringe bead stands alone: the rows at the bottom of a brick design are single beads", () => {
    // 6 × 5 brick, 2-drop, 2 Fringe rows: grid rows 3 and 4 (cells 18-29) are Fringe, rows 0-2 the body.
    const input = { stitch: "brick", cols: 6, rows: 5, drop: 2, fringeRows: 2 } as const;
    expect(group(input, 14), "the last body row still groups").toEqual([14, 15]);
    expect(group(input, 18), "the first Fringe row").toEqual([18]);
    expect(group(input, 29), "the last Fringe row").toEqual([29]);
  });

  it("an out-of-range fringeRows is clamped as brickRules clamps it: a body row always stays and still groups", () => {
    // 6 × 4 brick, 2-drop: fringeRows 9 reads as 3 (rows - 1), so grid row 0 is the one body row and rows 1-3 are Fringe.
    const input = { stitch: "brick", cols: 6, rows: 4, drop: 2, fringeRows: 9 } as const;
    const body = stitchRules(input).chartRowCount;
    expect(body).toBe(1);
    expect(group(input, 0), "the body row groups").toEqual([0, 1]);
    expect(group(input, 5), "the body row groups").toEqual([4, 5]);
    expect(group(input, 6), "the first Fringe row stands alone").toEqual([6]);
    // Every row the rules count as body groups, every row after it stands alone.
    for (let cell = 0; cell < 24; cell++) expect(group(input, cell).length, `cell ${cell}`).toBe(cell < body * 6 ? 2 : 1);
  });

  it("near miss: a negative or fractional fringeRows leaves every row of the body grouped", () => {
    expect(group({ stitch: "brick", cols: 6, rows: 4, drop: 2, fringeRows: -2 }, 18)).toEqual([18, 19]);
    // 1.9 is truncated to 1: only grid row 3 (cells 18-23) is Fringe.
    expect(group({ stitch: "brick", cols: 6, rows: 4, drop: 2, fringeRows: 1.9 }, 18)).toEqual([18]);
    expect(group({ stitch: "brick", cols: 6, rows: 4, drop: 2, fringeRows: 1.9 }, 17)).toEqual([16, 17]);
  });

  it("a 1-drop design has groups of one bead", () => {
    expect(group({ stitch: "peyote", cols: 4, rows: 2 }, 5)).toEqual([5]);
    expect(group({ stitch: "brick", cols: 4, rows: 2, drop: 1 }, 3)).toEqual([3]);
  });

  it("loom and stringing have no groups, whatever drop they are given", () => {
    expect(group({ stitch: "loom", cols: 4, rows: 2, drop: 2 }, 1)).toEqual([1]);
    expect(group({ stitch: "stringing", cols: 1, rows: 6, drop: 3 }, 4)).toEqual([4]);
  });

  it("a cell outside the grid has no group", () => {
    const input = { stitch: "peyote", cols: 6, rows: 3, drop: 2 } as const;
    expect(group(input, -1)).toEqual([]);
    expect(group(input, 18)).toEqual([]);
    expect(group(input, 1.5)).toEqual([]);
  });

  it("walking a Line bead by bead meets the beads of each group one after the other, one bead per step", () => {
    for (const drop of [2, 3]) {
      const cols = 6 * drop;
      const rules = stitchRules({ stitch: "peyote", cols, rows: 4, drop });
      const grid = createGrid(cols, 4);
      grid.cells.fill(0);
      const mode = beadMode(rules, grid);
      const input = { stitch: "peyote", cols, rows: 4, drop } as const;
      for (const corner of mode.corners) {
        let p = mode.reduce(mode.initial(), { type: "setCorner", corner });
        let steps = 0;
        // On the way: the current bead is always in its own group, and the group changes only at a group's edge.
        const seen: number[] = [];
        for (;;) {
          const cell = mode.where(p).cell;
          const g = group(input, cell);
          expect(g, `drop ${drop} ${corner} step ${steps}: bead ${cell} is in its group`).toContain(cell);
          expect(g.length, "a whole group").toBe(drop);
          seen.push(g[0]);
          const next = mode.reduce(p, { type: "nextBead" });
          if (next === p) break;
          expect(mode.where(next).cell, "one bead per step").not.toBe(cell);
          p = next;
          steps++;
        }
        expect(steps + 1, `drop ${drop} ${corner}: every bead once`).toBe(cols * 4);
        // Beads of a group are met in a row: the first-bead sequence is runs of exactly `drop` equal values.
        for (let i = 0; i < seen.length; ) {
          const run = seen.slice(i).findIndex((v) => v !== seen[i]);
          const length = run === -1 ? seen.length - i : run;
          expect(length, `drop ${drop} ${corner}: group at ${seen[i]} met in one run`).toBe(drop);
          i += length;
        }
      }
    }
  });
});
