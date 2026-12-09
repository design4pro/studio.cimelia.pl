// What the editor sends to POST /designs/:id/save (plan bead-designer-phase-2 §3.8). Pure.
// Only the fields designSaveSchema accepts: the server owns preview, length, timestamps and bead copies.
import { encodeGrid, encodeMask } from "~/lib/beading/grid";
import { stripControls } from "~/lib/beading/palette";
import type { DesignSaveInput } from "~/lib/schemas";
import type { EditorState, PaletteView } from "./editor-state";

export type SavePayload = {
  revision: string;
  cols: number;
  rows: number;
  /** A brick design's Fringe length (ADR 0010), beside cols and rows. Left out for every other stitch, which has none. */
  fringeRows?: number;
  grid: string;
  mask: string | null;
  palette: DesignSaveInput["palette"];
  /** Both are always sent: a save without them is refused for a design with other Colourways. */
  colorwayName: string | null;
  colorways: NonNullable<DesignSaveInput["colorways"]> | null;
};

/**
 * An entry as a save names it: a Bead by its id (the server copies the rest), a Custom colour by its hex and label. The
 * label is stripped here as well as by the server: the body is measured against the save cap before it is parsed.
 */
function savedEntry(p: PaletteView) {
  return p.kind === "bead"
    ? { kind: "bead" as const, beadId: p.beadId }
    : { kind: "custom" as const, hex: p.hex, label: stripControls(p.label) };
}

/** The pagehide keepalive save is sent only under this size (fetch keepalive allows 64 KiB in flight). */
export const MAX_SAVE_BYTES = 60 * 1024;

export function toSavePayload(state: EditorState): SavePayload {
  const { grid, mask, palette, colorwayName, colorways } = state.doc;
  return {
    revision: state.revision,
    cols: grid.cols,
    rows: grid.rows,
    ...(state.stitch === "brick" ? { fringeRows: state.doc.fringeRows } : {}),
    grid: encodeGrid(grid),
    mask: mask ? encodeMask(mask) : null,
    palette: palette.map((p) => ({ ...savedEntry(p), symbol: p.symbol })),
    colorwayName,
    // The other Colourways carry no symbols: the server copies them from the current entry at the same place.
    colorways: colorways.length ? colorways.map((c) => ({ name: c.name, palette: c.palette.map(savedEntry) })) : null,
  };
}
