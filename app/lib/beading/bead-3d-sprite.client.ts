// Browser only (Canvas 2D). Paints the still sprite of `bead-3d-sprite.ts` into a canvas: the Bead 3D view's fallback when
// WebGL2 is not available or its context is lost (ADR 0013, Q5). It lives in the lazy chunk of `bead-3d.client.ts`, which is
// the only module that imports it (guarded by test/bead-3d-server-free.test.ts).
import type { Bead3dSpec } from "./bead-3d";
import { type BeadSprite, beadSprite, type SpriteFill } from "./bead-3d-sprite";

export type BeadSpriteHandle = {
  /** Stops redrawing and removes the canvas. Safe to call twice. */
  dispose: () => void;
};

function fillStyle(ctx: CanvasRenderingContext2D, fill: SpriteFill): string | CanvasGradient {
  if (fill.kind === "solid") return fill.color;
  const gradient = ctx.createLinearGradient(fill.from.x, fill.from.y, fill.to.x, fill.to.y);
  for (const stop of fill.stops) gradient.addColorStop(stop.at, stop.color);
  return gradient;
}

/** Paints the shapes of `sprite`, in order, into a context whose units are the sprite's px. */
export function paintSprite(ctx: CanvasRenderingContext2D, sprite: BeadSprite): void {
  for (const shape of sprite.shapes) {
    ctx.globalAlpha = shape.alpha;
    ctx.fillStyle = fillStyle(ctx, shape.fill);
    ctx.beginPath();
    if (shape.kind === "ellipse") {
      ctx.ellipse(shape.center.x, shape.center.y, shape.rx, shape.ry, shape.rotation, 0, Math.PI * 2);
    } else {
      shape.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Draws the still sprite of `spec` in a canvas appended to `host` (which sets the size: the canvas fills it), labelled for a
 * screen reader as an image. Throws when no 2D context can be made.
 */
export function mountBeadSprite(host: HTMLElement, spec: Bead3dSpec, opts: { label: string }): BeadSpriteHandle {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", opts.label);
  // Tells a renderer apart for a test or a bug report: the picture here does not turn.
  canvas.dataset.view = "sprite";
  canvas.style.cssText = "display:block;width:100%;height:100%";
  host.appendChild(canvas);

  const draw = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = host.clientWidth || 300;
    const height = host.clientHeight || 225;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    paintSprite(ctx, beadSprite(spec, { width, height }));
  };
  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(host);
  return {
    dispose: () => {
      observer.disconnect();
      canvas.remove();
    },
  };
}
