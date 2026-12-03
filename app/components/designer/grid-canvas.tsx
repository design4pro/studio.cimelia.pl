import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import type { StitchLayout } from "~/lib/beading/layout";
import { CANVAS_TOKEN_FALLBACKS, readCanvasTokens, toCanvasColor, type CanvasTokens } from "~/lib/designer/canvas-colors";
import { backingSize, cellRect, drawingSize, FRAME_PAD, pointToCell, visibleCells, type View } from "~/lib/designer/canvas-view";
import { cn } from "~/lib/utils";
import { probe } from "./perf-probe";
import type { BeadShapeForDesign } from "./types";

export type StrokePhase = "start" | "move" | "end";

export type GridCanvasProps = {
  layout: StitchLayout;
  shape: BeadShapeForDesign;
  /** Palette index per cell, -1 = empty. A new array after every change; never changed in place. */
  cells: Int8Array;
  /** Hex per palette index. */
  colors: string[];
  /** Zoom: CSS px per mm. */
  pxPerMm: number;
  /** A guide line every n cells (loom: rows and columns; stringing: 0, none). */
  guideEvery?: number;
  /** No painting (empty palette): pointer input is ignored. */
  disabled?: boolean;
  onStroke: (phase: StrokePhase, cell: number) => void;
  /** Accessible name of the canvas, e.g. "Bead grid, 13 columns by 128 rows". */
  label: string;
  /** Accessible summary, e.g. "1204 beads in 5 colours, 460 empty cells". From the deferred stats. */
  summary: string;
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

/**
 * One bead, `w` × `h` device pixels: a rounded rectangle inset by 6 % of the short side (round beads:
 * radius 45 %, cylinders 14 %), with a 1-device-pixel outline when `edge` is given. Below 4 px a bead
 * is a plain block: a rounded shape that small is only blur.
 */
function drawSprite(w: number, h: number, fill: string, edge: string | null, shape: BeadShapeForDesign): Sprite {
  const c = document.createElement("canvas");
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = c.getContext("2d")!;
  g.fillStyle = fill;
  const short = Math.min(w, h);
  if (short < 4) {
    g.fillRect(0, 0, w, h);
    return c;
  }
  const gap = short * 0.06;
  const bw = w - 2 * gap;
  const bh = h - 2 * gap;
  const r = Math.min(bw, bh) * (shape === "round" ? 0.45 : 0.14);
  roundRectPath(g, gap, gap, bw, bh, r);
  g.fill();
  if (edge) {
    g.lineWidth = 1;
    g.strokeStyle = edge;
    roundRectPath(g, gap + 0.5, gap + 0.5, bw - 1, bh - 1, r - 0.5);
    g.stroke();
  }
  return c;
}

type Stroke = { pointerId: number; left: number; top: number; last: number; stale: boolean };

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
 */
export const GridCanvas = memo(function GridCanvas({
  layout,
  shape,
  cells,
  colors,
  pxPerMm,
  guideEvery = 10,
  disabled,
  onStroke,
  label,
  summary,
  ref,
  className,
}: GridCanvasProps) {
  const { t } = useTranslation();
  const summaryId = useId();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const guideRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<HTMLDivElement>(null);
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
  const live = useRef({ layout, shape, cells, colors, pxPerMm, guideEvery, frame, offX, offY });
  live.current = { layout, shape, cells, colors, pxPerMm, guideEvery, frame, offX, offY };

  const paint = useRef({
    /** The view the canvas currently shows. Changed-cell painting uses it, so it matches the pixels. */
    view: null as View | null,
    /** Palette index of every cell as last painted. */
    painted: new Int8Array(0),
    tokens: CANVAS_TOKEN_FALLBACKS as CanvasTokens,
    fills: [] as string[],
    sprites: new Map<number, Sprite>(),
    /** What the last full redraw was drawn with, to tell which prop changes need one. */
    drawn: null as null | { layout: StitchLayout; shape: string; colorsKey: string; pxPerMm: number; guideEvery: number; w: number; h: number },
    cells: null as Int8Array | null,
    scrollRaf: 0,
    stroke: null as Stroke | null,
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

  /** Sprite for palette index `color` (-1 = empty) at `w` × `h` device pixels; built on first use. */
  const sprite = (color: number, w: number, h: number): Sprite => {
    const key = (color + 1) * 1e8 + w * 1e4 + h;
    let s = paint.sprites.get(key);
    if (!s) {
      const fill = color >= 0 && color < paint.fills.length ? paint.fills[color] : paint.tokens.beadEmpty;
      const edge = color >= 0 && color < paint.fills.length ? paint.tokens.edge : null;
      s = drawSprite(w, h, fill, edge, live.current.shape);
      paint.sprites.set(key, s);
    }
    return s;
  };

  const drawGuides = (v: View) => {
    const g = guideRef.current?.getContext("2d");
    if (!g) return;
    const { layout, guideEvery, cells } = live.current;
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    if (!guideEvery || cells.length === 0) return;
    const b0 = layout.box(0);
    const cols = Math.round(layout.width / b0.w);
    const rows = Math.round(layout.height / b0.h);
    if (cols * rows !== cells.length) return; // guides are for the loom grid only
    const first = cellRect(layout, v, 0);
    const last = cellRect(layout, v, cells.length - 1);
    const top = first.y;
    const left = first.x;
    const bottom = last.y + last.h;
    const right = last.x + last.w;
    const lw = Math.max(1, Math.round(v.dpr));
    const half = Math.floor(lw / 2);
    g.fillStyle = paint.tokens.guide;
    for (let c = guideEvery; c < cols; c += guideEvery) {
      const x = cellRect(layout, v, c).x - half;
      if (x + lw > 0 && x < g.canvas.width) g.fillRect(x, top, lw, bottom - top);
    }
    for (let r = guideEvery; r < rows; r += guideEvery) {
      const y = cellRect(layout, v, r * cols).y - half;
      if (y + lw > 0 && y < g.canvas.height) g.fillRect(left, y, right - left, lw);
    }
  };

  /** Clears the canvas and draws every visible cell, then the guide lines. */
  const fullRedraw = (reason: string) => {
    const canvas = canvasRef.current;
    const guide = guideRef.current;
    const v = readView();
    if (!canvas || !guide || !v) return;
    const t0 = performance.now();
    const { layout, cells } = live.current;
    const { width, height } = backingSize(v);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = guide.width = width;
      canvas.height = guide.height = height;
    }
    const prev = paint.view;
    if (prev && (prev.pxPerMm !== v.pxPerMm || prev.dpr !== v.dpr)) paint.sprites.clear();
    const g = canvas.getContext("2d")!;
    g.clearRect(0, 0, width, height);
    const visible = visibleCells(layout, v);
    for (let k = 0; k < visible.length; k++) {
      const i = visible[k];
      const r = cellRect(layout, v, i);
      g.drawImage(sprite(cells[i], r.w, r.h), r.x, r.y);
    }
    if (paint.painted.length !== cells.length) paint.painted = new Int8Array(cells.length);
    paint.painted.set(cells);
    paint.cells = cells;
    paint.view = v;
    drawGuides(v);
    probe.fullRedraw(visible.length, performance.now() - t0, reason);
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
    const { layout, cells } = live.current;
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
        g.drawImage(sprite(cells[i], r.w, r.h), r.x, r.y);
        n++;
      }
    }
    paint.view = v;
    drawGuides(v);
    probe.fullRedraw(n, performance.now() - t0, "scroll-strip");
  };

  /** Repaints only the cells whose colour differs from what was last painted. */
  const paintChanged = () => {
    const canvas = canvasRef.current;
    const v = paint.view;
    const { layout, cells } = live.current;
    if (!canvas || !v || paint.painted.length !== cells.length) return fullRedraw("cells");
    if (paint.checkDpr("paint")) return;
    const g = canvas.getContext("2d")!;
    const p = paint.painted;
    const cw = canvas.width;
    const ch = canvas.height;
    let n = 0;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === p[i]) continue;
      p[i] = cells[i];
      const r = cellRect(layout, v, i);
      if (r.x + r.w <= 0 || r.y + r.h <= 0 || r.x >= cw || r.y >= ch) continue;
      g.clearRect(r.x, r.y, r.w, r.h);
      g.drawImage(sprite(cells[i], r.w, r.h), r.x, r.y);
      n++;
    }
    paint.cells = cells;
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
    const ro = new ResizeObserver(onFrameResize);
    ro.observe(el);

    // Theme: the switcher toggles `dark` on <html>. Re-read the tokens and redraw if they changed.
    const mo = new MutationObserver(() => {
      const next = readCanvasTokens(getComputedStyle(el));
      const cur = paint.tokens;
      if (next.beadEmpty === cur.beadEmpty && next.guide === cur.guide && next.edge === cur.edge) return;
      paint.tokens = next;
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
    };
    // Mount only: everything else is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Paint after each render -----------------------------------------------------------------------
  // A layout effect, so in probe mode (flushSync) the paint is inside the pointer handler's time.
  const colorsKey = colors.join("|");
  useLayoutEffect(() => {
    const d = paint.drawn;
    const needFull =
      !d ||
      d.layout !== layout ||
      d.shape !== shape ||
      d.colorsKey !== colorsKey ||
      d.pxPerMm !== pxPerMm ||
      d.guideEvery !== guideEvery ||
      d.w !== frame.w ||
      d.h !== frame.h;
    if (needFull) {
      if (d && (d.colorsKey !== colorsKey || d.shape !== shape)) {
        paint.sprites.clear();
      }
      paint.fills = colors.map((c) => toCanvasColor(c, CANVAS_TOKEN_FALLBACKS.beadEmpty));
      if (d && d.pxPerMm !== pxPerMm) keepViewOnZoom(d.pxPerMm);
      fullRedraw(!d ? "load" : d.pxPerMm !== pxPerMm ? "zoom" : d.w !== frame.w || d.h !== frame.h ? "resize" : "props");
      if (paint.view) paint.drawn = { layout, shape, colorsKey, pxPerMm, guideEvery, w: frame.w, h: frame.h };
    } else if (paint.cells !== cells) {
      paintChanged();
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
      if (!el || !v || (el.scrollLeft - offX === v.scrollLeft && el.scrollTop - offY === v.scrollTop)) return;
      const t0 = performance.now();
      scrollRedraw();
      probe.scrollFrame(performance.now() - t0);
    });
  };

  // --- Pointer input -----------------------------------------------------------------------------------
  // All in CSS pixels from the drawing element's corner, so the pixel ratio plays no part.
  const cellAt = (s: Stroke, e: { clientX: number; clientY: number }) => {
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

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || paint.stroke || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // Read once; read again only if the frame scrolls during the stroke (no forced layout per move).
    const rect = e.currentTarget.getBoundingClientRect();
    const s: Stroke = { pointerId: e.pointerId, left: rect.left, top: rect.top, last: -1, stale: false };
    paint.stroke = s;
    probe.stroke(true);
    const cell = cellAt(s, e);
    s.last = cell;
    onStroke("start", cell);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = paint.stroke;
    if (!s || s.pointerId !== e.pointerId) return;
    const t0 = performance.now();
    // Coalesced events keep fast drags smooth; Safari before 18 lacks them (feature-detect).
    const events = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [];
    const points = events.length ? events : [e.nativeEvent];
    for (const p of points) {
      const cell = cellAt(s, p);
      if (cell !== s.last && cell >= 0) {
        s.last = cell;
        onStroke("move", cell);
      }
    }
    probe.move(performance.now() - t0);
  };

  const endStroke = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = paint.stroke;
    if (!s || s.pointerId !== e.pointerId) return;
    paint.stroke = null;
    probe.stroke(false);
    onStroke("end", s.last);
  };

  const content = { w: Math.max(drawing.width, frame.w), h: Math.max(drawing.height, frame.h) };

  return (
    <div className={cn("relative min-h-0 min-w-0", className)}>
      <div
        ref={setFrameRef}
        role="region"
        aria-label={t("designs.editor.gridRegion")}
        tabIndex={0}
        onScroll={onScroll}
        className="peer absolute inset-0 overflow-auto overscroll-contain bg-canvas outline-none [scrollbar-gutter:stable]"
      >
        <div className="relative" style={{ width: content.w, height: content.h }}>
          {/* The visible area. Sticky, so it stays put while the frame scrolls under it (R18). */}
          <div className="sticky top-0 left-0" style={{ width: frame.w, height: frame.h }}>
            <canvas ref={canvasRef} role="img" aria-label={label} aria-describedby={summaryId} className="absolute inset-0 size-full" />
            <canvas ref={guideRef} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
          </div>
          <div
            ref={drawingRef}
            data-grid-drawing=""
            className={cn("absolute touch-none select-none", disabled ? "cursor-not-allowed" : "cursor-crosshair")}
            style={{ left: offX, top: offY, width: drawing.width, height: drawing.height }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            onLostPointerCapture={endStroke}
          />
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
