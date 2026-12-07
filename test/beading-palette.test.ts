/**
 * Palette remap (spec #75 Palette tools, ticket #77). Pure module, no D1.
 * Sort, reorder, remove unused, remove colour and a merging Replace all move Palette entries through it.
 */
import { describe, expect, it } from "vitest";
import { EMPTY, type Grid } from "~/lib/beading/grid";
import { remapPalette } from "~/lib/beading/palette";

const gridOf = (cols: number, rows: number, values: number[]): Grid => ({ cols, rows, cells: Int8Array.from(values) });

/** Palette entries stand in as their symbols; the cells use A, B, C and one is empty. */
const doc = () => ({ grid: gridOf(3, 2, [0, 1, 2, EMPTY, 2, 0]), palette: ["A", "B", "C"], color: 0, color2: 2 });

describe("remapPalette", () => {
  it("story 35: a permutation reorders the Palette and every cell keeps its colour", () => {
    const out = remapPalette(doc(), [2, 0, 1]);
    expect(out.palette).toEqual(["C", "A", "B"]);
    expect([...out.grid.cells]).toEqual([1, 2, 0, EMPTY, 0, 1]);
    expect([out.grid.cols, out.grid.rows]).toEqual([3, 2]);
  });

  it("story 41: after a permutation the selected and second colours are still the same entries", () => {
    const out = remapPalette(doc(), [2, 0, 1]);
    expect([out.palette[out.color], out.palette[out.color2]]).toEqual(["A", "C"]);
    expect(remapPalette({ ...doc(), color2: -1 }, [2, 0, 1]).color2).toBe(-1);
  });

  it("story 41: leaving an entry out of the order drops it: its cells empty, the colours above move down", () => {
    const before = doc();
    const out = remapPalette(before, [0, 2]);
    expect(out.palette).toEqual(["A", "C"]);
    expect([...out.grid.cells]).toEqual([0, EMPTY, 1, EMPTY, 1, 0]);
    expect([...before.grid.cells]).toEqual([0, 1, 2, EMPTY, 2, 0]);
    expect(before.palette).toEqual(["A", "B", "C"]);
  });

  it("a dropped selected colour falls back to the first entry, a dropped second colour is unset", () => {
    const out = remapPalette({ ...doc(), color: 1, color2: 1 }, [2, 0]);
    expect([out.color, out.color2]).toEqual([0, EMPTY]);
    const none = remapPalette({ ...doc(), color: 1, color2: 1 }, []);
    expect([none.color, none.color2]).toEqual([EMPTY, EMPTY]);
  });

  it("story 4: a merged entry goes, and its cells and the selected colours move to the entry it joins", () => {
    const out = remapPalette({ ...doc(), color: 0, color2: 0 }, [1, 2], new Map([[0, 2]]));
    expect(out.palette).toEqual(["B", "C"]);
    expect([...out.grid.cells]).toEqual([1, 0, 1, EMPTY, 1, 1]);
    expect([out.color, out.color2]).toEqual([1, 1]);
  });

  it("story 26: several entries can merge into one in the same step", () => {
    const out = remapPalette(
      doc(),
      [2],
      new Map([
        [0, 2],
        [1, 2],
      ]),
    );
    expect(out.palette).toEqual(["C"]);
    expect([...out.grid.cells]).toEqual([0, 0, 0, EMPTY, 0, 0]);
  });

  it("story 45: every returned grid index is below the new Palette size, for every order, drop and merge", () => {
    // Every ordered pick from 4 entries (65 of them), alone and with all left-out entries merged into the first kept.
    const picks = (left: number[]): number[][] => [[], ...left.flatMap((i) => picks(left.filter((j) => j !== i)).map((p) => [i, ...p]))];
    const all = [0, 1, 2, 3];
    const before = { grid: gridOf(5, 1, [0, 1, 2, 3, EMPTY]), palette: ["A", "B", "C", "D"], color: 3, color2: 3 };
    expect(picks(all)).toHaveLength(65);
    for (const order of picks(all)) {
      const merge = new Map(order.length ? all.filter((i) => !order.includes(i)).map((i) => [i, order[0]]) : []);
      for (const out of [remapPalette(before, order), remapPalette(before, order, merge)]) {
        const used = [...out.grid.cells, out.color, out.color2];
        expect(
          used.every((v) => v >= EMPTY && v < out.palette.length),
          JSON.stringify({ order, used }),
        ).toBe(true);
        expect(out.grid.cells[4]).toBe(EMPTY);
      }
    }
  });
});
