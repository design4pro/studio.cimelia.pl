// What "Save as stamp" sends for the editor's Selection (issue #254). Pure.
import { GRID_ALPHABET, type Grid } from "~/lib/beading/grid";
import { describeSelection, type Selection } from "~/lib/beading/selection";
import { customLabel, cutRegion } from "~/lib/beading/stamp";
import type { DesignStitch } from "~/lib/domain";
import type { StampCreateInput } from "~/lib/schemas";
import type { PaletteView } from "./editor-state";

/** What a Stamp is cut from: the Design's fixed facts, its grid and the Current colourway's Palette. */
export type StampSource = { stitch: DesignStitch; drop: number; grid: Grid; fringeRows: number; palette: PaletteView[] };

/** `stamps.create`'s input without the name. */
export type StampDraft = Omit<StampCreateInput, "name">;

/**
 * The draft, or why there is none: no selected bead, or beads from both body rows and Fringe rows. `hexes`: the colour
 * of each entry of `cut.colors` (a bead colour carries none) and `fromFringe`: for showing the cut before it is saved.
 */
export type StampCutResult =
  | { cut: StampDraft; hexes: string[]; fromFringe: boolean; blocked?: never }
  | { cut?: never; hexes?: never; fromFringe?: never; blocked: "empty" | "region" };

/**
 * A Bead by its id (the server copies the rest), a Custom colour by its hex and label. An entry whose Bead is gone goes
 * as a custom colour, as a Stamp would give it back.
 */
function stampColor(p: PaletteView): StampDraft["colors"][number] {
  if (p.kind === "bead" && p.bead) return { kind: "bead", beadId: p.beadId };
  return { kind: "custom", hex: p.hex, label: customLabel(p.label, p.hex) };
}

/**
 * The smallest box holding the selected beads, with every other cell of it empty (empty cells are transparent, so a
 * wider box would add nothing), and only the colours those beads use.
 */
export function selectionStamp(source: StampSource, selection: Selection | null): StampCutResult {
  const { stitch, drop, grid, fringeRows, palette } = source;
  if (!selection || selection.length !== grid.cells.length) return { blocked: "empty" };
  const beads = new Uint8Array(grid.cells.length);
  for (let i = 0; i < beads.length; i++) beads[i] = selection[i] && grid.cells[i] >= 0 ? 1 : 0;
  const bounds = describeSelection(beads, grid.cols)?.bounds;
  if (!bounds) return { blocked: "empty" };
  const { top, bottom, left, right } = bounds;

  const box = { col: left, row: top, cols: right - left + 1, rows: bottom - top + 1, designRows: grid.rows, fringeRows };
  const region = cutRegion(box);
  if (region === "both") return { blocked: "region" };

  const colors: StampDraft["colors"] = [];
  const hexes: string[] = [];
  const index = new Map<number, number>();
  let cells = "";
  for (let r = top; r <= bottom; r++) {
    for (let i = r * grid.cols + left; i <= r * grid.cols + right; i++) {
      if (!beads[i]) {
        cells += ".";
        continue;
      }
      const from = grid.cells[i];
      let to = index.get(from);
      if (to === undefined) {
        to = colors.push(stampColor(palette[from])) - 1;
        hexes.push(palette[from].hex);
        index.set(from, to);
      }
      cells += GRID_ALPHABET[to];
    }
  }
  return { cut: { stitch, drop, ...box, cells, colors }, hexes, fromFringe: region === "fringe" };
}
