// In-page harness for the 2b.0c canvas probes (plan rev 4, step 2b.0c; R12, R22, R23, B19).
// Mounts the real `GridCanvas` (app/components/designer/grid-canvas.tsx) on any page of a LOCAL dev server
// (the probes use /login, no sign-in), with a tiny editor around it, and records every callback.
//
// Loaded through Vite from the page, so `react` resolves to the same pre-bundled copy the app uses:
//   const h = await page.evaluate(async (o) => (await import('/e2e/designer-probes/canvas-harness.mjs')).mount(o), opts);
// Then drive it through `window.__h` (see `api` below). No network, no user data.
import { createElement as h, useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { GridCanvas } from "/app/components/designer/grid-canvas.tsx";
import { stitchLayout } from "/app/lib/beading/stitches/index.ts";
import { probe } from "/app/components/designer/perf-probe.ts";

const COLORS = ["#c0392b", "#2980b9", "#27ae60"];

/**
 * opts: { cols, rows, pxPerMm, fill (bool: start with every cell coloured), pinch (bool: pass onZoomGesture), cursorKeys (bool: pass onCursor),
 *         mode ("paint" | "pan"), role (override the frame's role attribute after mount, e.g. "application"),
 *         probe (bool: turn on perf-probe; read window.__h.probe.summary()),
 *         box: { left, top, width, height } in CSS px (where the canvas sits; default the whole viewport) }
 */
export function mount(opts = {}) {
  const o = { cols: 10, rows: 20, pxPerMm: 8, pinch: true, cursorKeys: true, mode: "paint", role: null, ...opts };
  document.getElementById("__probe_root")?.remove();
  const host = document.createElement("div");
  host.id = "__probe_root";
  const b = o.box ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
  Object.assign(host.style, {
    position: "fixed", left: b.left + "px", top: b.top + "px", width: b.width + "px", height: b.height + "px",
    zIndex: 2147483000, background: "white",
  });
  document.body.appendChild(host);

  const log = [];
  const t0 = performance.now();
  const rec = (kind, ...args) => log.push({ t: Math.round(performance.now() - t0), kind, args });
  const api = { log, state: null, set: null, opts: o, zoomMs: [], probe };
  if (o.probe) probe.enable();

  function Harness() {
    const layout = useMemo(() => stitchLayout({ stitch: "loom", cols: o.cols, rows: o.rows, beadW: 1.3, beadH: 1.6 }), []);
    const [cells, setCells] = useState(() => { const a = new Int8Array(o.cols * o.rows).fill(-1); if (o.fill) for (let i = 0; i < a.length; i++) a[i] = i % 3; return a; });
    const [pxPerMm, setZoom] = useState(o.pxPerMm);
    const [cursor, setCursor] = useState(null);
    const [mode, setMode] = useState(o.mode);
    // A stroke paints colour 0; "cancel" puts back the cells as they were at "start" (what the editor does).
    const [snap, setSnap] = useState(null);
    api.state = { cells, pxPerMm, cursor, mode, painted: cells.reduce((n, c) => n + (c >= 0 ? 1 : 0), 0) };
    api.set = { zoom: (z) => flushSync(() => setZoom(z)), mode: (m) => flushSync(() => setMode(m)), clear: () => flushSync(() => setCells(new Int8Array(o.cols * o.rows).fill(-1))) };

    const onStroke = useCallback((phase, cell) => {
      rec("stroke", phase, cell);
      if (phase === "start") {
        setCells((c) => { setSnap(c); const n = c.slice(); if (cell >= 0) n[cell] = 0; return n; });
      } else if (phase === "move") {
        setCells((c) => { const n = c.slice(); if (cell >= 0) n[cell] = 0; return n; });
      } else if (phase === "cancel") {
        setSnap((s) => { if (s) setCells(s); return null; });
      } else setSnap(null);
    }, []);
    const onCursor = useCallback((cell, reason) => { rec("cursor", cell, reason); setCursor(cell); }, []);
    // One pinch zoom step, timed: the React commit and the canvas's full redraw run inside flushSync (B19 first look).
    const onZoomGesture = useCallback((z, anchor) => {
      rec("zoom", z, anchor);
      const t = performance.now();
      flushSync(() => setZoom(z));
      api.zoomMs.push(performance.now() - t);
    }, []);

    return h(GridCanvas, {
      layout, shape: "round", cells, colors: COLORS, pxPerMm, guideEvery: 10, onStroke,
      label: `Bead grid, ${o.cols} columns by ${o.rows} rows`, summary: "probe",
      cursor, mode,
      onCursor: o.cursorKeys ? onCursor : undefined,
      onZoomGesture: o.pinch ? onZoomGesture : undefined,
      className: "absolute inset-0",
    });
  }

  const root = createRoot(host);
  flushSync(() => root.render(h(Harness)));
  const frame = host.querySelector("[tabindex='0']");
  if (o.role) frame.setAttribute("role", o.role);
  api.unmount = () => { root.unmount(); host.remove(); };
  api.frame = frame;
  window.__h = api;
  return { ok: true, frameRole: frame.getAttribute("role") };
}
