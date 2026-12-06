// Browser only (canvas). The `.client.ts` suffix keeps it out of the server bundle; the editor loads it lazily with
// `import("~/lib/beading/share-image.client")` when the user presses Download. Nothing here talks to the server (Q11).
import type { BeadShapeForDesign } from "~/lib/domain";
import { inkFor } from "./color";
import { shareImageSize } from "./share-image";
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

const BACKGROUND = "#ffffff";
/** An empty cell, as the editor canvas shows it on a light theme. */
const EMPTY_FILL = "#dfdfdf";
const EDGE = "rgba(0, 0, 0, 0.18)";
/** Same stack as the editor canvas: no web font, so a symbol never waits for one. */
const SYMBOL_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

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

  g.fillStyle = BACKGROUND;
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
    const gap = short * 0.06;
    const bw = w - 2 * gap;
    const bh = h - 2 * gap;
    const x = size.pad + box.x * size.scale + gap;
    const y = size.pad + box.y * size.scale + gap;
    const r = Math.min(bw, bh) * (shape === "round" ? 0.45 : 0.14);

    roundRectPath(g, x, y, bw, bh, r);
    g.fillStyle = entry ? entry.hex : EMPTY_FILL;
    g.fill();
    g.lineWidth = Math.max(1, short * 0.03);
    g.strokeStyle = EDGE;
    g.stroke();

    if (symbols && entry) {
      const px = Math.max(6, Math.round(Math.min(bh * 0.62, bw * 0.8)));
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

/** Saves `blob` as `filename` through a temporary link. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The click has started the save by now; the URL can go a little later.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
