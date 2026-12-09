// The one function the stats ("Materials") panel calls, and the server on create and save to store
// `beadwork_length_mm` (plan bead-designer-phase-2 §3.6). Same function, same number. Pure.
import type { BeadUnit, Cord, Stitch } from "~/lib/domain";
import { beadsToGrams } from "./geometry";
import { countColors, type Grid } from "./grid";
import { stitchLayout } from "./stitches";
import { threadEstimate, type ThreadEstimate } from "./thread";

export type ColorStat = {
  index: number;
  count: number;
  /** Null when beads per gram is unknown. */
  grams: number | null;
  /** The bead's linked item (only g and pcs items; any other unit gives null and "unknown"). */
  stock: { quantity: number; unit: BeadUnit; archived: boolean } | null;
  /** "ok", "short" (stock is less than need), "unknown" (no bpg for a gram item, no linked item, another unit). */
  stockState: "ok" | "short" | "unknown";
};

export type DesignStats = {
  colors: ColorStat[];
  totalBeads: number;
  /** Null when a colour that is used has no beads per gram. */
  totalGrams: number | null;
  finishedLengthMm: number;
  beadworkLengthMm: number;
  widthMm: number;
  thread: ThreadEstimate;
};

export type StatsPaletteEntry = {
  /** The bead's resolved bpg; for a custom colour, the design bead's. */
  beadsPerGram: number | null;
  /** H of this colour's bead (stringing length); null → the design's H. */
  lengthMm: number | null;
  /** The entries of one Bead share its linked item (`itemId`): their need is added up before the compare. */
  stock: { itemId?: string; quantity: number; unit: string; archived: boolean } | null;
};

/**
 * Rules: grams per colour with beadsToGrams. Loom, peyote and brick: length and width are the finished
 * beadwork's from `stitchLayout` (loom rows × D and cols × H; peyote rows × D + D/2 and cols × H; brick
 * rows × H and cols × D + D/2). Stringing length = the sum of H over the filled cells, each colour's own H
 * when known, else the design's (beadW); empty cells are not beads; width D. Finished length = beadwork +
 * clasp (null counts as 0).
 * Stock: a gram item is compared with grams, a pieces item with the count, both of all the entries that share the item
 * (spec #105), so one stock never covers two entries.
 */
export function designStats(input: {
  stitch: Stitch;
  cord: Cord | null;
  cols: number;
  rows: number;
  /** Peyote and brick: the Drop count (default 1); it shapes the layout (a brick design's width holds the stagger drop·D/2), never the bead count or the thread. */
  drop?: number;
  /** Brick: the Fringe rows (default 0). Its beads are grid cells, counted with the rest; its rows are part of the length. */
  fringeRows?: number;
  claspMm: number | null;
  grid: Grid;
  design: { beadW: number; beadH: number };
  palette: StatsPaletteEntry[];
}): DesignStats {
  const { stitch, palette, design } = input;
  const counts = countColors(input.grid, palette.length);
  const countPerItem = new Map<string, number>();
  palette.forEach((entry, index) => {
    const id = entry.stock?.itemId;
    if (id) countPerItem.set(id, (countPerItem.get(id) ?? 0) + counts[index]);
  });

  let totalBeads = 0;
  let gramsSum = 0;
  let gramsKnown = true;
  let stringLength = 0;
  const colors: ColorStat[] = palette.map((entry, index) => {
    const count = counts[index];
    totalBeads += count;
    stringLength += count * (entry.lengthMm != null && entry.lengthMm > 0 ? entry.lengthMm : design.beadW);
    const grams = beadsToGrams(count, { beadsPerGram: entry.beadsPerGram });
    if (count > 0) {
      if (grams == null) gramsKnown = false;
      else gramsSum += grams;
    }
    const s = entry.stock;
    const unit = s?.unit === "g" || s?.unit === "pcs" ? s.unit : null;
    const stock: ColorStat["stock"] = s && unit ? { quantity: s.quantity, unit, archived: s.archived } : null;
    const needed = countPerItem.get(s?.itemId ?? "") ?? count;
    const neededGrams = beadsToGrams(needed, { beadsPerGram: entry.beadsPerGram });
    let stockState: ColorStat["stockState"] = "unknown";
    if (stock?.unit === "g" && neededGrams != null) stockState = stock.quantity >= neededGrams ? "ok" : "short";
    else if (stock?.unit === "pcs") stockState = stock.quantity >= needed ? "ok" : "short";
    return { index, count, grams, stock, stockState };
  });

  const layout = stitchLayout({
    stitch,
    cols: input.cols,
    rows: input.rows,
    drop: input.drop,
    fringeRows: input.fringeRows,
    beadW: design.beadW,
    beadH: design.beadH,
  });
  const beadworkLengthMm = layout.kind === "grid" ? layout.lengthMm : stringLength;
  const widthMm = layout.widthMm;
  return {
    colors,
    totalBeads,
    totalGrams: gramsKnown ? Math.round(gramsSum * 10) / 10 : null,
    beadworkLengthMm,
    finishedLengthMm: beadworkLengthMm + (input.claspMm ?? 0),
    widthMm,
    thread: threadEstimate({ stitch, cord: input.cord, cols: input.cols, rows: input.rows, beadworkLengthMm, widthMm }),
  };
}
