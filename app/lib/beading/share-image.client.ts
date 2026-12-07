// Browser only (canvas). The `.client.ts` suffix keeps it out of the server bundle; the editor loads it lazily with
// `import("~/lib/beading/share-image.client")` when the user presses Download. Nothing here talks to the server (Q11).
import type { BeadShapeForDesign } from "~/lib/domain";
import { inkFor } from "./color";
import {
  BEAD_CORNER,
  BEAD_EDGE_WIDTH,
  BEAD_INSET,
  IMAGE_BACKGROUND,
  IMAGE_EDGE,
  IMAGE_EMPTY,
  SYMBOL_FONT,
  SYMBOL_HEIGHT_SHARE,
  SYMBOL_WIDTH_SHARE,
  shareImageSize,
} from "./share-image";
import type { StitchLayout } from "./stitches";

/** What the image shows: the stitch layout as the editor draws it, the cells, and the palette that colours them. */
export type ShareImageInput = {
  layout: StitchLayout;
  /** Cell i's palette index, -1 for empty (`Grid.cells`). */
  cells: ArrayLike<number>;
  palette: readonly { hex: string; symbol: string }[];
  /** Round beads get round corners; cylinders stay squarer (the editor canvas's rule). */
  shape: BeadShapeForDesign;
  /** Draw each bead's chart symbol on it. */
  symbols: boolean;
};

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Draws the design on a canvas sized by `shareImageSize` (long side at most 4096 px): a white page, then every cell at
 * its layout box, so peyote and brick keep their half-bead offset and a strand is drawn in its lines, as on screen.
 * A bead is a rounded rectangle inset by 6 % of its short side, like the editor's sprites; empty cells are grey beads.
 */
export function drawShareImage(canvas: HTMLCanvasElement, input: ShareImageInput): void {
  const { layout, cells, palette, shape, symbols } = input;
  const size = shareImageSize(layout);
  canvas.width = size.width;
  canvas.height = size.height;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas 2D is not available");

  g.fillStyle = IMAGE_BACKGROUND;
  g.fillRect(0, 0, size.width, size.height);
  g.textAlign = "center";
  g.textBaseline = "middle";

  const inks = palette.map((p) => inkFor(p.hex));
  const n = layout.cols * layout.rows;
  for (let i = 0; i < n; i++) {
    const box = layout.box(i);
    const value = cells[i];
    const entry = value >= 0 ? palette[value] : undefined;
    const w = box.w * size.scale;
    const h = box.h * size.scale;
    const short = Math.min(w, h);
    const gap = short * BEAD_INSET;
    const bw = w - 2 * gap;
    const bh = h - 2 * gap;
    const x = size.pad + box.x * size.scale + gap;
    const y = size.pad + box.y * size.scale + gap;
    const r = Math.min(bw, bh) * BEAD_CORNER[shape];

    roundRectPath(g, x, y, bw, bh, r);
    g.fillStyle = entry ? entry.hex : IMAGE_EMPTY;
    g.fill();
    g.lineWidth = Math.max(1, short * BEAD_EDGE_WIDTH);
    g.strokeStyle = IMAGE_EDGE;
    g.stroke();

    if (symbols && entry) {
      const px = Math.max(6, Math.round(Math.min(bh * SYMBOL_HEIGHT_SHARE, bw * SYMBOL_WIDTH_SHARE)));
      g.font = `600 ${px}px ${SYMBOL_FONT}`;
      g.fillStyle = inks[value];
      g.fillText(entry.symbol, x + bw / 2, y + bh / 2 + px * 0.04);
    }
  }
}

/** The PNG of `drawShareImage`, made with `canvas.toBlob`. Rejects when the browser can't encode it (a canvas too big for the device). */
export function shareImageBlob(input: ShareImageInput): Promise<Blob> {
  const canvas = document.createElement("canvas");
  drawShareImage(canvas, input);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The browser could not make the PNG"))), "image/png");
  });
}
