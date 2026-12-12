// The drawing of one Stamp in the library (issue #254): the editor's own layout, one path per colour. Pure.
import { GRID_ALPHABET } from "~/lib/beading/grid";
import { stitchLayout } from "~/lib/beading/stitches";
import type { DesignStitch } from "~/lib/domain";

/** The fields of a Stamp its drawing reads. */
export type StampShape = {
  stitch: DesignStitch;
  drop: number;
  cols: number;
  rows: number;
  cells: string;
  fromFringe: boolean;
  colors: { hex: string }[];
};

/** Sizes in mm. `gap` is the space kept around a bead, so neighbours of one colour stay apart. */
export function stampDrawing(stamp: StampShape, geometry: { beadW: number; beadH: number }, gap = 0) {
  const { stitch, drop, cols, rows, cells, colors, fromFringe } = stamp;
  // Fringe rows hang straight: a brick layout draws them so below a body of one row, which is then left out.
  const body = fromFringe ? 1 : 0;
  const layout = stitchLayout({
    stitch,
    drop,
    cols,
    rows: rows + body,
    fringeRows: fromFringe ? rows : 0,
    beadW: geometry.beadW,
    beadH: geometry.beadH,
  });
  const top = body ? layout.box(body * cols).y : 0;
  const d: string[] = colors.map(() => "");
  for (let i = 0; i < cells.length; i++) {
    const index = GRID_ALPHABET.indexOf(cells[i]);
    if (index < 0 || index >= d.length) continue;
    const { x, y, w, h } = layout.box(i + body * cols);
    d[index] += `M${round(x + gap)} ${round(y - top + gap)}h${round(w - 2 * gap)}v${round(h - 2 * gap)}h${round(2 * gap - w)}z`;
  }
  return {
    width: layout.width,
    height: layout.height - top,
    paths: d.flatMap((path, index) => (path ? [{ index, fill: colors[index].hex, d: path }] : [])),
  };
}

const round = (n: number) => Math.round(n * 1000) / 1000;
