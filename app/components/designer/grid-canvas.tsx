import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { moveReference, scaleReference, type ReferenceImageView, type ReferencePlacement } from "~/lib/beading/reference-image";
import type { Selection, SelectOp } from "~/lib/beading/selection";
import type { StitchLayout } from "~/lib/beading/stitches";
import { CANVAS_TOKEN_FALLBACKS, readCanvasTokens, toCanvasColor, type CanvasTokens } from "~/lib/designer/canvas-colors";
import {
  backingSize,
  cellRect,
  clampZoom,
  cursorKeyDir,
  cursorStep,
  drawingSize,
  FRAME_PAD,
  pointToCell,
  snap,
  visibleCells,
  type CursorDir,
  type View,
} from "~/lib/designer/canvas-view";
import { outlineLoops } from "~/lib/designer/selection-outline";
import { gridLines, RULER_LEFT_PX, RULER_TOP_PX, rulerMarks, underRulerBand } from "~/lib/designer/canvas-guides";
import { cn } from "~/lib/utils";
import { blockRuns, COLUMN_ATLAS_MIN, columnRuns, isBlock, PLAIN_BLOCK_PX } from "./block-runs";
import { probe } from "./perf-probe";
import { inkFor } from "~/lib/beading/color";
import type { BeadShapeForDesign } from "./types";

/** "cancel": a second finger landed during a stroke (pinch); the editor puts back what the stroke changed. */
export type StrokePhase = "start" | "move" | "end" | "cancel";

/** Why the cursor callback fired: the cursor moved, or Space painted the cell under it. */
export type CursorReason = "move" | "paint";

export type GridCanvasProps = {
  layout: StitchLayout;
  shape: BeadShapeForDesign;
  /** Palette index per cell, -1 = empty. A new array after every change; never changed in place. */
  cells: Int8Array;
  /** Hex per palette index. */
  colors: string[];
  /** Zoom: CSS px per mm. */
  pxPerMm: number;
  /**
   * A guide line every n cells, only where the beads line up straight: loom both ways, peyote columns only,
   * brick rows only, a strand none (whatever this says). 0 = no guides.
   */
  guideEvery?: number;
  /**
   * Ruler (issue #151): numbered column and row bands along the top and left of the view, over the beads, following
   * zoom and scroll. A view helper only: it is drawn on the overlay and changes nothing else. Pointer input over a band
   * is ignored, so nothing is painted under it. Default off.
   */
  ruler?: boolean;
  /**
   * Grid lines with Centre guides (issue #151): a line between beads (only while a bead's short side is at least
   * GRID_LINES_MIN_PX) and the middle column and row in the Centre colour, drawn on the overlay. Default off.
   */
  grid?: boolean;
  /** No painting (empty palette): pointer input is ignored. */
  disabled?: boolean;
  /** `op`, on "start": Shift adds to the Selection and Alt / Option subtracts from it; only the select tool reads it. */
  onStroke: (phase: StrokePhase, cell: number, op?: SelectOp) => void;
  /** Accessible name of the canvas, e.g. "Bead grid, 13 columns by 128 rows". */
  label: string;
  /** Accessible summary, e.g. "1204 beads in 5 colours, 460 empty cells". From the deferred stats. */
  summary: string;
  /**
   * Keyboard cell cursor (plan §3.15.5–3.15.6): the cell index, or null for none. Drawn as a ring on the
   * overlay; the frame scrolls to keep it in view when it changes.
   */
  cursor?: number | null;
  /**
   * Turns on the cursor keys while the frame has focus. Arrows move the cursor (the first press lands on the
   * top-left visible cell) and call this with "move"; Space paints the cursor cell as a one-cell stroke
   * (`onStroke` "start" then "end", so one undo step with the active tool) and calls this with "paint".
   * Both call `preventDefault`, so the frame does not scroll. Without this prop, arrows and Space scroll the
   * frame as in 2a. Page Up/Down, Home and End always scroll.
   */
  onCursor?: (cell: number, reason: CursorReason) => void;
  /**
   * Offered each arrow key of the frame first; true when it used the key, so the cursor stays. While set, a press on the
   * drawing also gives the frame focus, so the arrow keys follow a drag made with the mouse.
   */
  onArrow?: (dir: CursorDir) => boolean;
  /** "pan" = hand tool: a drag scrolls the frame and paints nothing. Default "paint". */
  mode?: "paint" | "pan";
  /**
   * Turns on pinch (touch only). When a second finger lands during a stroke, `onStroke("cancel", -1)` is sent.
   * Then the finger distance sets the zoom, at most once per animation frame, and moving the midpoint pans.
   * `anchor` is the midpoint in frame CSS px; the canvas keeps the design point under it on its own.
   * Painting starts again only after every finger is up. Without this prop a second finger is ignored (2a).
   */
  onZoomGesture?: (pxPerMm: number, anchor: { x: number; y: number }) => void;
  /**
   * Locked cells (1 = locked), one byte per cell, or null for none. Locked beads are drawn hatched, inside the
   * bead sprite, so a locked bead costs no more to draw than a free one. Ignored when its length is not `cells.length`.
   */
  mask?: Uint8Array | null;
  /**
   * Symbol view: one chart symbol per palette index, drawn on each bead in black or white by the colour's
   * lightness. Only beads at least 10 CSS px tall show it. null (the default) = colour view.
   */
  symbols?: string[] | null;
  /**
   * The Selection (ADR 0016), one byte per cell (1 = selected), outlined on the overlay; null for none. Any set of cells.
   * Ignored when its length is not `cells.length`.
   */
  selection?: Selection | null;
  /** Beads about to be placed (a Stamp, #255), drawn over the grid on the overlay with a dashed outline; null for none. */
  preview?: { cell: number; hex: string }[] | null;
  /**
   * Turns on aiming, where a press places rather than paints. Called with the cell under a mouse or pen with no button
   * down, -1 when it leaves the grid. A stroke then reports -1 off the grid too: in a "move", and in the "end", which
   * carries the cell of the release itself. A pointer the browser takes away sends "cancel" rather than "end". As with
   * `onArrow`, a press on the drawing gives the frame focus, so the arrow keys follow a click elsewhere (e.g. Undo).
   */
  onAim?: (cell: number) => void;
  /**
   * The Reference image, drawn under the beads and scrolled and zoomed with them. While there is one, an empty cell
   * is an outline, so the picture shows through.
   */
  reference?: ReferenceImageView | null;
  /**
   * "Move image" (#65): a drag anywhere on the frame moves the Reference image and the wheel scales it about the
   * pointer; nothing is painted and the wheel does not scroll. Two fingers still zoom the canvas. Leave it out while
   * the image is not being moved.
   */
  onReferenceAdjust?: (change: (placement: ReferencePlacement) => ReferencePlacement) => void;
  /** The scrolling frame, so the editor can read its width for "fit to width". */
  ref?: Ref<HTMLDivElement>;
  className?: string;
};

/** Offscreen bead images, one per colour and device-pixel size ("sprites"). */
type Sprite = HTMLCanvasElement;

/** Rounded-rectangle path; `ctx.roundRect` is missing in older Safari and Firefox. */
function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** What a bead sprite shows on top of its fill: hatching for a locked cell, a chart symbol in symbol view. */
type SpriteMarks = { hatch: string | null; symbol: string | null; ink: string };

/** System monospace stack: no web font, so a symbol never waits for a font to load (§3.15.5). */
const SYMBOL_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Diagonal lines ("/") across the whole sprite, clipped by the caller. Spacing and weight follow the bead size. */
function hatchLines(g: CanvasRenderingContext2D, w: number, h: number, short: number, color: string) {
  const lw = Math.max(1, Math.round(short * 0.09));
  const step = Math.max(lw * 3, Math.round(short * 0.3));
  g.lineWidth = lw;
  g.strokeStyle = color;
  g.beginPath();
  for (let k = -h; k < w + h; k += step) {
    g.moveTo(k, h);
    g.lineTo(k + h, 0);
  }
  g.stroke();
}

/**
 * One bead, `w` × `h` device pixels: a rounded rectangle inset by 6 % of the short side (round beads:
 * radius 45 %, cylinders 14 %), with a 1-device-pixel outline when `edge` is given. Below 4 px a bead
 * is a plain block: a rounded shape that small is only blur (a locked block is shaded instead of hatched).
 * A locked bead gets diagonal hatching inside its shape; symbol view draws the symbol, centred, on top.
 */
function drawSprite(w: number, h: number, fill: string, edge: string | null, shape: BeadShapeForDesign, marks: SpriteMarks): Sprite {
  const c = document.createElement("canvas");
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext("2d")!;
  g.fillStyle = fill;
  const short = Math.min(w, h);
  // Keep in step with drawCells, which draws runs of these blocks straight onto the canvas.
  if (short < PLAIN_BLOCK_PX) {
    g.fillRect(0, 0, w, h);
    if (marks.hatch) {
      g.globalAlpha = 0.6;
      g.fillStyle = marks.hatch;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
    return c;
  }
  const gap = short * 0.06;
  const bw = w - 2 * gap;
  const bh = h - 2 * gap;
  const r = Math.min(bw, bh) * (shape === "round" ? 0.45 : 0.14);
  roundRectPath(g, gap, gap, bw, bh, r);
  g.fill();
  if (marks.hatch) {
    g.save();
    g.clip();
    hatchLines(g, w, h, short, marks.hatch);
    g.restore();
  }
  if (edge) {
    g.lineWidth = 1;
    g.strokeStyle = edge;
    roundRectPath(g, gap + 0.5, gap + 0.5, bw - 1, bh - 1, r - 0.5);
    g.stroke();
  }
  if (marks.symbol) {
    const px = Math.max(6, Math.round(Math.min(bh * 0.62, bw * 0.8)));
    g.font = `600 ${px}px ${SYMBOL_FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = marks.ink;
    g.fillText(marks.symbol, w / 2, h / 2 + px * 0.04);
  }
  return c;
}

/**
 * What the canvas last painted per cell: the palette index, plus 64 when the cell is locked. Colours are -1–61,
 * so a locked cell is 63–125 and every value still fits an `Int8Array` (§3.15.5).
 */
const LOCKED = 64;
const isLocked = (value: number) => value >= LOCKED - 1;

/**
 * Above this many changed cells, one redraw of the visible cells is cheaper than clearing and stamping each
 * changed cell on its own (§3.15.5, B18 fix 1). A pencil stroke changes 1–3 cells per move, a shape preview a
 * few hundred for an outline, so neither reaches it.
 */
const BULK_CELLS = 2000;

/**
 * Post-pinch redraw (§3.15.5, B19): drawing time per animation frame, so no frame's task gets near 50 ms
 * (on a phone at 4× CPU slowdown). The stretched picture stays on screen until the last slice is drawn.
 */
const SETTLE_BUDGET_MS = 12;
/** Cells drawn between two checks of the frame budget. */
const SETTLE_SLICE = 1500;

/** How fast the wheel scales the Reference image, and what one line of a line-based wheel counts for, in px. */
const WHEEL_SCALE_RATE = 0.0015;
const WHEEL_LINE_PX = 16;

/** The post-pinch redraw under way: the view and values it draws, into `off`, a few slices per frame. */
type Settle = {
  raf: number;
  v: View | null;
  list: ArrayLike<number>;
  next: number;
  p: Int8Array<ArrayBuffer>;
  cells: Int8Array;
  locks: Uint8Array | null;
  ms: number;
};

type Stroke = {
  pointerId: number;
  left: number;
  top: number;
  last: number;
  stale: boolean;
  /** Page position of the frame's corner while the Ruler is on, read once at the press; null when it is off. */
  ruler: { left: number; top: number } | null;
  /** The frame's box on the page, read once at a press that aims (`onAim`); null when the press paints. */
  clip: { left: number; top: number; right: number; bottom: number } | null;
};
/** Hand tool drag: where the pointer and the frame's scroll were when it went down. */
type Pan = { pointerId: number; x: number; y: number; left: number; top: number };
/** A drag of the Reference image: where the pointer and the image were when it went down. */
type ImageDrag = { pointerId: number; x: number; y: number; start: ReferencePlacement };
/** Two-finger pinch: start distance and zoom, and the design point (mm) that stays under the midpoint. */
type Pinch = { ids: [number, number]; d0: number; z0: number; mmX: number; mmY: number; raf: number };
type Ink = { fg: string; bg: string };
type Rect = { x: number; y: number; w: number; h: number };

/** A hollow rectangle `t` device px thick, drawn with fillRect so its edges stay on whole pixels. */
function ringRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number) {
  g.fillRect(x, y, w, t);
  g.fillRect(x, y + h - t, w, t);
  g.fillRect(x, y + t, t, h - 2 * t);
  g.fillRect(x + w - t, y + t, t, h - 2 * t);
}

/** --foreground and --background for the cursor ring: a dark and a light ring read on any bead colour. */
function readInk(style: CSSStyleDeclaration): Ink {
  return {
    fg: toCanvasColor(style.getPropertyValue("--foreground"), "rgb(10, 10, 10)"),
    bg: toCanvasColor(style.getPropertyValue("--background"), "rgb(255, 255, 255)"),
  };
}

/**
 * The bead grid on a `<canvas>` (plan §3.13). A scrolling frame holds an element the size of the whole
 * drawing (`[data-grid-drawing]`, which takes the pointer input), and a canvas the size of the visible
 * part, held in place with `position: sticky`. A second canvas on top draws the guide lines.
 *
 * - A pointer move repaints only the cells whose colour changed (compared with a copy of what was
 *   last painted), so a stroke paints 1–3 cells per move and never redraws the whole view.
 * - Load, zoom, frame resize, pixel-ratio change, theme change, a palette change and scrolling redraw
 *   every visible cell. Scroll redraws run at most once per animation frame.
 * - Each bead is stamped from a small offscreen image per colour and size.
 * - 2b (optional props): the keyboard cell cursor (`cursor`, `onCursor`), the hand tool (`mode`) and pinch
 *   (`onZoomGesture`). Without them the canvas behaves exactly as in 2a.
 */
export const GridCanvas = memo(function GridCanvas({
  layout,
  shape,
  cells,
  colors,
  pxPerMm,
  guideEvery = 10,
  ruler = false,
  grid = false,
  disabled,
  onStroke,
  label,
  summary,
  cursor = null,
  onCursor,
  onArrow,
  mode = "paint",
  onZoomGesture,
  mask = null,
  symbols = null,
  selection = null,
  preview = null,
  onAim,
  reference = null,
  onReferenceAdjust,
  ref,
  className,
}: GridCanvasProps) {
  const { t } = useTranslation();
  const summaryId = useId();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const guideRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<HTMLDivElement>(null);
  /** Holds both canvases; during a pinch its CSS transform stands in for redraws (B19 fix 1). */
  const scaleRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });

  const setFrameRef = useCallback(
    (el: HTMLDivElement | null) => {
      frameRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  // Where the drawing sits in the scrolling content: centred when it is smaller than the frame.
  // Whole CSS pixels, so the canvas and the drawing element agree on every edge.
  const drawing = drawingSize(layout, pxPerMm);
  const offX = Math.max(0, Math.floor((frame.w - drawing.width) / 2));
  const offY = Math.max(0, Math.floor((frame.h - drawing.height) / 2));

  // Everything the paint code needs, read from a ref so the observers and the rAF callback below
  // always see the latest props without being re-subscribed.
  // A cursor outside the grid (after a resize) counts as none.
  const cur = cursor != null && cursor >= 0 && cursor < cells.length ? cursor : null;
  // A mask from before a resize (other length) is ignored until the new one arrives.
  const locks = mask && mask.length === cells.length ? mask : null;
  const sel = selection && selection.length === cells.length ? selection : null;
  const seeThrough = reference != null;
  const live = useRef({
    layout,
    shape,
    cells,
    locks,
    colors,
    symbols,
    seeThrough,
    pxPerMm,
    guideEvery,
    ruler,
    grid,
    frame,
    offX,
    offY,
    cur,
    sel,
    preview,
    onZoomGesture,
    onReferenceAdjust,
  });
  live.current = {
    layout,
    shape,
    cells,
    locks,
    colors,
    symbols,
    seeThrough,
    pxPerMm,
    guideEvery,
    ruler,
    grid,
    frame,
    offX,
    offY,
    cur,
    sel,
    preview,
    onZoomGesture,
    onReferenceAdjust,
  };

  const paint = useRef({
    /** The view the canvas currently shows. Changed-cell painting uses it, so it matches the pixels. */
    view: null as View | null,
    /** Every cell as last painted: palette index, + LOCKED when locked. */
    painted: new Int8Array(0),
    tokens: CANVAS_TOKEN_FALLBACKS as CanvasTokens,
    fills: [] as string[],
    /** Black or white per palette index (symbols, hatching), by the colour's lightness. */
    inks: [] as string[],
    sprites: new Map<number, Sprite>(),
    /** Columns of bead sprites for the column-run copies of a big redraw (block-runs `columnRuns`); reused. */
    atlas: null as HTMLCanvasElement | null,
    /** What the last full redraw was drawn with, to tell which prop changes need one. */
    drawn: null as null | {
      layout: StitchLayout;
      shape: string;
      colorsKey: string;
      symbolsKey: string;
      seeThrough: boolean;
      pxPerMm: number;
      guideEvery: number;
      w: number;
      h: number;
    },
    cells: null as Int8Array | null,
    mask: null as Uint8Array | null,
    /** The last Selection outline built (`selectionLoops`), and what it was built from. */
    outline: null as { sel: Selection; layout: StitchLayout; loops: number[][] } | null,
    /** Which of Ruler (1) and Grid (2) the overlay was last drawn with, to redraw it alone when one changes. */
    overlayKey: -1,
    scrollRaf: 0,
    stroke: null as Stroke | null,
    pan: null as Pan | null,
    imageDrag: null as ImageDrag | null,
    pinch: null as Pinch | null,
    /** Touch points down on the drawing (pinch only), in client px. */
    touches: new Map<number, { x: number; y: number }>(),
    /** Set by a pinch; no painting until every finger is up. */
    pinchLock: false,
    /**
     * True while a pinch shows the last drawn pixels moved and scaled by a CSS transform to the current zoom
     * and scroll, instead of redrawing every frame. `view` stays the view those pixels were drawn at.
     */
    scaled: false,
    /** The post-pinch redraw under way, if any. */
    settle: null as Settle | null,
    /** Off-screen canvas the post-pinch redraw draws into, kept between pinches. */
    offscreen: null as HTMLCanvasElement | null,
    /** Design point (mm) to put under frame point (x, y) at the next zoom: the pinch midpoint. */
    anchor: null as null | { mmX: number; mmY: number; x: number; y: number },
    ink: { fg: "rgb(10, 10, 10)", bg: "rgb(255, 255, 255)" } as Ink,
    /** R17: set by the mount effect. Redraws in full if the pixel ratio differs from the last view's. */
    checkDpr: (_via: string): boolean => false,
  }).current;

  const readView = (): View | null => {
    const el = frameRef.current;
    const { pxPerMm, frame, offX, offY } = live.current;
    if (!el || frame.w <= 0 || frame.h <= 0) return null;
    return {
      pxPerMm,
      dpr: window.devicePixelRatio || 1,
      scrollLeft: el.scrollLeft - offX,
      scrollTop: el.scrollTop - offY,
      frameWidth: frame.w,
      frameHeight: frame.h,
    };
  };

  /** Cell `i` as the canvas paints it: palette index, + LOCKED when the mask locks it. */
  const valueAt = (i: number): number => {
    const { cells, locks } = live.current;
    return locks && locks[i] ? cells[i] + LOCKED : cells[i];
  };

  /**
   * Sprite for a painted value (palette index, -1 = empty, + LOCKED when locked) at `w` × `h` device pixels;
   * built on first use. The key is colour + locked + size; a view change (symbols) clears the map instead.
   */
  /** Fill, outline, ink and hatching for a painted value (palette index, -1 = empty, + LOCKED when locked). */
  const lookOf = (value: number) => {
    const locked = isLocked(value);
    const color = locked ? value - LOCKED : value;
    const painted = color >= 0 && color < paint.fills.length;
    // Over a Reference image an empty cell is only its outline.
    const hollow = !painted && live.current.seeThrough;
    const fill = painted ? paint.fills[color] : hollow ? "transparent" : paint.tokens.beadEmpty;
    const edge = painted ? paint.tokens.edge : hollow ? paint.tokens.guide : null;
    const ink = painted ? paint.inks[color] : "#111111";
    // Hatching: the bead's own ink, softened, so it reads on any colour; on an empty cell, the guide colour.
    const hatch = !locked
      ? null
      : painted
        ? ink === "#ffffff"
          ? "rgba(255, 255, 255, 0.7)"
          : "rgba(17, 17, 17, 0.55)"
        : paint.tokens.guide;
    return { color, painted, fill, edge, ink, hatch };
  };

  const sprite = (value: number, w: number, h: number): Sprite => {
    const key = (value + 1) * 1e8 + w * 1e4 + h;
    let s = paint.sprites.get(key);
    if (!s) {
      const { color, painted, fill, edge, ink, hatch } = lookOf(value);
      const { symbols } = live.current;
      const tallEnough = h >= 10 * (window.devicePixelRatio || 1);
      const symbol = painted && symbols && tallEnough ? (symbols[color] ?? null) : null;
      s = drawSprite(w, h, fill, edge, live.current.shape, { hatch, symbol, ink });
      paint.sprites.set(key, s);
    }
    return s;
  };

  /**
   * Draws cells `list[from]` to `list[to - 1]` (values from `p`) at view `v` onto `g`, where the canvas is clear.
   * Beads too small for a shape are drawn as one rectangle per run of same-coloured beads in a row, with the same
   * fill and shading their block sprite has, so the pixels match; bigger beads are stamped from their sprite
   * (§3.15.5, B18/B19 faster redraw). Cells never overlap, so the drawing order does not change the result.
   */
  const drawCells = (g: CanvasRenderingContext2D, v: View, p: Int8Array, list: ArrayLike<number>, from: number, to: number) => {
    const { layout } = live.current;
    const n = Math.max(0, to - from);
    const xs = new Int32Array(n);
    const ys = new Int32Array(n);
    const ws = new Int32Array(n);
    const hs = new Int32Array(n);
    const vals = new Int8Array(n);
    for (let k = 0; k < n; k++) {
      const i = list[from + k];
      const r = cellRect(layout, v, i);
      xs[k] = r.x;
      ys[k] = r.y;
      ws[k] = r.w;
      hs[k] = r.h;
      vals[k] = p[i];
    }
    const { runs, sprites } = blockRuns(n, xs, ys, ws, hs, vals);
    for (const [value, quads] of runs) {
      const { fill, hatch } = lookOf(value);
      if (!hatch) {
        g.fillStyle = fill;
        for (let q = 0; q < quads.length; q += 4) g.fillRect(quads[q], quads[q + 1], quads[q + 2], quads[q + 3]);
        continue;
      }
      // A locked block is its fill shaded by the hatch colour at 60 %. Blending that here would round differently
      // (by 1 in a channel) from the sprite's own canvas, so stretch the 1 × 1 block sprite, which is one colour,
      // over the run without smoothing: every pixel is the sprite's pixel, exactly as drawn before.
      const one = sprite(value, 1, 1);
      g.imageSmoothingEnabled = false;
      for (let q = 0; q < quads.length; q += 4) g.drawImage(one, quads[q], quads[q + 1], quads[q + 2], quads[q + 3]);
      g.imageSmoothingEnabled = true;
    }
    if (sprites.length < COLUMN_ATLAS_MIN) {
      for (const k of sprites) g.drawImage(sprite(vals[k], ws[k], hs[k]), xs[k], ys[k]);
      return;
    }
    // Thousands of small beads (a whole-grid change at fit): stamp each distinct bead once into an atlas column,
    // then copy every run of same-coloured beads down a column in one go. Same pixels, far fewer draw calls.
    const { width, height, stamps, copies, singles } = columnRuns(sprites, xs, ys, ws, hs, vals);
    if (copies.length) {
      const atlas = (paint.atlas ??= document.createElement("canvas"));
      if (atlas.width !== width || atlas.height !== height) {
        atlas.width = width;
        atlas.height = height;
      }
      const ag = atlas.getContext("2d")!;
      ag.clearRect(0, 0, width, height);
      for (let q = 0; q < stamps.length; q += 3) {
        const k = stamps[q];
        ag.drawImage(sprite(vals[k], ws[k], hs[k]), stamps[q + 1], stamps[q + 2]);
      }
      for (let q = 0; q < copies.length; q += 6) {
        const cw = copies[q + 2];
        const ch = copies[q + 3];
        g.drawImage(atlas, copies[q], copies[q + 1], cw, ch, copies[q + 4], copies[q + 5], cw, ch);
      }
    }
    for (const k of singles) g.drawImage(sprite(vals[k], ws[k], hs[k]), xs[k], ys[k]);
  };

  /** The overlay canvas: guide lines, the selection, then the cursor ring. Nothing per cell. */
  const drawOverlay = (v: View) => {
    const g = guideRef.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    drawGuides(g, v);
    drawGrid(g, v);
    drawPreview(g, v);
    drawSelection(g, v);
    drawCursor(g, v);
    drawRuler(g, v);
  };

  /**
   * Grid lines and Centre guides (issue #151). The lines between beads are one path, one fill. The centre lines are
   * drawn twice: a wider casing in the background colour, then the Centre colour on it, so they read on any bead colour
   * in both themes. Positions come from `gridLines`; nothing here is per cell.
   */
  const drawGrid = (g: CanvasRenderingContext2D, v: View) => {
    const { layout, grid, cells } = live.current;
    if (!grid || layout.kind !== "grid" || layout.cols * layout.rows !== cells.length) return;
    const lines = gridLines(layout, v);
    if (!lines) return;
    const { left, top, right, bottom } = lines.extent;
    const lw = Math.max(1, Math.round(v.dpr));
    const half = Math.floor(lw / 2);
    if (lines.columns.length || lines.rows.length) {
      const path = new Path2D();
      for (const x of lines.columns) path.rect(x - half, top, lw, bottom - top);
      for (const y of lines.rows) path.rect(left, y - half, right - left, lw);
      g.fillStyle = paint.tokens.guide;
      g.fill(path);
    }
    const { x, y } = lines.centre;
    if (x == null && y == null) return;
    const casing = new Path2D();
    const colour = new Path2D();
    if (x != null) {
      casing.rect(x - 2 * lw, top, 4 * lw, bottom - top);
      colour.rect(x - lw, top, 2 * lw, bottom - top);
    }
    if (y != null) {
      casing.rect(left, y - 2 * lw, right - left, 4 * lw);
      colour.rect(left, y - lw, right - left, 2 * lw);
    }
    g.globalAlpha = 0.85;
    g.fillStyle = paint.ink.bg;
    g.fill(casing);
    g.globalAlpha = 1;
    g.fillStyle = paint.tokens.centre;
    g.fill(colour);
  };

  /**
   * The Ruler (issue #151): an opaque-ish band along the top (column numbers) and the left (row numbers) of the view,
   * above the beads, with a tick at each numbered bead's centre. Numbers and ticks come from `rulerMarks`, so they are
   * the beads' own positions at every zoom and scroll; a number whose bead is under the corner or the other band is skipped.
   */
  const drawRuler = (g: CanvasRenderingContext2D, v: View) => {
    const { layout, ruler, cells } = live.current;
    if (!ruler || layout.kind !== "grid" || layout.cols * layout.rows !== cells.length) return;
    const marks = rulerMarks(layout, v);
    if (!marks) return;
    const { dpr } = v;
    const topH = Math.round(RULER_TOP_PX * dpr);
    const leftW = Math.round(RULER_LEFT_PX * dpr);
    const hair = Math.max(1, Math.round(dpr));
    const tick = Math.round(3 * dpr);
    g.save();
    g.globalAlpha = 0.92;
    g.fillStyle = paint.ink.bg;
    g.fillRect(0, 0, g.canvas.width, topH);
    g.fillRect(0, topH, leftW, g.canvas.height - topH);
    g.globalAlpha = 1;
    g.fillStyle = paint.tokens.guide;
    g.fillRect(0, topH - hair, g.canvas.width, hair);
    g.fillRect(leftW - hair, 0, hair, g.canvas.height);
    g.font = `500 ${Math.round(9 * dpr)}px ${SYMBOL_FONT}`;
    g.textBaseline = "middle";
    for (const m of marks.columns) {
      if (m.at < leftW) continue;
      g.fillStyle = paint.tokens.guide;
      g.fillRect(Math.round(m.at) - Math.floor(hair / 2), topH - hair - tick, hair, tick);
      g.fillStyle = paint.ink.fg;
      g.textAlign = "center";
      g.fillText(String(m.label), m.at, (topH - hair - tick) / 2 + dpr * 0.5);
    }
    for (const m of marks.rows) {
      if (m.at < topH) continue;
      g.fillStyle = paint.tokens.guide;
      g.fillRect(leftW - hair - tick, Math.round(m.at) - Math.floor(hair / 2), tick, hair);
      g.fillStyle = paint.ink.fg;
      g.textAlign = "right";
      g.fillText(String(m.label), leftW - hair - tick - Math.round(2 * dpr), m.at + dpr * 0.5);
    }
    g.restore();
  };

  /**
   * The outline loops of the Selection in layout mm (`outlineLoops`). Built once per Selection and layout, so a scroll or
   * a cursor move only moves its points.
   */
  const selectionLoops = (): number[][] => {
    const { layout, sel } = live.current;
    if (!sel) return [];
    if (paint.outline?.sel !== sel || paint.outline.layout !== layout) {
      const boxes: Rect[] = [];
      for (let i = 0; i < sel.length; i++) if (sel[i]) boxes.push(layout.box(i));
      paint.outline = { sel, layout, loops: outlineLoops(boxes) };
    }
    return paint.outline.loops;
  };

  /**
   * The Selection: a light wash in the text colour over the selected beads, a solid outline in the background colour, and
   * a dashed outline in the text colour on top of it. The dashes tell it apart from the cursor's solid ring; the two
   * colours keep it visible on any bead, in both themes.
   *
   * The outline follows the selected beads' boxes, so it zig-zags where the stagger does (peyote: top and bottom edges,
   * brick: the sides). It is stroked outside the beads only (clipped to the outside of the outline, at twice the width),
   * in three passes: a thin background line on the beads' edge, the dashed text-colour line, then a background line
   * outside it.
   */
  const drawSelection = (g: CanvasRenderingContext2D, v: View) => {
    const loops = selectionLoops();
    if (!loops.length) return;
    const path = loopPath(v, loops);
    g.save();
    g.globalAlpha = 0.14;
    g.fillStyle = paint.ink.fg;
    g.fill(path, "evenodd");
    g.globalAlpha = 1;
    strokeOutline(g, v, path);
    g.restore();
  };

  /** Outline loops in layout mm as one path in the view's device pixels. */
  const loopPath = (v: View, loops: number[][]): Path2D => {
    const path = new Path2D();
    for (const loop of loops) {
      for (let p = 0; p < loop.length; p += 2) {
        const x = snap(loop[p], v.pxPerMm, v.scrollLeft, v.dpr);
        const y = snap(loop[p + 1], v.pxPerMm, v.scrollTop, v.dpr);
        if (p === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
    }
    return path;
  };

  /** The Selection's and the preview's outline round `path`. Clips `g`, so the caller saves and restores it. */
  const strokeOutline = (g: CanvasRenderingContext2D, v: View, path: Path2D) => {
    const t = Math.max(2, Math.round(1.5 * v.dpr));
    const o = Math.max(1, Math.round(v.dpr));
    const dash = Math.round(6 * v.dpr);
    const outside = new Path2D();
    outside.rect(0, 0, g.canvas.width, g.canvas.height);
    outside.addPath(path);
    g.clip(outside, "evenodd");
    g.lineJoin = "miter";
    for (const [color, band, dashed] of [
      [paint.ink.bg, t + 2 * o, false],
      [paint.ink.fg, t + o, true],
      [paint.ink.bg, o, false],
    ] as const) {
      g.strokeStyle = color;
      g.lineWidth = 2 * band;
      g.setLineDash(dashed ? [dash, Math.round(dash * 0.66)] : []);
      g.stroke(path);
    }
  };

  /** The beads about to be placed, as they would look, in the Selection's dashed outline without its wash. */
  const drawPreview = (g: CanvasRenderingContext2D, v: View) => {
    const { layout, preview, shape, cells } = live.current;
    // Every layout, the strand too: unlike the guides, the preview needs only each cell's box.
    if (!preview || layout.cols * layout.rows !== cells.length) return;
    const sprites = new Map<string, Sprite>();
    const boxes: Rect[] = [];
    for (const { cell, hex } of preview) {
      if (cell >= cells.length) continue; // a preview from before a resize
      boxes.push(layout.box(cell));
      const r = cellRect(layout, v, cell);
      if (r.x + r.w <= 0 || r.y + r.h <= 0 || r.x >= g.canvas.width || r.y >= g.canvas.height) continue;
      const key = `${hex} ${r.w} ${r.h}`;
      let s = sprites.get(key);
      if (!s) {
        const fill = toCanvasColor(hex, CANVAS_TOKEN_FALLBACKS.beadEmpty);
        s = drawSprite(r.w, r.h, fill, paint.tokens.edge, shape, { hatch: null, symbol: null, ink: fill });
        sprites.set(key, s);
      }
      g.drawImage(s, r.x, r.y);
    }
    g.save();
    strokeOutline(g, v, loopPath(v, outlineLoops(boxes)));
    g.restore();
  };

  /**
   * The cursor ring: a dark ring just outside the cell and a light one outside that, so it shows on any
   * bead colour and on the canvas background, in both themes. Outside the cell, so a tiny bead stays visible.
   */
  const drawCursor = (g: CanvasRenderingContext2D, v: View) => {
    const { layout, cur } = live.current;
    if (cur == null) return;
    const r = cellRect(layout, v, cur);
    const t = Math.max(2, Math.round(2 * v.dpr));
    const o = Math.max(1, Math.round(v.dpr));
    g.fillStyle = paint.ink.bg;
    ringRect(g, r.x - t - o, r.y - t - o, r.w + 2 * (t + o), r.h + 2 * (t + o), o);
    g.fillStyle = paint.ink.fg;
    ringRect(g, r.x - t, r.y - t, r.w + 2 * t, r.h + 2 * t, t);
  };

  /**
   * Guide lines every `guideEvery` beads, only where the beads line up straight: loom columns and rows, peyote
   * columns (its rows zig-zag), brick rows (its columns zig-zag), a strand none. Counts come from the layout,
   * never from the drawing's size (a brick drawing is half a bead wider than its columns).
   */
  const drawGuides = (g: CanvasRenderingContext2D, v: View) => {
    const { layout, guideEvery, cells } = live.current;
    if (!guideEvery || layout.kind !== "grid" || cells.length === 0) return;
    const { cols, rows, stitch } = layout;
    if (cols * rows !== cells.length) return; // a layout from before a resize
    // The drawing's extent: with a stagger, the first two columns (peyote) or rows (brick) decide it.
    const n = cells.length;
    const a = cellRect(layout, v, 0);
    const b = cellRect(layout, v, Math.min(n - 1, cols > 1 ? 1 : 0));
    const c = cellRect(layout, v, Math.min(n - 1, cols));
    const endA = cellRect(layout, v, n - 1);
    const endB = cellRect(layout, v, Math.max(0, n - 2));
    const endC = cellRect(layout, v, Math.max(0, n - 1 - cols));
    const top = Math.min(a.y, b.y);
    const left = Math.min(a.x, c.x);
    const bottom = Math.max(endA.y + endA.h, endB.y + endB.h);
    const right = Math.max(endA.x + endA.w, endC.x + endC.w);
    const lw = Math.max(1, Math.round(v.dpr));
    const half = Math.floor(lw / 2);
    g.fillStyle = paint.tokens.guide;
    if (stitch !== "brick")
      for (let col = guideEvery; col < cols; col += guideEvery) {
        const x = cellRect(layout, v, col).x - half;
        if (x + lw > 0 && x < g.canvas.width) g.fillRect(x, top, lw, bottom - top);
      }
    if (stitch !== "peyote")
      for (let r = guideEvery; r < rows; r += guideEvery) {
        const y = cellRect(layout, v, r * cols).y - half;
        if (y + lw > 0 && y < g.canvas.height) g.fillRect(left, y, right - left, lw);
      }
  };

  /**
   * Pinch (§3.15.5, B19 fix 1): instead of drawing every frame, move and scale the pixels last drawn (at
   * `paint.view`) so each design point lands where the current zoom and scroll put it. A point at canvas x
   * (CSS px) moves to k·x + tx, with k = new zoom ÷ drawn zoom. One full redraw follows when the pinch ends.
   */
  const scaleToView = () => {
    const box = scaleRef.current;
    const drawn = paint.view;
    const v = readView();
    if (!box || !drawn || !v) return;
    const k = v.pxPerMm / drawn.pxPerMm;
    const tx = k * (drawn.scrollLeft - FRAME_PAD) + FRAME_PAD - v.scrollLeft;
    const ty = k * (drawn.scrollTop - FRAME_PAD) + FRAME_PAD - v.scrollTop;
    box.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    paint.scaled = true;
  };

  const clearScale = () => {
    paint.scaled = false;
    if (scaleRef.current) scaleRef.current.style.transform = "";
  };

  /** Clears the canvas and draws every visible cell, then the guide lines. */
  const fullRedraw = (reason: string) => {
    const canvas = canvasRef.current;
    const guide = guideRef.current;
    const v = readView();
    if (!canvas || !guide || !v) return;
    const t0 = performance.now();
    cancelSettle();
    if (paint.scaled) clearScale();
    const { layout, cells, locks } = live.current;
    const { width, height } = backingSize(v);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = guide.width = width;
      canvas.height = guide.height = height;
    }
    const prev = paint.view;
    if (prev && (prev.pxPerMm !== v.pxPerMm || prev.dpr !== v.dpr)) paint.sprites.clear();
    if (paint.painted.length !== cells.length) paint.painted = new Int8Array(cells.length);
    const p = paint.painted;
    p.set(cells);
    if (locks) for (let i = 0; i < locks.length; i++) if (locks[i]) p[i] += LOCKED;
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, width, height);
    const visible = visibleCells(layout, v);
    drawCells(g, v, p, visible, 0, visible.length);
    paint.cells = cells;
    paint.mask = locks;
    paint.view = v;
    drawOverlay(v);
    probe.fullRedraw(visible.length, performance.now() - t0, reason);
  };

  /**
   * The one redraw after a pinch (§3.15.5, B19), spread over a few animation frames: each frame draws slices of
   * the visible cells into an off-screen canvas for at most SETTLE_BUDGET_MS, while the stretched picture stays on
   * screen. When every cell is drawn, the off-screen picture is copied in and the stretch removed in the same
   * frame. A new pinch, a paint or any full redraw cancels it (cancelSettle).
   */
  const startSettle = () => {
    cancelSettle();
    const { cells, locks } = live.current;
    paint.settle = { raf: requestAnimationFrame(settleFrame), v: null, list: [], next: 0, p: new Int8Array(0), cells, locks, ms: 0 };
  };

  const cancelSettle = () => {
    if (!paint.settle) return;
    cancelAnimationFrame(paint.settle.raf);
    paint.settle = null;
  };

  const settleFrame = () => {
    const s = paint.settle;
    const canvas = canvasRef.current;
    const guide = guideRef.current;
    // A zoom still waiting to render redraws in full and clears the stretch, so there is nothing left to do.
    if (!s || !paint.scaled || !canvas || !guide) return void (paint.settle = null);
    const t0 = performance.now();
    s.raf = 0;
    if (!s.v) {
      // First frame: take the view and the values to draw, and start on a clear off-screen canvas.
      const v = readView();
      if (!v) return void (paint.settle = null);
      const prev = paint.view;
      if (prev && (prev.pxPerMm !== v.pxPerMm || prev.dpr !== v.dpr)) paint.sprites.clear();
      s.v = v;
      s.list = visibleCells(live.current.layout, v);
      s.p = new Int8Array(s.cells.length);
      s.p.set(s.cells);
      if (s.locks) for (let i = 0; i < s.locks.length; i++) if (s.locks[i]) s.p[i] += LOCKED;
      const { width, height } = backingSize(v);
      const off = paint.offscreen ?? (paint.offscreen = document.createElement("canvas"));
      if (off.width !== width || off.height !== height) {
        off.width = width;
        off.height = height;
      } else off.getContext("2d")!.clearRect(0, 0, width, height);
    }
    const v = s.v;
    const off = paint.offscreen!;
    const g = off.getContext("2d")!;
    while (s.next < s.list.length && performance.now() - t0 < SETTLE_BUDGET_MS) {
      const to = Math.min(s.list.length, s.next + SETTLE_SLICE);
      drawCells(g, v, s.p, s.list, s.next, to);
      s.next = to;
    }
    s.ms += performance.now() - t0;
    if (s.next < s.list.length) {
      s.raf = requestAnimationFrame(settleFrame);
      return;
    }
    // Done: swap the new picture in and drop the stretch in the same frame.
    const t1 = performance.now();
    if (canvas.width !== off.width || canvas.height !== off.height) {
      canvas.width = guide.width = off.width;
      canvas.height = guide.height = off.height;
    }
    const cg = canvas.getContext("2d")!;
    cg.globalCompositeOperation = "copy";
    cg.drawImage(off, 0, 0);
    cg.globalCompositeOperation = "source-over";
    paint.settle = null;
    clearScale();
    paint.painted = s.p;
    paint.cells = s.cells;
    paint.mask = s.locks;
    paint.view = v;
    drawOverlay(v);
    probe.fullRedraw(s.list.length, s.ms + performance.now() - t1, "zoom");
    // Scrolled since the first slice (the stretch followed it): draw the strips that came into view.
    const now = readView();
    if (now && (now.scrollLeft !== v.scrollLeft || now.scrollTop !== v.scrollTop)) scrollRedraw();
  };

  /**
   * Scroll: move the pixels already on the canvas by the scroll distance, then draw only the strips
   * that came into view. Works only when the distance is a whole number of device pixels (then every
   * snapped cell edge moves by exactly that much) and the view is otherwise unchanged; else a full redraw.
   */
  const scrollRedraw = () => {
    const canvas = canvasRef.current;
    const prev = paint.view;
    const v = readView();
    if (!canvas || !prev || !v) return fullRedraw("scroll");
    const dx = (v.scrollLeft - prev.scrollLeft) * v.dpr;
    const dy = (v.scrollTop - prev.scrollTop) * v.dpr;
    const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;
    const same = v.pxPerMm === prev.pxPerMm && v.dpr === prev.dpr && v.frameWidth === prev.frameWidth && v.frameHeight === prev.frameHeight;
    const { width, height } = backingSize(v);
    if (!same || !whole(dx) || !whole(dy) || Math.abs(dx) >= width || Math.abs(dy) >= height || canvas.width !== width) {
      return fullRedraw("scroll");
    }
    const t0 = performance.now();
    const sx = Math.round(dx);
    const sy = Math.round(dy);
    const g = canvas.getContext("2d")!;
    // "copy" clears everything the shifted image does not cover, so the new strips start empty.
    g.globalCompositeOperation = "copy";
    g.drawImage(canvas, -sx, -sy);
    g.globalCompositeOperation = "source-over";

    // The strips that came into view, as views of their own (CSS px), so visibleCells finds their cells.
    const { layout } = live.current;
    const strips: View[] = [];
    const sxCss = sx / v.dpr;
    const syCss = sy / v.dpr;
    if (sx > 0) strips.push({ ...v, scrollLeft: v.scrollLeft + v.frameWidth - sxCss, frameWidth: sxCss });
    if (sx < 0) strips.push({ ...v, frameWidth: -sxCss });
    if (sy > 0) strips.push({ ...v, scrollTop: v.scrollTop + v.frameHeight - syCss, frameHeight: syCss });
    if (sy < 0) strips.push({ ...v, frameHeight: -syCss });
    let n = 0;
    for (const strip of strips) {
      const list = visibleCells(layout, strip);
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        const r = cellRect(layout, v, i);
        // A cell on the strip's edge is partly in the copied pixels too: clear it and draw it whole.
        g.clearRect(r.x, r.y, r.w, r.h);
        g.drawImage(sprite(valueAt(i), r.w, r.h), r.x, r.y);
        n++;
      }
    }
    paint.view = v;
    drawOverlay(v);
    probe.fullRedraw(n, performance.now() - t0, "scroll-strip");
  };

  /**
   * Repaints only the cells whose colour or lock differs from what was last painted. A one-shot change of more
   * than BULK_CELLS cells (a fill, gradient, paste or repeat) redraws the visible cells once instead, when the beads
   * are flat blocks or the change covers at least as many cells as are visible (§3.15.5, B18).
   */
  const paintChanged = () => {
    const canvas = canvasRef.current;
    const v = paint.view;
    const { layout, cells, locks } = live.current;
    // A post-pinch redraw under way still shows the stretched picture: finish in one go with the new cells.
    if (!canvas || !v || paint.settle || paint.painted.length !== cells.length) return fullRedraw("cells");
    if (paint.checkDpr("paint")) return;
    const p = paint.painted;
    let changed = 0;
    for (let i = 0; i < cells.length; i++) {
      if ((locks && locks[i] ? cells[i] + LOCKED : cells[i]) !== p[i]) changed++;
    }
    if (changed > BULK_CELLS) {
      // Only when it saves work. Zoomed out, beads are flat blocks and a redraw draws runs of them (~25 ms for
      // 30 000 cells at 4× CPU slowdown), cheaper than stamping even a few thousand cells one by one. Bigger beads
      // are stamped either way, so then only a change to at least as many cells as are in view is worth it.
      const visible = visibleCells(layout, v);
      const r = visible.length ? cellRect(layout, v, visible[0]) : null;
      if (changed >= visible.length || (r && isBlock(r.w, r.h))) return fullRedraw("bulk");
    }
    const g = canvas.getContext("2d")!;
    const cw = canvas.width;
    const ch = canvas.height;
    let n = 0;
    for (let i = 0; i < cells.length; i++) {
      const value = locks && locks[i] ? cells[i] + LOCKED : cells[i];
      if (value === p[i]) continue;
      p[i] = value;
      const r = cellRect(layout, v, i);
      if (r.x + r.w <= 0 || r.y + r.h <= 0 || r.x >= cw || r.y >= ch) continue;
      g.clearRect(r.x, r.y, r.w, r.h);
      g.drawImage(sprite(value, r.w, r.h), r.x, r.y);
      n++;
    }
    paint.cells = cells;
    paint.mask = locks;
    probe.painted(n);
  };

  // --- Frame size, theme and pixel ratio ---------------------------------------------------------
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setFrame((f) => (f.w === w && f.h === h ? f : { w, h }));
    };
    measure();
    const onFrameResize = () => {
      measure();
      paint.checkDpr("resize-observer");
    };
    paint.tokens = readCanvasTokens(getComputedStyle(el));
    paint.ink = readInk(getComputedStyle(el));
    const ro = new ResizeObserver(onFrameResize);
    ro.observe(el);

    // Theme: the switcher toggles `dark` on <html>. Re-read the tokens and redraw if they changed.
    const mo = new MutationObserver(() => {
      const next = readCanvasTokens(getComputedStyle(el));
      const cur = paint.tokens;
      if (next.beadEmpty === cur.beadEmpty && next.guide === cur.guide && next.edge === cur.edge && next.centre === cur.centre) return;
      paint.tokens = next;
      paint.ink = readInk(getComputedStyle(el));
      paint.sprites.clear();
      fullRedraw("theme");
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });

    // Pixel ratio (R17): a resolution query stops matching when the window moves to another screen
    // or the browser zoom changes. Re-arm it for the new ratio each time.
    let mq: MediaQueryList | null = null;
    let dpr = window.devicePixelRatio || 1;
    const arm = () => {
      mq?.removeEventListener("change", onDpr);
      mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
      mq.addEventListener("change", onDpr);
    };
    // Neither the query nor `resize` is sure to fire on every ratio change, so a paint, a scroll and a
    // frame resize check too: when the ratio differs from what the canvas was drawn at, track the new
    // ratio, re-arm the query and redraw in full. Returns true if it redrew.
    paint.checkDpr = (via) => {
      const next = window.devicePixelRatio || 1;
      if (next !== dpr) {
        probe.dprChange(dpr, next, via);
        dpr = next;
        arm();
      }
      if (!paint.view || paint.view.dpr === next) return false;
      fullRedraw("dpr");
      return true;
    };
    function onDpr() {
      measure();
      paint.checkDpr("matchMedia");
    }
    arm();
    // Fallback if the query does not fire: browser zoom also fires `resize` on the window.
    const onResize = () => {
      if ((window.devicePixelRatio || 1) === dpr) return;
      measure();
      paint.checkDpr("resize");
    };
    window.addEventListener("resize", onResize);

    return () => {
      ro.disconnect();
      mo.disconnect();
      mq?.removeEventListener("change", onDpr);
      window.removeEventListener("resize", onResize);
      paint.checkDpr = () => false;
      cancelAnimationFrame(paint.scrollRaf);
      if (paint.pinch) cancelAnimationFrame(paint.pinch.raf);
      cancelSettle();
    };
    // Mount only: everything else is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Paint after each render -----------------------------------------------------------------------
  // A layout effect, so in probe mode (flushSync) the paint is inside the pointer handler's time.
  const colorsKey = colors.join("|");
  // Symbol view on or off, or a symbol changed: the sprites are rebuilt once (§3.15.5).
  const symbolsKey = symbols ? symbols.join("\u0001") : "";
  useLayoutEffect(() => {
    const d = paint.drawn;
    const needFull =
      !d ||
      d.layout !== layout ||
      d.shape !== shape ||
      d.colorsKey !== colorsKey ||
      d.symbolsKey !== symbolsKey ||
      d.seeThrough !== seeThrough ||
      d.pxPerMm !== pxPerMm ||
      d.guideEvery !== guideEvery ||
      d.w !== frame.w ||
      d.h !== frame.h;
    // A pinch that only changed the zoom: keep the fingers' design point in place and scale the pixels already
    // drawn; the redraw waits for the end of the pinch (B19 fix 1).
    const zoomOnly =
      d &&
      paint.pinch &&
      paint.view &&
      d.pxPerMm !== pxPerMm &&
      d.layout === layout &&
      d.shape === shape &&
      d.colorsKey === colorsKey &&
      d.symbolsKey === symbolsKey &&
      d.seeThrough === seeThrough &&
      d.guideEvery === guideEvery &&
      d.w === frame.w &&
      d.h === frame.h;
    if (zoomOnly) {
      if (paint.anchor) applyAnchor();
      else keepViewOnZoom(d.pxPerMm);
      scaleToView();
      paint.drawn = { ...d, pxPerMm };
    } else if (needFull) {
      if (d && (d.colorsKey !== colorsKey || d.symbolsKey !== symbolsKey || d.shape !== shape || d.seeThrough !== seeThrough)) {
        paint.sprites.clear();
      }
      paint.fills = colors.map((c) => toCanvasColor(c, CANVAS_TOKEN_FALLBACKS.beadEmpty));
      paint.inks = colors.map((c) => inkFor(c));
      if (d && d.pxPerMm !== pxPerMm) {
        if (paint.anchor) applyAnchor();
        else keepViewOnZoom(d.pxPerMm);
      }
      fullRedraw(!d ? "load" : d.pxPerMm !== pxPerMm ? "zoom" : d.w !== frame.w || d.h !== frame.h ? "resize" : "props");
      if (paint.view) paint.drawn = { layout, shape, colorsKey, symbolsKey, seeThrough, pxPerMm, guideEvery, w: frame.w, h: frame.h };
    } else if (paint.cells !== cells || paint.mask !== locks) {
      paintChanged();
    }
    // Ruler and Grid (issue #151) are overlay-only: switching one redraws the overlay and never the beads.
    const overlayKey = (ruler ? 1 : 0) + (grid ? 2 : 0);
    if (paint.overlayKey !== overlayKey && paint.view) {
      paint.overlayKey = overlayKey;
      drawOverlay(paint.view);
    }
  });

  /**
   * On zoom, keep the middle of the view on the same spot of the design. An axis scrolled to its start
   * stays at its start, so a design opens (and fits) at its top-left corner.
   */
  const keepViewOnZoom = (oldZoom: number) => {
    const el = frameRef.current;
    const v = paint.view;
    if (!el || !v) return;
    const { pxPerMm, offX, offY } = live.current;
    const scale = pxPerMm / oldZoom;
    if (el.scrollLeft > 0) {
      const mid = v.scrollLeft + v.frameWidth / 2 - FRAME_PAD;
      el.scrollLeft = FRAME_PAD + mid * scale - v.frameWidth / 2 + offX;
    }
    if (el.scrollTop > 0) {
      const mid = v.scrollTop + v.frameHeight / 2 - FRAME_PAD;
      el.scrollTop = FRAME_PAD + mid * scale - v.frameHeight / 2 + offY;
    }
  };

  /** Pinch: put the anchored design point under the fingers' midpoint at the current zoom. */
  const applyAnchor = () => {
    const el = frameRef.current;
    const a = paint.anchor;
    if (!el || !a) return;
    paint.anchor = null;
    const { pxPerMm, offX, offY } = live.current;
    el.scrollLeft = FRAME_PAD + a.mmX * pxPerMm - a.x + offX;
    el.scrollTop = FRAME_PAD + a.mmY * pxPerMm - a.y + offY;
  };

  // --- Keyboard cell cursor ---------------------------------------------------------------------------
  /** The top-left cell that is wholly in view (else the first one partly in view); -1 if none. */
  const firstVisibleCell = (): number => {
    const v = paint.view;
    if (!v) return -1;
    const { layout } = live.current;
    const list = visibleCells(layout, v);
    const { width, height } = backingSize(v);
    for (let k = 0; k < list.length; k++) {
      const r = cellRect(layout, v, list[k]);
      if (r.x >= 0 && r.y >= 0 && r.x + r.w <= width && r.y + r.h <= height) return list[k];
    }
    return list.length ? list[0] : -1;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onCursor || e.target !== e.currentTarget) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    const { layout } = live.current;
    const dir = cursorKeyDir(e);
    if (dir) {
      e.preventDefault();
      if (onArrow?.(dir)) return;
      const next = cur == null ? firstVisibleCell() : cursorStep(layout, cur, dir);
      if (next >= 0) onCursor(next, "move");
      return;
    }
    if (e.key !== " ") return;
    // Space acts when it places the cursor (none yet) or paints. When it would do nothing (hand tool, no palette,
    // a pointer stroke under way) it is left alone, so the frame scrolls as usual. When it acts, its key repeats
    // are prevented too: holding Space paints once (one undo step) and never page-scrolls mid-paint.
    const first = cur == null ? firstVisibleCell() : -1;
    const acts = cur == null ? first >= 0 : mode !== "pan" && !disabled && !paint.stroke;
    if (!acts) return;
    e.preventDefault();
    if (e.repeat) return;
    if (cur == null) {
      onCursor(first, "move");
      return;
    }
    onStroke("start", cur);
    onStroke("end", cur);
    onCursor(cur, "paint");
  };

  // When the cursor moves: scroll just enough to show it (with a little room), then redraw the overlay.
  // The scroll redraws the overlay again at the new position.
  useLayoutEffect(() => {
    const el = frameRef.current;
    const v = paint.view;
    if (!el || !v) return;
    if (cur != null) {
      const { layout, pxPerMm, offX, offY } = live.current;
      const b = layout.box(cur);
      const room = Math.min(24, Math.max(0, (Math.min(v.frameWidth, v.frameHeight) - b.w * pxPerMm) / 2));
      const x0 = FRAME_PAD + b.x * pxPerMm;
      const x1 = x0 + b.w * pxPerMm;
      const y0 = FRAME_PAD + b.y * pxPerMm;
      const y1 = y0 + b.h * pxPerMm;
      if (x0 - room < v.scrollLeft) el.scrollLeft = x0 - room + offX;
      else if (x1 + room > v.scrollLeft + v.frameWidth) el.scrollLeft = x1 + room - v.frameWidth + offX;
      if (y0 - room < v.scrollTop) el.scrollTop = y0 - room + offY;
      else if (y1 + room > v.scrollTop + v.frameHeight) el.scrollTop = y1 + room - v.frameHeight + offY;
    }
    drawOverlay(v);
    // Only a cursor change scrolls: Page Down away from the cursor must not be undone by the next render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  // A new selection or preview only redraws the overlay; it never scrolls.
  useLayoutEffect(() => {
    if (paint.view) drawOverlay(paint.view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, layout, preview]);

  // --- Scrolling ----------------------------------------------------------------------------------------
  const onScroll = () => {
    if (paint.stroke) paint.stroke.stale = true;
    if (paint.scrollRaf) return;
    paint.scrollRaf = requestAnimationFrame(() => {
      paint.scrollRaf = 0;
      const el = frameRef.current;
      const v = paint.view;
      const { offX, offY } = live.current;
      if (paint.checkDpr("scroll")) return;
      if (paint.scaled) return scaleToView();
      if (!el || !v || (el.scrollLeft - offX === v.scrollLeft && el.scrollTop - offY === v.scrollTop)) return;
      const t0 = performance.now();
      scrollRedraw();
      probe.scrollFrame(performance.now() - t0);
    });
  };

  // --- Pointer input -----------------------------------------------------------------------------------
  // All in CSS pixels from the drawing element's corner, so the pixel ratio plays no part.
  /** The cell a stroke points at; -1 off the grid, under a Ruler band, or (aiming) past the frame's edge. */
  const cellAt = (s: Stroke, e: { clientX: number; clientY: number }) => {
    if (s.ruler && underRulerBand(e.clientX, e.clientY, s.ruler)) return -1;
    const c = s.clip;
    if (c && !(e.clientX >= c.left && e.clientX < c.right && e.clientY >= c.top && e.clientY < c.bottom)) return -1;
    if (s.stale && drawingRef.current) {
      const rect = drawingRef.current.getBoundingClientRect();
      s.left = rect.left;
      s.top = rect.top;
      s.stale = false;
    }
    const v = paint.view;
    if (!v) return -1;
    return pointToCell(live.current.layout, v, e.clientX - s.left, e.clientY - s.top);
  };

  /** Midpoint of the two pinch fingers in frame CSS px, and their distance. */
  const pinchGeometry = (p: Pinch) => {
    const a = paint.touches.get(p.ids[0]);
    const b = paint.touches.get(p.ids[1]);
    const el = frameRef.current;
    if (!a || !b || !el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: (a.x + b.x) / 2 - rect.left - el.clientLeft,
      y: (a.y + b.y) / 2 - rect.top - el.clientTop,
      d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  };

  const startPinch = () => {
    const v = paint.view;
    if (paint.stroke) {
      paint.stroke = null;
      probe.stroke(false);
      onStroke("cancel", -1);
    }
    paint.pan = null;
    // The first finger was a drag of the Reference image until now: put the image back.
    if (paint.imageDrag) {
      const { start } = paint.imageDrag;
      paint.imageDrag = null;
      live.current.onReferenceAdjust?.(() => start);
    }
    paint.pinchLock = true;
    // A redraw left from the last pinch is for a zoom this pinch is about to change: drop it, keep the stretch.
    cancelSettle();
    if (!v) return;
    const [a, b] = [...paint.touches.keys()];
    const p: Pinch = { ids: [a, b], d0: 1, z0: v.pxPerMm, mmX: 0, mmY: 0, raf: 0 };
    const m = pinchGeometry(p);
    if (!m) return;
    p.d0 = m.d;
    p.mmX = (v.scrollLeft + m.x - FRAME_PAD) / v.pxPerMm;
    p.mmY = (v.scrollTop + m.y - FRAME_PAD) / v.pxPerMm;
    paint.pinch = p;
  };

  /** One pinch step per animation frame: zoom from the finger distance, pan from the midpoint. */
  const pinchFrame = () => {
    const p = paint.pinch;
    if (!p) return;
    p.raf = 0;
    const m = pinchGeometry(p);
    if (!m) return;
    const zoom = clampZoom((p.z0 * m.d) / p.d0);
    paint.anchor = { mmX: p.mmX, mmY: p.mmY, x: m.x, y: m.y };
    const { pxPerMm, onZoomGesture: zoomTo } = live.current;
    // Same zoom (or at a limit): only the midpoint moved, so pan now. Otherwise the zoom's redraw pans.
    if (Math.abs(zoom - pxPerMm) < 1e-6 || !zoomTo) applyAnchor();
    else zoomTo(zoom, { x: m.x, y: m.y });
  };

  // Pinch bookkeeping runs on the frame in the capture phase, so it sees every finger anywhere in the frame
  // (on the drawing or in the margin around it) before the drawing's own handlers run.
  const trackTouchDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    paint.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Hold the finger on the element it landed on, so its pointerup comes back through the frame even when it
    // lifts off outside: a finger left in `touches` would turn the next single touch into a pinch. A finger
    // that lands on the drawing is captured again by the drawing below (same element, no capture change).
    const target = e.target as Element;
    if (target.hasPointerCapture && !target.hasPointerCapture(e.pointerId)) target.setPointerCapture(e.pointerId);
    if (paint.touches.size === 2 && !paint.pinch) {
      e.preventDefault();
      startPinch(); // cancels a stroke under way and sets pinchLock, so the drawing ignores this finger
    }
  };

  const trackTouchMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!paint.touches.has(e.pointerId)) return;
    paint.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = paint.pinch;
    if (p && (p.ids[0] === e.pointerId || p.ids[1] === e.pointerId) && !p.raf) p.raf = requestAnimationFrame(pinchFrame);
  };

  // pointerup and pointercancel only: lostpointercapture would also fire when the drawing takes over a capture.
  const trackTouchUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!paint.touches.delete(e.pointerId)) return;
    const p = paint.pinch;
    if (p && (p.ids[0] === e.pointerId || p.ids[1] === e.pointerId)) {
      cancelAnimationFrame(p.raf);
      paint.pinch = null;
      paint.anchor = null;
      // The one redraw at the end of the pinch, spread over the next few frames. It starts next frame, so a zoom
      // still waiting to render comes first (its own full redraw then clears the scale and cancels this).
      if (paint.scaled) startSettle();
    }
    if (paint.touches.size === 0) paint.pinchLock = false;
  };

  /** Page position of the frame's corner, inside its border. */
  const frameCorner = (f: HTMLElement) => {
    const box = f.getBoundingClientRect();
    return { left: box.left + f.clientLeft, top: box.top + f.clientTop };
  };

  /** Page position of the frame's corner while the Ruler is on, to tell what its bands hide; null when it is off. */
  const readRulerOrigin = (): Stroke["ruler"] => {
    const f = frameRef.current;
    return ruler && f ? frameCorner(f) : null;
  };

  /** The frame's visible box on the page, without its scrollbars: what of the drawing a pointer can see. */
  const readClip = (): Stroke["clip"] => {
    const f = frameRef.current;
    if (!f) return null;
    const { left, top } = frameCorner(f);
    return { left, top, right: left + f.clientWidth, bottom: top + f.clientHeight };
  };

  /** A mouse or pen over the grid with no button down (`onAim`). */
  const aim = (e: React.PointerEvent<HTMLDivElement>, to: (cell: number) => void) => {
    const v = paint.view;
    if (!v) return;
    const origin = readRulerOrigin();
    if (origin && underRulerBand(e.clientX, e.clientY, origin)) return to(-1);
    const rect = e.currentTarget.getBoundingClientRect();
    to(pointToCell(live.current.layout, v, e.clientX - rect.left, e.clientY - rect.top));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // A second finger (pinch started by the frame), a third finger, or a finger left down after a pinch.
    if (paint.pinch || paint.pinchLock) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (mode === "pan") {
      const el = frameRef.current;
      if (paint.pan || !el) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      paint.pan = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
      return;
    }
    if (disabled || paint.stroke) return;
    // Under a Ruler band the bead is hidden, so a press there paints nothing (and neither does a move over one, below).
    // The frame's corner is read once here, with the rest, so a move costs no forced layout.
    const rulerOrigin = readRulerOrigin();
    if (rulerOrigin && underRulerBand(e.clientX, e.clientY, rulerOrigin)) return;
    e.preventDefault();
    if (onArrow || onAim) frameRef.current?.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    // Read once; read again only if the frame scrolls during the stroke (no forced layout per move).
    const rect = e.currentTarget.getBoundingClientRect();
    const clip = onAim ? readClip() : null;
    const s: Stroke = { pointerId: e.pointerId, left: rect.left, top: rect.top, last: -1, stale: false, ruler: rulerOrigin, clip };
    paint.stroke = s;
    probe.stroke(true);
    const cell = cellAt(s, e);
    s.last = cell;
    onStroke("start", cell, e.altKey ? "subtract" : e.shiftKey ? "add" : undefined);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paint.pinch) return; // the frame drives the pinch
    const pan = paint.pan;
    if (pan) {
      const el = frameRef.current;
      if (pan.pointerId !== e.pointerId || !el) return;
      el.scrollLeft = pan.left - (e.clientX - pan.x);
      el.scrollTop = pan.top - (e.clientY - pan.y);
      return;
    }
    const s = paint.stroke;
    if (!s && onAim && e.pointerType !== "touch") return aim(e, onAim);
    if (!s || s.pointerId !== e.pointerId) return;
    const t0 = performance.now();
    // Coalesced events keep fast drags smooth; Safari before 18 lacks them (feature-detect).
    const events = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    const points = events.length ? events : [e.nativeEvent];
    for (const p of points) {
      // A move to no cell does nothing to painting. Aiming is told of it, so the preview goes.
      const cell = cellAt(s, p);
      if (cell !== s.last && (onAim || cell >= 0)) {
        s.last = cell;
        onStroke("move", cell);
      }
    }
    probe.move(performance.now() - t0);
  };

  // pointerup, pointercancel and lostpointercapture all land here; a second call for the same pointer is a no-op.
  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paint.pan?.pointerId === e.pointerId) paint.pan = null;
    const s = paint.stroke;
    if (!s || s.pointerId !== e.pointerId) return;
    paint.stroke = null;
    probe.stroke(false);
    // Aiming places where it is released, so the release is read itself: no move need come before it.
    onStroke("end", onAim ? cellAt(s, e) : s.last);
  };

  const onPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = paint.stroke;
    if (!onAim || s?.pointerId !== e.pointerId) return endPointer(e);
    paint.stroke = null;
    probe.stroke(false);
    onStroke("cancel", -1);
  };

  const onPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch" && !paint.stroke) onAim?.(-1);
  };

  // --- "Move image" -------------------------------------------------------------------------------------
  const onImageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paint.pinch || paint.pinchLock || !reference) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y, scale } = reference;
    paint.imageDrag = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, start: { x, y, scale } };
  };

  const onImageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = paint.imageDrag;
    if (paint.pinch || !drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.x) / pxPerMm;
    const dy = (e.clientY - drag.y) / pxPerMm;
    onReferenceAdjust?.(() => moveReference(drag.start, dx, dy));
  };

  const endImageDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paint.imageDrag?.pointerId === e.pointerId) paint.imageDrag = null;
  };

  // Added by hand: React's wheel listener is passive, so it could not keep the frame from scrolling.
  const movingImage = onReferenceAdjust != null;
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !movingImage) return;
    const onWheel = (e: WheelEvent) => {
      const { onReferenceAdjust: adjust, pxPerMm } = live.current;
      const rect = drawingRef.current?.getBoundingClientRect();
      if (!adjust || !rect) return;
      e.preventDefault();
      const delta = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * WHEEL_LINE_PX : e.deltaY;
      const anchor = { x: (e.clientX - rect.left - FRAME_PAD) / pxPerMm, y: (e.clientY - rect.top - FRAME_PAD) / pxPerMm };
      adjust((placement) => scaleReference(placement, Math.exp(-delta * WHEEL_SCALE_RATE), anchor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      // A drag cut short by the mode ending gets no pointerup, and a later pinch must not undo it.
      paint.imageDrag = null;
    };
  }, [movingImage, paint]);

  const content = { w: Math.max(drawing.width, frame.w), h: Math.max(drawing.height, frame.h) };

  return (
    <div className={cn("relative min-h-0 min-w-0", className)}>
      <div
        ref={setFrameRef}
        role="region"
        aria-label={t("designs.editor.gridRegion")}
        tabIndex={0}
        onScroll={onScroll}
        onKeyDown={onCursor ? onKeyDown : undefined}
        onPointerDownCapture={onZoomGesture ? trackTouchDown : undefined}
        onPointerMoveCapture={onZoomGesture ? trackTouchMove : undefined}
        onPointerUpCapture={onZoomGesture ? trackTouchUp : undefined}
        onPointerCancelCapture={onZoomGesture ? trackTouchUp : undefined}
        className={cn(
          "peer absolute inset-0 overflow-auto overscroll-contain bg-canvas outline-none [scrollbar-gutter:stable]",
          // Pinch on: a pinch in the margin around a small drawing must not zoom the page (R12). One finger still scrolls.
          onZoomGesture && "touch-pan-x touch-pan-y",
        )}
      >
        <div className="relative" style={{ width: content.w, height: content.h }}>
          {/* Before the canvases, so it lies under them. Clipped to the content: it never adds scroll room. */}
          {reference && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              <img
                data-reference-image=""
                src={reference.url}
                alt=""
                draggable={false}
                className="absolute max-w-none origin-top-left"
                style={{
                  left: offX + FRAME_PAD + reference.x * pxPerMm,
                  top: offY + FRAME_PAD + reference.y * pxPerMm,
                  opacity: reference.opacity,
                  // `scale` is millimetres per image pixel, so the picture's own size need not be known.
                  transform: `scale(${reference.scale * pxPerMm})`,
                }}
              />
            </div>
          )}
          {/* The visible area. Sticky, so it stays put while the frame scrolls under it (R18). */}
          {/* overflow-hidden: a pinch's scaled canvases (scaleRef) must not grow the frame's scroll area. */}
          <div className="sticky top-0 left-0 overflow-hidden" style={{ width: frame.w, height: frame.h }}>
            <div ref={scaleRef} className="absolute inset-0 origin-top-left">
              <canvas ref={canvasRef} role="img" aria-label={label} aria-describedby={summaryId} className="absolute inset-0 size-full" />
              <canvas ref={guideRef} aria-hidden data-grid-overlay="" className="pointer-events-none absolute inset-0 size-full" />
            </div>
          </div>
          <div
            ref={drawingRef}
            data-grid-drawing=""
            className={cn(
              "absolute touch-none select-none",
              mode === "pan" ? "cursor-grab active:cursor-grabbing" : disabled ? "cursor-not-allowed" : "cursor-crosshair",
            )}
            style={{ left: offX, top: offY, width: drawing.width, height: drawing.height }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={onPointerCancel}
            onPointerLeave={onPointerLeave}
            onLostPointerCapture={endPointer}
          />
          {/* "Move image": over the drawing, so no pointer reaches the beads. */}
          {reference && onReferenceAdjust && (
            <div
              data-reference-move=""
              aria-hidden
              className="absolute inset-0 cursor-move touch-none select-none"
              onPointerDown={onImageDown}
              onPointerMove={onImageMove}
              onPointerUp={endImageDrag}
              onPointerCancel={endImageDrag}
              onLostPointerCapture={endImageDrag}
            />
          )}
        </div>
      </div>
      {/* The focus ring sits above the canvas, which would otherwise cover the frame's own ring. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 ring-ring/50 ring-inset peer-focus-visible:ring-3" />
      <p id={summaryId} className="sr-only">
        {summary}
      </p>
    </div>
  );
});
