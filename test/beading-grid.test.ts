/**
 * Grid encoding (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.2; §6 "test/beading-grid.test.ts";
 * acceptance A3). Pure module, no D1.
 */
import { describe, expect, it } from "vitest";
import {
  countColors,
  createGrid,
  decodeGrid,
  decodeMask,
  EMPTY,
  encodeGrid,
  encodeMask,
  MAX_CELLS,
  MAX_COLORS,
  MAX_COLS,
  MAX_ROWS,
  removeColorIndex,
  type Grid,
} from "~/lib/beading/grid";

/** Deterministic PRNG (mulberry32), so a failing random case can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Grid from a literal cell list (palette indexes, -1 empty). */
function gridOf(cols: number, rows: number, cells: number[]): Grid {
  const g = createGrid(cols, rows);
  cells.forEach((v, i) => (g.cells[i] = v));
  return g;
}

describe("limits", () => {
  it("the constants match the plan", () => {
    expect([EMPTY, MAX_COLS, MAX_ROWS, MAX_CELLS, MAX_COLORS]).toEqual([-1, 150, 1000, 30_000, 62]);
  });

  it("createGrid gives an all-empty grid of cols x rows", () => {
    const g = createGrid(3, 2);
    expect(g.cols).toBe(3);
    expect(g.rows).toBe(2);
    expect(g.cells).toBeInstanceOf(Int8Array);
    expect([...g.cells]).toEqual([-1, -1, -1, -1, -1, -1]);
  });

  it("createGrid throws RangeError for 0 columns, 151 columns, 1001 rows and 30 001 cells", () => {
    expect(() => createGrid(0, 10)).toThrow(RangeError);
    expect(() => createGrid(10, 0)).toThrow(RangeError);
    expect(() => createGrid(151, 1)).toThrow(RangeError);
    expect(() => createGrid(1, 1001)).toThrow(RangeError);
    // 30 001 cells with both sides inside their own limits: 30 001 = 19 x 1579 is over 1000 rows,
    // so use 150 x 201 = 30 150 (both sides allowed alone, product too big).
    expect(() => createGrid(150, 201)).toThrow(RangeError);
    expect(() => createGrid(31, 968)).toThrow(RangeError); // 30 008 cells
  });

  it("near miss: exactly at each limit is accepted (150 x 200 = 30 000; 1 x 1000; 150 x 1)", () => {
    expect(createGrid(150, 200).cells.length).toBe(30_000);
    expect(createGrid(30, 1000).cells.length).toBe(30_000);
    expect(createGrid(1, 1000).cells.length).toBe(1000);
    expect(createGrid(150, 1).cells.length).toBe(150);
    expect(createGrid(1, 1).cells.length).toBe(1);
  });
});

describe("encodeGrid / decodeGrid (A3)", () => {
  it("encodes '.' for empty and 0-9, A-Z, a-z for palette indexes 0-61", () => {
    const g = gridOf(6, 1, [-1, 0, 9, 10, 36, 61]);
    expect(encodeGrid(g)).toBe(".09Aaz");
  });

  it("round-trips random grids up to 150 x 200", () => {
    const rand = rng(20261203);
    const sizes: [number, number][] = [
      [1, 1],
      [1, 1000],
      [7, 13],
      [150, 1],
      [150, 200],
      [30, 1000],
    ];
    for (const [cols, rows] of sizes) {
      const paletteSize = 1 + Math.floor(rand() * MAX_COLORS);
      const g = createGrid(cols, rows);
      for (let i = 0; i < g.cells.length; i++) g.cells[i] = rand() < 0.2 ? EMPTY : Math.floor(rand() * paletteSize);
      const text = encodeGrid(g);
      expect(text).toHaveLength(cols * rows);
      const back = decodeGrid(text, cols, rows, paletteSize);
      expect(back, `${cols}x${rows}`).not.toBeNull();
      expect(back!.cols).toBe(cols);
      expect(back!.rows).toBe(rows);
      expect(back!.cells).toEqual(g.cells);
    }
  });

  it("decodeGrid near misses on length: one short and one long give null", () => {
    expect(decodeGrid("0000", 2, 2, 1)).not.toBeNull();
    expect(decodeGrid("000", 2, 2, 1)).toBeNull();
    expect(decodeGrid("00000", 2, 2, 1)).toBeNull();
    expect(decodeGrid("", 1, 1, 1)).toBeNull();
  });

  it("decodeGrid near misses on the alphabet: '-', '/', space, ':', '@', '[', '`', '{', 'Ä' give null", () => {
    // '-' and '/' sit just before '.' and '0' in ASCII; ':' after '9'; '@' before 'A'; '[' after 'Z';
    // '`' before 'a'; '{' after 'z'.
    for (const bad of ["-", "/", " ", ":", "@", "[", "`", "{", "Ä"]) {
      expect(decodeGrid(`0${bad}`, 2, 1, MAX_COLORS), JSON.stringify(bad)).toBeNull();
    }
  });

  it("decodeGrid near miss on the index: 'z' (61) is refused with palette size 61 and accepted with 62", () => {
    expect(decodeGrid("z", 1, 1, 61)).toBeNull();
    expect(decodeGrid("z", 1, 1, 62)?.cells[0]).toBe(61);
    expect(decodeGrid("1", 1, 1, 1)).toBeNull();
    expect(decodeGrid("0", 1, 1, 1)?.cells[0]).toBe(0);
  });

  it("'.' is always valid, even with an empty palette", () => {
    const g = decodeGrid("....", 2, 2, 0);
    expect(g).not.toBeNull();
    expect([...g!.cells]).toEqual([-1, -1, -1, -1]);
    expect(decodeGrid("0...", 2, 2, 0)).toBeNull();
  });
});

describe("removeColorIndex", () => {
  it("removing index 1 of [0, 1, 2] empties the 1s and turns 2 into 1", () => {
    const g = gridOf(4, 2, [0, 1, 2, -1, 2, 1, 0, 2]);
    const out = removeColorIndex(g, 1);
    expect([...out.cells]).toEqual([0, -1, 1, -1, 1, -1, 0, 1]);
    expect(out.cols).toBe(4);
    expect(out.rows).toBe(2);
  });

  it("returns a new grid and leaves the input alone", () => {
    const g = gridOf(3, 1, [0, 1, 2]);
    const before = g.cells.slice();
    const out = removeColorIndex(g, 0);
    expect(out).not.toBe(g);
    expect(out.cells).not.toBe(g.cells);
    expect(g.cells).toEqual(before);
    expect([...out.cells]).toEqual([-1, 0, 1]);
  });

  it("removing the last index empties its cells and moves nothing", () => {
    const g = gridOf(3, 1, [0, 1, 2]);
    expect([...removeColorIndex(g, 2).cells]).toEqual([0, 1, -1]);
  });

  it("removing from an all-empty grid leaves it empty", () => {
    const g = createGrid(3, 3);
    expect([...removeColorIndex(g, 0).cells]).toEqual(new Array(9).fill(-1));
  });
});

describe("countColors", () => {
  it("counts beads per palette index and ignores empty cells", () => {
    const g = gridOf(4, 2, [0, 1, 2, -1, 2, 1, 0, 2]);
    expect(countColors(g, 3)).toEqual([2, 2, 3]);
  });

  it("an unused palette index counts 0; the result has paletteSize entries", () => {
    const g = gridOf(2, 1, [1, 1]);
    expect(countColors(g, 4)).toEqual([0, 2, 0, 0]);
    expect(countColors(createGrid(2, 2), 0)).toEqual([]);
  });
});

describe("encodeMask / decodeMask", () => {
  it("encodes 0/1 per cell", () => {
    expect(encodeMask(Uint8Array.from([0, 1, 1, 0]))).toBe("0110");
  });

  it("an all-zero mask and a null mask encode as null", () => {
    expect(encodeMask(new Uint8Array(5))).toBeNull();
    expect(encodeMask(null)).toBeNull();
  });

  it("decodeMask(null) is null; decodeMask round-trips a mask", () => {
    expect(decodeMask(null, 4)).toBeNull();
    const m = Uint8Array.from([1, 0, 0, 1, 1]);
    const back = decodeMask(encodeMask(m), 5);
    expect(back).not.toBeNull();
    expect([...back!]).toEqual([1, 0, 0, 1, 1]);
  });
});
