// Measuring hooks for the editor canvas (plan bead-designer-phase-2 §3.13, A29). Active only with
// `?probe=1`. Everything stays in memory and is read from `window.__designerProbe` (see `summary()`);
// nothing is sent anywhere. The `r7` timeline is prototype-only (step 2a.0b) and goes away in 2a.10.

type Frame = { work: number; renderMs: number };

const state = {
  enabled: false,
  /** Time inside each pointermove handler: hit test, reducer, React commit (flushSync) and canvas paint. */
  moves: [] as number[],
  /** One entry per animation frame that had at least one pointermove. */
  frames: [] as Frame[],
  /** One entry per animation frame that redrew the canvas after a scroll. */
  scrollFrames: [] as Frame[],
  /** Cells repainted one by one because they changed (no full redraw). */
  painted: 0,
  /** Calls of the changed-cells paint, and how many of them painted at least one cell. */
  paints: 0,
  /** Full redraws of the visible cells, and why. */
  fullRedraws: 0,
  fullRedrawCells: 0,
  fullRedrawMs: [] as number[],
  fullRedrawReasons: {} as Record<string, number>,
  /** Full redraws that happened while a stroke was running (A29 c wants 0, unless the user scrolls). */
  strokeFullRedraws: 0,
  /** Device pixel ratio changes seen by the canvas (R17). */
  dprChanges: [] as { from: number; to: number; via: string }[],
  r7: [] as { t: number; event: string; detail?: string }[],
};

let moveFrame: Frame | null = null;
let stroking = false;

function pct(values: number[], p: number) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] * 100) / 100;
}

/** Adds `ms` of main-thread work to `frame`, then measures style, layout and paint after this frame's rAF. */
function closeAfterPaint(frame: Frame, into: Frame[]) {
  requestAnimationFrame(() => {
    const start = performance.now();
    // A message posted in rAF runs after this frame's style, layout and paint.
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      frame.renderMs = performance.now() - start;
      into.push(frame);
    };
    ch.port2.postMessage(0);
  });
}

export const probe = {
  get enabled() {
    return state.enabled;
  },
  enable() {
    state.enabled = true;
    if (typeof window !== "undefined") (window as unknown as { __designerProbe: unknown }).__designerProbe = api;
  },
  stroke(active: boolean) {
    stroking = active;
  },
  move(handlerMs: number) {
    if (!state.enabled) return;
    state.moves.push(handlerMs);
    if (!moveFrame) {
      const frame: Frame = { work: 0, renderMs: 0 };
      moveFrame = frame;
      requestAnimationFrame(() => {
        moveFrame = null;
      });
      closeAfterPaint(frame, state.frames);
    }
    moveFrame.work += handlerMs;
  },
  painted(n: number) {
    if (!state.enabled) return;
    state.paints++;
    state.painted += n;
  },
  fullRedraw(cells: number, ms: number, reason: string) {
    if (!state.enabled) return;
    state.fullRedraws++;
    state.fullRedrawCells += cells;
    state.fullRedrawMs.push(ms);
    state.fullRedrawReasons[reason] = (state.fullRedrawReasons[reason] ?? 0) + 1;
    if (stroking) state.strokeFullRedraws++;
  },
  /** A scroll redraw ran inside a rAF callback and took `ms`. */
  scrollFrame(ms: number) {
    if (!state.enabled) return;
    closeAfterPaint({ work: ms, renderMs: 0 }, state.scrollFrames);
  },
  dprChange(from: number, to: number, via: string) {
    if (state.enabled) state.dprChanges.push({ from, to, via });
  },
  r7(event: string, detail?: string) {
    if (state.enabled) state.r7.push({ t: Math.round(performance.now()), event, detail });
  },
};

const api = {
  reset() {
    state.moves = [];
    state.frames = [];
    state.scrollFrames = [];
    state.painted = 0;
    state.paints = 0;
    state.fullRedraws = 0;
    state.fullRedrawCells = 0;
    state.fullRedrawMs = [];
    state.fullRedrawReasons = {};
    state.strokeFullRedraws = 0;
    state.r7 = [];
  },
  summary() {
    const work = state.frames.map((f) => f.work + f.renderMs);
    const scroll = state.scrollFrames.map((f) => f.work + f.renderMs);
    return {
      // Pointer moves (A29 a, b)
      moves: state.moves.length,
      frames: state.frames.length,
      handlerP50: pct(state.moves, 50),
      handlerP95: pct(state.moves, 95),
      handlerMax: pct(state.moves, 100),
      renderP50: pct(
        state.frames.map((f) => f.renderMs),
        50,
      ),
      renderP95: pct(
        state.frames.map((f) => f.renderMs),
        95,
      ),
      frameWorkP50: pct(work, 50),
      frameWorkP95: pct(work, 95),
      frameWorkMax: pct(work, 100),
      over16: work.filter((w) => w > 16).length,
      // Changed-cell painting (A29 c)
      painted: state.painted,
      paints: state.paints,
      // Full redraws (A29 c, d)
      fullRedraws: state.fullRedraws,
      fullRedrawCells: state.fullRedrawCells,
      fullRedrawP50: pct(state.fullRedrawMs, 50),
      fullRedrawP95: pct(state.fullRedrawMs, 95),
      fullRedrawMax: pct(state.fullRedrawMs, 100),
      fullRedrawReasons: { ...state.fullRedrawReasons },
      strokeFullRedraws: state.strokeFullRedraws,
      // Scrolling (A29 d)
      scrollFrames: scroll.length,
      scrollWorkP50: pct(scroll, 50),
      scrollWorkP95: pct(scroll, 95),
      scrollWorkMax: pct(scroll, 100),
      scrollOver16: scroll.filter((w) => w > 16).length,
    };
  },
  get dprChanges() {
    return state.dprChanges;
  },
  get r7log() {
    return state.r7;
  },
};
