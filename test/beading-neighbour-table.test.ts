/**
 * Fill's precomputed neighbour table (plan docs/plans/beadbrush-parity-phase-3a.md §7 "Performance", P4; smoke
 * row 15 / N2 fix, 2026-12-04). Pure.
 *
 * The source of truth is `stitchRules(...).forEachNeighbour`, already checked against a brute-force scan of the drawn
 * boxes in `beading-stitches.test.ts`. The table must list the same cells in the same order (fill's queue order,
 * so the patch order, depends on it), with -1 in the unused slots; and fill through the table must give the same
 * patch as fill through the callback.
 */
import { describe, expect, it } from "vitest";
import { EMPTY, type Grid } from "~/lib/beading/grid";
import { applyTool } from "~/lib/beading/pattern";
import { NEIGHBOUR_STRIDE, neighbourTable, stitchRules } from "~/lib/beading/stitches";

const STITCHES = ["peyote", "brick"] as const;

/** Every size from 2 × 1 to 9 × 8. */
const SIZES: [number, number][] = [];
for (let cols = 2; cols <= 9; cols++) for (let rows = 1; rows <= 8; rows++) SIZES.push([cols, rows]);

const fromCallback = (stitch: (typeof STITCHES)[number], cols: number, rows: number, i: number) => {
  const out: number[] = [];
  stitchRules({ stitch, cols, rows }).forEachNeighbour(i, (j) => out.push(j));
  return out;
};

/** Deterministic PRNG (mulberry32). */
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

describe("neighbourTable equals forEachNeighbour, in order (peyote and brick, 2 × 1 … 9 × 8)", () => {
  it("NEIGHBOUR_STRIDE is 6 (a bead touches at most 6 beads in peyote and brick)", () => {
    expect(NEIGHBOUR_STRIDE).toBe(6);
  });

  for (const stitch of STITCHES) {
    it(`${stitch}: every cell's slots are the callback's visits in order, then -1`, () => {
      for (const [cols, rows] of SIZES) {
        const table = neighbourTable({ stitch, cols, rows })!;
        expect(table, `${cols}×${rows}`).toBeInstanceOf(Int32Array);
        expect(table.length, `${cols}×${rows} length`).toBe(cols * rows * NEIGHBOUR_STRIDE);
        for (let i = 0; i < cols * rows; i++) {
          const slots = Array.from(table.subarray(i * NEIGHBOUR_STRIDE, (i + 1) * NEIGHBOUR_STRIDE));
          const want = fromCallback(stitch, cols, rows, i);
          const got = slots.filter((j) => j >= 0);
          expect(got, `${stitch} ${cols}×${rows} cell ${i}`).toEqual(want);
          // Unused slots are -1 (and only -1): a 0 in an empty slot would join every bead to cell 0.
          for (const j of slots)
            expect(j === -1 || (j >= 0 && j < cols * rows), `${stitch} ${cols}×${rows} cell ${i} slot ${j}`).toBe(true);
          expect(slots.filter((j) => j < 0).length, `${stitch} ${cols}×${rows} cell ${i} empty slots`).toBe(NEIGHBOUR_STRIDE - want.length);
        }
      }
    });
  }

  it("named cells from the plan: peyote 4 × 3 cell 5 → {1, 4, 6, 8, 9, 10}; brick 4 × 3 cell 9 → {4, 5, 8, 10}", () => {
    const cell = (stitch: "peyote" | "brick", i: number) =>
      Array.from(neighbourTable({ stitch, cols: 4, rows: 3 })!.subarray(i * 6, i * 6 + 6))
        .filter((j) => j >= 0)
        .sort((a, b) => a - b);
    expect(cell("peyote", 5)).toEqual([1, 4, 6, 8, 9, 10]);
    expect(cell("brick", 9)).toEqual([4, 5, 8, 10]);
    // Near miss (beading-stitches "brick 4 × 3: cell 9"): 6 is two columns away in the row above and does not touch.
    expect(cell("brick", 9)).not.toContain(6);
  });

  it("loom and stringing have no table (they keep the callback)", () => {
    expect(neighbourTable({ stitch: "loom", cols: 4, rows: 3 })).toBeNull();
    expect(neighbourTable({ stitch: "stringing", cols: 1, rows: 10 })).toBeNull();
  });
});

describe("fill through the table equals fill through the callback (every start cell, with locked cells)", () => {
  for (const stitch of STITCHES) {
    it(`${stitch}: same patch (cells, order, before, after) from every start, over 3 colour patterns × 2 masks`, () => {
      let compared = 0;
      let nonEmpty = 0;
      for (const [cols, rows] of [
        [2, 1],
        [4, 3],
        [5, 4],
        [7, 6],
        [9, 8],
      ] as const) {
        const n = cols * rows;
        const rules = stitchRules({ stitch, cols, rows });
        const table = { table: neighbourTable({ stitch, cols, rows })!, stride: NEIGHBOUR_STRIDE };
        for (let seed = 1; seed <= 3; seed++) {
          const rand = rng(seed * 1000 + cols * 10 + rows);
          // Few colours (2 and empty), so regions are big and join through the offset neighbours.
          const cells = new Int8Array(n);
          for (let i = 0; i < n; i++) cells[i] = rand() < 0.25 ? EMPTY : rand() < 0.5 ? 0 : 1;
          const grid = { cols, rows, cells } as Grid;
          const locked = new Uint8Array(n);
          for (let i = 0; i < n; i++) locked[i] = rand() < 0.2 ? 1 : 0;
          for (const mask of [null, locked]) {
            for (let at = 0; at < n; at++) {
              const op = { tool: "fill" as const, at, color: 2 };
              const viaCallback = applyTool(grid, op, { mask, neighbours: rules.forEachNeighbour });
              const viaTable = applyTool(grid, op, { mask, neighbours: rules.forEachNeighbour, neighbourTable: table });
              const label = `${stitch} ${cols}×${rows} seed ${seed} mask ${mask ? "on" : "off"} at ${at}`;
              expect(Array.from(viaTable.index), label).toEqual(Array.from(viaCallback.index));
              expect(Array.from(viaTable.before), label).toEqual(Array.from(viaCallback.before));
              expect(Array.from(viaTable.after), label).toEqual(Array.from(viaCallback.after));
              compared++;
              if (viaCallback.index.length > 0) nonEmpty++;
            }
          }
        }
      }
      // The comparison is not vacuous: most starts fill something, and locked starts give empty patches on both.
      expect(compared).toBe(888); // (2 + 12 + 20 + 42 + 72) cells × 3 patterns × 2 masks
      expect(nonEmpty).toBeGreaterThan(compared / 2);
    });

    it(`${stitch}: the table alone (no callback given) gives the same patch; near miss: locked start and same colour change nothing`, () => {
      const cols = 6;
      const rows = 5;
      const rules = stitchRules({ stitch, cols, rows });
      const table = { table: neighbourTable({ stitch, cols, rows })!, stride: NEIGHBOUR_STRIDE };
      const cells = new Int8Array(cols * rows).fill(0);
      // A wall of colour 1 down column 3 (peyote) / across row 2 (brick).
      for (let i = 0; i < cols * rows; i++) if (stitch === "peyote" ? i % cols === 3 : Math.floor(i / cols) === 2) cells[i] = 1;
      const grid = { cols, rows, cells } as Grid;
      const mask = new Uint8Array(cols * rows);
      mask[1] = 1;
      const op = { tool: "fill" as const, at: 0, color: 3 };
      const viaCallback = applyTool(grid, op, { mask, neighbours: rules.forEachNeighbour });
      const viaTable = applyTool(grid, op, { mask, neighbourTable: table });
      expect(Array.from(viaTable.index)).toEqual(Array.from(viaCallback.index));
      expect(viaTable.index.length).toBeGreaterThan(0);
      expect(Array.from(viaTable.index)).not.toContain(1); // locked
      expect(applyTool(grid, { tool: "fill", at: 1, color: 3 }, { mask, neighbourTable: table }).index.length).toBe(0);
      expect(applyTool(grid, { tool: "fill", at: 0, color: 0 }, { mask, neighbourTable: table }).index.length).toBe(0);
    });
  }
});
