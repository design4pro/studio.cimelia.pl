// PROTOTYPE (issue #150) variant D: Canvas 2D "fake 3D". One shaded sprite per (colour in use x 12 light angles x 2 hole
// directions), baked per pixel from an analytic bead surface (barrel + rounded ends), then one drawImage per bead.
// No WebGL, no dependency; the camera cannot tilt, only the light moves (drag = turn the light).
import { useEffect, useRef } from "react";
import { attachOrbit, FINISH_MATERIAL, makeOrbit, type SceneSpec, type StageProps } from "./model";

const K = 12;

function bake(spec: SceneSpec, hex: string, rot: boolean, k: number, scale: number): HTMLCanvasElement {
  const f = FINISH_MATERIAL[spec.finish];
  const Lh = spec.length / 2;
  const Dh = spec.diameter / 2;
  const cr = spec.shape === "round" ? Math.min(Lh, Dh) * 0.92 : spec.diameter * 0.12;
  const w = Math.ceil((rot ? spec.diameter : spec.length) * scale) + 2;
  const h = Math.ceil((rot ? spec.length : spec.diameter) * scale) + 2;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) return cv;
  const img = ctx.createImageData(w, h);
  const col = [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  const a = (k / K) * Math.PI * 2;
  const Lx = 0.4 * Math.cos(a);
  const Ly = 0.4 * Math.sin(a) + 0.35;
  const Ll = Math.hypot(Lx, Ly, 1);
  const L = [Lx / Ll, Ly / Ll, 1 / Ll];
  const shine = 8 + (1 - f.roughness) * 220;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      // screen mm from the sprite centre, y up; then into the bead frame (hole along local x)
      const sx = (px + 0.5 - w / 2) / scale;
      const sy = -(py + 0.5 - h / 2) / scale;
      const lx = rot ? sy : sx;
      const ly = rot ? -sx : sy;
      // rounded-box SDF in mm
      const qx = Math.abs(lx) - (Lh - cr);
      const qy = Math.abs(ly) - (Dh - cr);
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - cr;
      const cover = Math.max(0, Math.min(1, 0.5 - sd * scale));
      if (cover <= 0) continue;
      // normal: barrel across (y), rounded ends along (x)
      const v = Math.max(-0.999, Math.min(0.999, ly / Dh));
      const e = Math.max(0, Math.abs(lx) - (Lh - cr)) / cr;
      const nxl = Math.sign(lx) * Math.min(0.999, e);
      let nz = Math.sqrt(Math.max(0, 1 - v * v)) * Math.sqrt(Math.max(0, 1 - nxl * nxl));
      let nx = nxl;
      let ny = v;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      // local normal to screen
      const snx = rot ? -ny : nx;
      const sny = rot ? nx : ny;
      const nd = Math.max(0, snx * L[0] + sny * L[1] + nz * L[2]);
      const hx = L[0];
      const hy = L[1];
      const hz = L[2] + 1;
      const hl = Math.hypot(hx, hy, hz);
      const nh = Math.max(0, (snx * hx + sny * hy + nz * hz) / hl);
      const fres = 0.04 + 0.96 * (1 - nz) ** 5;
      const spec_ = (nh ** shine) * (0.4 + (1 - f.roughness) * 2.2);
      for (let c = 0; c < 3; c++) {
        const diffuse = (1 - f.metalness) * col[c] * (0.3 + nd * 0.9);
        const sp = (spec_ + fres * (0.25 + (1 - f.roughness) * 0.6)) * (1 - f.tint + f.tint * col[c] * 1.3);
        const lin = diffuse + sp + f.clearcoat * 0.4 * (nh ** 300);
        const o = lin / (lin + 0.9) * 1.55;
        img.data[(py * w + px) * 4 + c] = Math.min(255, 255 * o ** (1 / 2.2));
      }
      img.data[(py * w + px) * 4 + 3] = 255 * cover * f.opacity;
    }
  ctx.putImageData(img, 0, 0);
  return cv;
}

export default function SpriteStage({ scene: spec, animate, onFirstFrame, onError }: StageProps) {
  const host = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = host.current;
    if (!cv) return;
    try {
      const dpr = Math.min(devicePixelRatio, 2);
      const w = cv.clientWidth || 600;
      const h = cv.clientHeight || 400;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const scale = Math.min(cv.width / (spec.width + spec.diameter * 1.2), cv.height / (spec.height + spec.diameter * 1.2));
      const rot = spec.instances[2] !== 0;
      const used = [...new Set(spec.colorIdx)];
      const sprites = new Map<number, HTMLCanvasElement[]>();
      for (const ci of used) sprites.set(ci, Array.from({ length: K }, (_, k) => bake(spec, spec.palette[ci], rot, k, scale)));
      const ctx = cv.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      const orbit = makeOrbit(animate, spec.single);
      let first = true;
      let raf = 0;
      let last = performance.now();
      const draw = () => {
        const ang = (orbit.yaw + orbit.t * 0.8) / (Math.PI * 2);
        const k = (((Math.floor((ang - Math.floor(ang)) * K)) % K) + K) % K;
        ctx.clearRect(0, 0, cv.width, cv.height);
        for (let i = 0; i < spec.count; i++) {
          const s = sprites.get(spec.colorIdx[i])?.[k];
          if (!s) continue;
          const x = Math.round(cv.width / 2 + spec.instances[i * 3] * scale - s.width / 2);
          const y = Math.round(cv.height / 2 - spec.instances[i * 3 + 1] * scale - s.height / 2);
          ctx.drawImage(s, x, y);
        }
        if (first) {
          first = false;
          requestAnimationFrame(() => onFirstFrame());
        }
      };
      const loop = (now: number) => {
        orbit.t += (now - last) / 1000;
        last = now;
        draw();
        raf = requestAnimationFrame(loop);
      };
      orbit.onChange = () => {
        if (!animate) draw();
      };
      const off = attachOrbit(cv, orbit);
      if (animate) raf = requestAnimationFrame(loop);
      else draw();
      return () => {
        cancelAnimationFrame(raf);
        off();
      };
    } catch (e) {
      onError(e);
    }
  }, [spec, animate, onFirstFrame, onError]);
  return <canvas ref={host} className="size-full" style={{ touchAction: "none" }} />;
}
