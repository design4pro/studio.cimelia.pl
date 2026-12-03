// Small downsampled grid for list cards (plan bead-designer-phase-2 §3.6). The server computes it on every
// save, so the list never loads full grids. Pure.
import { GRID_ALPHABET, type Grid } from "./grid";
import type { PaletteEntry } from "./palette";

/** cells in the grid alphabet (`.` = empty), row by row; colors = hex per palette index. */
export type Preview = { cols: number; rows: number; cells: string; colors: string[] };

export const PREVIEW_MAX = 48;

/**
 * At most `max` cells on the long side. Each preview cell takes the most common colour of its block
 * (ties: the lower palette index); empty only if the block is all empty.
 */
export function makePreview(grid: Grid, palette: Pick<PaletteEntry, "hex">[], max = PREVIEW_MAX): Preview {
  const { cols, rows, cells } = grid;
  const step = Math.max(1, Math.ceil(Math.max(cols, rows) / Math.max(1, max)));
  const pc = Math.ceil(cols / step);
  const pr = Math.ceil(rows / step);
  const n = palette.length;
  const tally = new Int32Array(Math.max(1, n));
  let out = "";
  for (let r = 0; r < pr; r++) {
    for (let c = 0; c < pc; c++) {
      tally.fill(0);
      const yEnd = Math.min(rows, (r + 1) * step);
      const xEnd = Math.min(cols, (c + 1) * step);
      for (let y = r * step; y < yEnd; y++)
        for (let x = c * step; x < xEnd; x++) {
          const v = cells[y * cols + x];
          if (v >= 0 && v < n) tally[v]++;
        }
      let best = -1;
      let bestN = 0;
      for (let k = 0; k < n; k++)
        if (tally[k] > bestN) {
          best = k;
          bestN = tally[k];
        }
      out += best < 0 ? "." : GRID_ALPHABET[best];
    }
  }
  return { cols: pc, rows: pr, cells: out, colors: palette.map((p) => p.hex) };
}
