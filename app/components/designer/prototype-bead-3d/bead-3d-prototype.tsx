// PROTOTYPE (issue #150), throwaway. Route: /prototype/bead-3d (?variant=A|B|C|D).
// QUESTION: can the Design editor show 3D bead renders instead of / next to the flat colour grid; cost, fallbacks, stitches?
// ASSUMPTION: one bead geometry + one Finish per Design; stitch layout from the real `stitchLayout`; no persistence.
// Four structurally different renderers behind one switcher: A three.js, B react-three-fiber, C OGL, D Canvas 2D sprites.
// The 3D code lives in `*.client.tsx` modules: React Router drops those from the server (Worker) build.
import { type ComponentType, Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { DesignPreview } from "~/components/designer/design-preview";
import { Button } from "~/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { DESIGN_STITCHES, FINISHES, type DesignStitch, type Finish } from "~/lib/domain";
import { type BeadShape, buildScene, hasWebGL, SIZES, toPreview, makeCells, makePalette, type StageProps } from "./model";

const VARIANTS = {
  A: { name: "three.js", load: () => import("./three-stage.client") },
  B: { name: "react-three-fiber", load: () => import("./r3f-stage.client") },
  C: { name: "OGL", load: () => import("./ogl-stage.client") },
  D: { name: "Canvas 2D sprites", load: () => import("./sprite-stage.client") },
} as const;
type Key = keyof typeof VARIANTS;
const KEYS = Object.keys(VARIANTS) as Key[];

type Bench = { variant: string; count: number; importMs: number; firstFrameMs: number; frames: number; fps: number; p95Ms: number; maxMs: number };

class Boundary extends Component<{ onError: (e: unknown) => void; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  componentDidCatch(e: unknown) {
    this.props.onError(e);
  }
  render() {
    return this.state.bad ? null : this.props.children;
  }
}

function Stage({ variant, scene, animate, bench, onBench, onFail }: { variant: Key; scene: StageProps["scene"]; animate: boolean; bench: boolean; onBench: (b: Bench) => void; onFail: (e: unknown) => void }) {
  const [Comp, setComp] = useState<ComponentType<StageProps> | null>(null);
  const t = useRef({ t0: 0, imp: 0 });
  const [first, setFirst] = useState<number | null>(null);
  useEffect(() => {
    t.current.t0 = performance.now();
    let live = true;
    VARIANTS[variant]
      .load()
      .then((m) => {
        t.current.imp = performance.now() - t.current.t0;
        if (live) setComp(() => m.default as ComponentType<StageProps>);
      })
      .catch(onFail);
    return () => {
      live = false;
    };
  }, [variant, onFail]);
  const onFirstFrame = useCallback(() => {
    const ff = performance.now() - t.current.t0;
    setFirst(ff);
    if (!bench) return;
    // warm up 600 ms, then sample rAF deltas for 3 s
    setTimeout(() => {
      const d: number[] = [];
      let last = performance.now();
      const start = last;
      const tick = (now: number) => {
        d.push(now - last);
        last = now;
        if (now - start < 3000) requestAnimationFrame(tick);
        else {
          d.sort((a, b) => a - b);
          const sum = d.reduce((a, b) => a + b, 0);
          onBench({
            variant,
            count: scene.count,
            importMs: Math.round(t.current.imp),
            firstFrameMs: Math.round(ff),
            frames: d.length,
            fps: Math.round((d.length / sum) * 10000) / 10,
            p95Ms: Math.round(d[Math.floor(d.length * 0.95)] * 10) / 10,
            maxMs: Math.round(d[d.length - 1] * 10) / 10,
          });
        }
      };
      requestAnimationFrame(tick);
    }, 600);
  }, [bench, onBench, scene.count, variant]);
  return (
    <div className="relative size-full">
      {Comp ? (
        <Boundary onError={onFail}>
          <Comp scene={scene} animate={animate} onFirstFrame={onFirstFrame} onError={onFail} />
        </Boundary>
      ) : (
        <p className="p-4 text-sm text-muted-foreground">Loading renderer chunk...</p>
      )}
      <p className="pointer-events-none absolute bottom-2 left-2 rounded bg-background/80 px-2 py-0.5 font-mono text-xs">
        import {Math.round(t.current.imp)} ms | first frame {first == null ? "..." : `${Math.round(first)} ms`}
      </p>
    </div>
  );
}

export function Bead3dPrototype() {
  const [sp, setSp] = useSearchParams();
  const variant = (KEYS.includes(sp.get("variant") as Key) ? sp.get("variant") : "A") as Key;
  const stitch = (DESIGN_STITCHES as readonly string[]).includes(sp.get("stitch") ?? "") ? (sp.get("stitch") as DesignStitch) : "loom";
  const shape = (sp.get("shape") === "round" ? "round" : "cylinder") as BeadShape;
  const finish = ((FINISHES as readonly string[]).includes(sp.get("finish") ?? "") ? sp.get("finish") : "opaque") as Finish;
  const mode = sp.get("mode") === "single" ? "single" : "grid";
  const grid = Number(sp.get("grid") ?? 48) || 48;
  const colors = Number(sp.get("colors") ?? 62) || 62;
  const size = (SIZES as readonly string[]).includes(sp.get("size") ?? "") ? (sp.get("size") as (typeof SIZES)[number]) : "11/0";
  const bench = sp.get("bench") === "1";
  const set = (k: string, v: string) =>
    setSp(
      (p) => {
        const n = new URLSearchParams(p);
        n.set(k, v);
        return n;
      },
      { replace: true },
    );

  const [mounted, setMounted] = useState(false);
  const [gl, setGl] = useState(true);
  const [reduceOs, setReduceOs] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [results, setResults] = useState<Bench[]>([]);
  useEffect(() => {
    setMounted(true);
    setGl(sp.get("nogl") === "1" ? false : hasWebGL());
    setReduceOs(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, [sp]);
  const reduce = reduceOs || sp.get("reduce") === "1";
  const animate = !reduce || bench;

  const scene = useMemo(() => buildScene({ stitch, shape, finish, cols: grid, rows: grid, colors, single: mode === "single", size }), [stitch, shape, finish, grid, colors, mode, size]);
  const flat = useMemo(() => {
    const cells = makeCells(grid, grid, colors);
    return toPreview(grid, grid, cells, makePalette(colors));
  }, [grid, colors]);

  const needsGl = variant !== "D";
  const effective: Key = (needsGl && (!gl || failed)) ? "D" : variant;
  const onFail = useCallback((e: unknown) => setFailed(String((e as Error)?.message ?? e)), []);
  const onBench = useCallback((b: Bench) => {
    setResults((r) => [b, ...r].slice(0, 12));
    (window as unknown as { __bench: Bench }).__bench = b;
  }, []);
  useEffect(() => setFailed(null), [variant]);

  // switcher: arrows cycle variants (not while typing)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,[contenteditable],[role=combobox]")) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const i = KEYS.indexOf(variant) + (e.key === "ArrowRight" ? 1 : -1);
      set("variant", KEYS[(i + KEYS.length) % KEYS.length]);
    };
    addEventListener("keydown", h);
    return () => removeEventListener("keydown", h);
  });

  const tg = (label: string, key: string, value: string, items: readonly string[]) => (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => v && set(key, v)}>
        {items.map((i) => (
          <ToggleGroupItem key={i} value={i}>
            {i}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 p-4 pb-24">
      <header>
        <h1 className="text-xl font-semibold">Prototype: 3D bead render (issue #150)</h1>
        <p className="text-sm text-muted-foreground">
          Throwaway. Question: can the Design editor show 3D beads instead of / next to the flat grid? Assumption: one bead geometry + Finish per Design, layout from the real
          stitchLayout. Variants: A three.js, B react-three-fiber, C OGL, D Canvas 2D sprites. Drag = orbit (D: turn the light), wheel = zoom.
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <section className="flex flex-col gap-3">
          <div className="h-[28rem] overflow-hidden rounded-lg border bg-bead-empty" data-testid="stage">
            {mounted ? (
              <Stage key={`${effective}|${stitch}|${shape}|${finish}|${mode}|${grid}|${colors}|${size}|${animate}|${bench}`} variant={effective} scene={scene} animate={animate} bench={bench} onBench={onBench} onFail={onFail} />
            ) : null}
          </div>
          <p className="text-sm" data-testid="status">
            {effective !== variant && (
              <strong>
                Fallback: {gl ? `renderer failed (${failed})` : "no WebGL"} so variant D (Canvas 2D) is shown.{" "}
              </strong>
            )}
            {reduce && !bench && <strong>prefers-reduced-motion: animation off, the view redraws only when you drag. </strong>}
            {scene.count} beads, {scene.palette.length} colours, L {scene.length} x D {scene.diameter} mm, hole {scene.hole} mm.
          </p>
          <div className="grid grid-cols-[auto_1fr] items-start gap-4 rounded-lg border p-3">
            <div className="h-36 w-56 rounded bg-card p-1">
              <DesignPreview preview={flat} stitch={stitch} round={shape === "round"} className="size-full" />
            </div>
            <p className="text-sm text-muted-foreground">
              Today&apos;s flat 2D thumbnail (DesignPreview, SVG) for the same grid and stitch: the "next to" case. The 3D view would sit beside the flat grid, never replace the editor canvas
              (painting stays 2D).
            </p>
          </div>
        </section>
        <aside className="flex flex-col gap-3">
          {tg("Mode", "mode", mode, ["single", "grid"])}
          {tg("Stitch (real layout)", "stitch", stitch, DESIGN_STITCHES)}
          {tg("Shape", "shape", shape, ["round", "cylinder"])}
          {tg("Size", "size", size, SIZES)}
          {tg("Grid", "grid", String(grid), ["8", "24", "48"])}
          {tg("Colours", "colors", String(colors), ["4", "16", "62"])}
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Finish</span>
            <Select value={finish} onValueChange={(v) => set("finish", v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FINISHES.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={reduce ? "default" : "outline"} onClick={() => set("reduce", sp.get("reduce") === "1" ? "0" : "1")}>
              Simulate reduced motion
            </Button>
            <Button size="sm" variant={gl ? "outline" : "default"} onClick={() => set("nogl", sp.get("nogl") === "1" ? "0" : "1")}>
              Simulate no WebGL
            </Button>
            <Button size="sm" onClick={() => set("bench", "1")}>
              Run 3 s FPS benchmark
            </Button>
          </div>
          <div className="rounded-lg border p-2 text-xs">
            <p className="mb-1 font-medium">Benchmark (rAF pacing over 3 s, this device)</p>
            {results.length === 0 && <p className="text-muted-foreground">No run yet.</p>}
            {results.map((r, i) => (
              <p key={i} className="font-mono">
                {r.variant} n={r.count} import {r.importMs} ms, 1st frame {r.firstFrameMs} ms, {r.fps} fps, p95 {r.p95Ms} ms, max {r.maxMs} ms
              </p>
            ))}
          </div>
        </aside>
      </div>
      <nav className="fixed bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-foreground px-3 py-2 text-background shadow-lg" aria-label="Prototype variants">
        <button type="button" aria-label="Previous variant" onClick={() => set("variant", KEYS[(KEYS.indexOf(variant) + KEYS.length - 1) % KEYS.length])}>
          &larr;
        </button>
        <span className="min-w-48 text-center text-sm">
          {variant} ({VARIANTS[variant].name})
        </span>
        <button type="button" aria-label="Next variant" onClick={() => set("variant", KEYS[(KEYS.indexOf(variant) + 1) % KEYS.length])}>
          &rarr;
        </button>
      </nav>
    </main>
  );
}
