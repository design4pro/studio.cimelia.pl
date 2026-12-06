/**
 * Grid encoding (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.2; §6 "test/beading-grid.test.ts";
 * acceptance A3). Pure module, no D1.
 * Rev 4 (2b, step 2b.2): mask codec at 6 cells per character (§3.15.1, F1), isMaskText, resizeGrid and
 * resizeMask (§3.15.2). The 2a test "encodes 0/1 per cell" is replaced: rev 4 drops that format.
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
  isMaskText,
  MAX_CELLS,
  MAX_COLORS,
  MAX_COLS,
  MAX_ROWS,
  removeColorIndex,
  resizeGrid,
  resizeMask,
  type Edges,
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

describe("mask codec, 6 cells per character (§3.15.1, F1)", () => {
  /** base64url (RFC 4648 §5), written out by hand as the independent source of truth. */
  const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

  function maskOf(cells: number, locked: number[]): Uint8Array {
    const m = new Uint8Array(cells);
    for (const i of locked) m[i] = 1;
    return m;
  }

  it('hand-written example: cells 0 and 7 locked of 12 encode as "BC"', () => {
    // Cell 0 is bit 0 of char 0 (1 → "B"); cell 7 is bit 1 of char 1 (2 → "C").
    expect(encodeMask(maskOf(12, [0, 7]))).toBe("BC");
    expect([...decodeMask("BC", 12)!]).toEqual([1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  });

  it("cell i is bit i % 6 of character floor(i / 6): each of the six bits of one character", () => {
    // 1, 2, 4, 8, 16, 32 → B, C, E, I, Q, g
    expect(["B", "C", "E", "I", "Q", "g"].map((_, bit) => encodeMask(maskOf(6, [bit])))).toEqual(["B", "C", "E", "I", "Q", "g"]);
    // The second character holds cells 6-11.
    expect(encodeMask(maskOf(12, [11]))).toBe("Ag");
  });

  it("the alphabet edges: '_' (63), '-' (62), '9' (61), '0' (52), 'z' (51), 'a' (26), 'Z' (25)", () => {
    const bitsOf = (v: number) => [0, 1, 2, 3, 4, 5].filter((b) => v & (1 << b));
    for (const v of [63, 62, 61, 52, 51, 26, 25]) {
      expect(encodeMask(maskOf(6, bitsOf(v))), String(v)).toBe(B64URL[v]);
      expect([...decodeMask(B64URL[v], 6)!], String(v)).toEqual([...maskOf(6, bitsOf(v))]);
    }
  });

  it("length is ceil(cells / 6): 1 → 1, 5 → 1, 6 → 1, 7 → 2, 12 → 2, 13 → 3, 30 000 → 5 000", () => {
    for (const [cells, len] of [
      [1, 1],
      [5, 1],
      [6, 1],
      [7, 2],
      [12, 2],
      [13, 3],
      [30_000, 5_000],
    ] as const) {
      expect(encodeMask(new Uint8Array(cells).fill(1)), String(cells)).toHaveLength(len);
    }
  });

  it("a full mask is all '_' and has no bits past the last cell (7 cells → \"_B\")", () => {
    expect(encodeMask(new Uint8Array(30_000).fill(1))).toBe("_".repeat(5_000));
    expect(encodeMask(new Uint8Array(7).fill(1))).toBe("_B");
    expect(encodeMask(new Uint8Array(5).fill(1))).toBe("f"); // 31
  });

  it("round-trips random masks of 1, 5, 6, 7 and 30 000 cells", () => {
    const rand = rng(6_2026_12_03);
    for (const cells of [1, 5, 6, 7, 30_000]) {
      for (let run = 0; run < 5; run++) {
        const m = new Uint8Array(cells);
        for (let i = 0; i < cells; i++) m[i] = rand() < 0.4 ? 1 : 0;
        m[Math.floor(rand() * cells)] = 1; // at least one locked cell, so encodeMask is not null
        const text = encodeMask(m);
        expect(text, `${cells}`).not.toBeNull();
        expect(text!).toHaveLength(Math.ceil(cells / 6));
        expect(text!).toMatch(/^[A-Za-z0-9_-]+$/);
        expect(isMaskText(text!, cells)).toBe(true);
        const back = decodeMask(text, cells);
        expect(back, `${cells}`).not.toBeNull();
        expect([...back!]).toEqual([...m]);
      }
    }
  });

  it("each mask has exactly one encoding (decode then encode gives the same text)", () => {
    for (const text of ["BC", "_B", "Ag", "-", "9", "z"]) {
      const cells = text.length * 6 - (text === "_B" ? 5 : 0);
      expect(encodeMask(decodeMask(text, cells)), text).toBe(text);
    }
  });

  describe("near misses: decodeMask gives null and isMaskText gives false", () => {
    const bad: [string, string, number][] = [
      ["length one short", "B", 12],
      ["length one long", "BCA", 12],
      ["empty string for 1 cell", "", 1],
      ["'+' (standard base64 62)", "+", 6],
      ["'/' (standard base64 63)", "/", 6],
      ["'=' (base64 padding)", "B=", 7],
      ["a space", " ", 6],
      ["'.' (grid empty char)", ".", 6],
      ["a non-ASCII letter", "Ą", 6],
      ["bit set after the last cell (7 cells, last char 'C')", "AC", 7],
      ["bit set after the last cell (5 cells, '_' sets bit 5)", "_", 5],
      ["bit set after the last cell (1 cell, 'C')", "C", 1],
      ["the 2a format (one '0'/'1' per cell)", "0110", 4],
      ["the 2a format, full length for 6 cells", "111111", 6],
    ];
    for (const [name, text, cells] of bad) {
      it(name, () => {
        expect(decodeMask(text, cells)).toBeNull();
        expect(isMaskText(text, cells)).toBe(false);
      });
    }

    it("near miss of the tail-bit rule: 7 cells with last char 'B' (bit 0 = cell 6) is valid", () => {
      expect(isMaskText("AB", 7)).toBe(true);
      expect([...decodeMask("AB", 7)!]).toEqual([0, 0, 0, 0, 0, 0, 1]);
    });
  });

  it("all-zero mask: isMaskText true, decodeMask null, encodeMask null", () => {
    expect(isMaskText("AA", 12)).toBe(true);
    expect(isMaskText("A".repeat(5_000), 30_000)).toBe(true);
    expect(decodeMask("AA", 12)).toBeNull();
    expect(encodeMask(new Uint8Array(12))).toBeNull();
    expect(encodeMask(new Uint8Array(30_000))).toBeNull();
  });

  it("null in, null out", () => {
    expect(encodeMask(null)).toBeNull();
    expect(decodeMask(null, 12)).toBeNull();
  });
});

describe("resizeGrid (§3.15.2)", () => {
  // 3 × 2:
  //   0 1 2
  //   3 4 5
  const base = () => gridOf(3, 2, [0, 1, 2, 3, 4, 5]);
  const edges = (e: Partial<Edges>): Edges => ({ top: 0, bottom: 0, left: 0, right: 0, ...e });
  const _ = EMPTY;

  const cases: [string, Partial<Edges>, number, number, number[]][] = [
    ["add 1 row at the top", { top: 1 }, 3, 3, [_, _, _, 0, 1, 2, 3, 4, 5]],
    ["add 1 row at the bottom", { bottom: 1 }, 3, 3, [0, 1, 2, 3, 4, 5, _, _, _]],
    ["add 1 column on the left", { left: 1 }, 4, 2, [_, 0, 1, 2, _, 3, 4, 5]],
    ["add 1 column on the right", { right: 1 }, 4, 2, [0, 1, 2, _, 3, 4, 5, _]],
    ["remove 1 row at the top", { top: -1 }, 3, 1, [3, 4, 5]],
    ["remove 1 row at the bottom", { bottom: -1 }, 3, 1, [0, 1, 2]],
    ["remove 1 column on the left", { left: -1 }, 2, 2, [1, 2, 4, 5]],
    ["remove 1 column on the right", { right: -1 }, 2, 2, [0, 1, 3, 4]],
    ["add 2 rows at the top and remove 1 column on the right", { top: 2, right: -1 }, 2, 4, [_, _, _, _, 0, 1, 3, 4]],
    ["remove left, add right (shifts the content)", { left: -1, right: 1 }, 3, 2, [1, 2, _, 4, 5, _]],
    ["no change", {}, 3, 2, [0, 1, 2, 3, 4, 5]],
  ];
  for (const [name, e, cols, rows, cells] of cases) {
    it(`${name}: other cells stay in place, new cells are empty`, () => {
      const out = resizeGrid(base(), edges(e));
      expect(out.cols).toBe(cols);
      expect(out.rows).toBe(rows);
      expect(out.cells).toBeInstanceOf(Int8Array);
      expect([...out.cells]).toEqual(cells);
    });
  }

  it("returns a new grid and leaves the input alone", () => {
    const g = base();
    const before = g.cells.slice();
    const out = resizeGrid(g, edges({ top: 1, left: -1 }));
    expect(out).not.toBe(g);
    expect(out.cells).not.toBe(g.cells);
    expect(g.cells).toEqual(before);
    expect([g.cols, g.rows]).toEqual([3, 2]);
  });

  it("throws RangeError for 151 columns, 1 001 rows, over 30 000 cells, 0 columns and 0 rows", () => {
    expect(() => resizeGrid(createGrid(150, 1), edges({ right: 1 }))).toThrow(RangeError);
    expect(() => resizeGrid(createGrid(1, 1000), edges({ bottom: 1 }))).toThrow(RangeError);
    expect(() => resizeGrid(createGrid(150, 200), edges({ bottom: 1 }))).toThrow(RangeError); // 30 150
    expect(() => resizeGrid(createGrid(31, 967), edges({ top: 1 }))).toThrow(RangeError); // 30 008
    expect(() => resizeGrid(createGrid(1, 5), edges({ left: -1 }))).toThrow(RangeError);
    expect(() => resizeGrid(createGrid(5, 1), edges({ top: -1 }))).toThrow(RangeError);
    expect(() => resizeGrid(createGrid(3, 3), edges({ left: -2, right: -1 }))).toThrow(RangeError);
  });

  it("near miss: exactly 150 × 200 (30 000 cells), 150 columns and 1 000 rows are accepted", () => {
    expect(resizeGrid(createGrid(149, 200), edges({ right: 1 })).cells.length).toBe(30_000);
    expect(resizeGrid(createGrid(150, 199), edges({ bottom: 1 })).cells.length).toBe(30_000);
    expect(resizeGrid(createGrid(30, 999), edges({ top: 1 })).rows).toBe(1000);
    expect(resizeGrid(createGrid(2, 5), edges({ left: -1 })).cols).toBe(1);
  });
});

describe("resizeMask (§3.15.2): the same moves as resizeGrid; new cells unlocked", () => {
  // 3 × 2:
  //   1 0 1
  //   0 1 0
  const base = () => Uint8Array.from([1, 0, 1, 0, 1, 0]);
  const edges = (e: Partial<Edges>): Edges => ({ top: 0, bottom: 0, left: 0, right: 0, ...e });

  const cases: [string, Partial<Edges>, number[]][] = [
    ["add 1 row at the top", { top: 1 }, [0, 0, 0, 1, 0, 1, 0, 1, 0]],
    ["add 1 row at the bottom", { bottom: 1 }, [1, 0, 1, 0, 1, 0, 0, 0, 0]],
    ["add 1 column on the left", { left: 1 }, [0, 1, 0, 1, 0, 0, 1, 0]],
    ["add 1 column on the right", { right: 1 }, [1, 0, 1, 0, 0, 1, 0, 0]],
    ["remove 1 row at the top", { top: -1 }, [0, 1, 0]],
    ["remove 1 column on the left", { left: -1 }, [0, 1, 1, 0]],
    ["remove 1 column on the right", { right: -1 }, [1, 0, 0, 1]],
    ["add 2 rows at the top and remove 1 column on the right", { top: 2, right: -1 }, [0, 0, 0, 0, 1, 0, 0, 1]],
  ];
  for (const [name, e, cells] of cases) {
    it(name, () => {
      const out = resizeMask(base(), 3, 2, edges(e));
      expect(out).not.toBeNull();
      expect([...out!]).toEqual(cells);
    });
  }

  it("agrees with resizeGrid on where each cell goes (a cell's mask follows its bead)", () => {
    const g = gridOf(3, 2, [0, 1, 2, 3, 4, 5]);
    const m = Uint8Array.from([0, 0, 1, 0, 0, 0]); // cell with bead 2 is locked
    for (const e of [{ top: 1 }, { left: 1 }, { left: -1 }, { top: -1, right: 2 }] as Partial<Edges>[]) {
      const og = resizeGrid(g, edges(e));
      const om = resizeMask(m, 3, 2, edges(e))!;
      expect(om.length).toBe(og.cells.length);
      expect([...og.cells].indexOf(2), JSON.stringify(e)).toBe([...om].indexOf(1));
    }
  });

  it("a null mask stays null", () => {
    expect(resizeMask(null, 3, 2, edges({ top: 1 }))).toBeNull();
    expect(resizeMask(null, 3, 2, edges({ left: -1, bottom: 4 }))).toBeNull();
  });

  it("leaves the input alone", () => {
    const m = base();
    resizeMask(m, 3, 2, edges({ top: 1, left: -1 }));
    expect([...m]).toEqual([1, 0, 1, 0, 1, 0]);
  });

  it("removing every locked cell gives no locked cells (null or all zero; the plan does not say which)", () => {
    const out = resizeMask(Uint8Array.from([1, 1, 1, 0, 0, 0]), 3, 2, edges({ top: -1 }));
    expect(out == null || out.every((v) => v === 0)).toBe(true);
  });
});
