// The outline of a Selection (ADR 0016): the closed loops round a set of bead boxes that do not overlap. It works for any
// set, so a non-rectangular Selection and the staggered Stitches (peyote and brick boxes meet part of an edge) need no
// case of their own. Pure; the canvas turns the points into pixels.

export type Box = { x: number; y: number; w: number; h: number };

/** A side of the outline on one line, `from` and `to` along it. */
type Run = { line: number; from: number; to: number };

/** Layout positions come from products and sums, so two that should be equal can differ in the last digits. */
const key = (v: number) => Math.round(v * 1e6) / 1e6;

/** Adds a box's edge to its line: +1 where the box starts it, -1 where a box ends on it. */
function addEdge(lines: Map<number, Map<number, number>>, line: number, from: number, to: number, side: 1 | -1) {
  let at = lines.get(line);
  if (!at) {
    at = new Map();
    lines.set(line, at);
  }
  at.set(from, (at.get(from) ?? 0) + side);
  at.set(to, (at.get(to) ?? 0) - side);
}

/**
 * The parts of each line with a box on one side only, as long as they go. Where boxes are on both sides the edges cancel.
 * `from` to `to` is the way round with the boxes on the right for an edge that starts a box (+1), and back for one that
 * ends it, when `forward` is +1; `forward` -1 flips that, for the upright lines.
 */
function runs(lines: Map<number, Map<number, number>>, forward: 1 | -1): Run[] {
  const out: Run[] = [];
  for (const [line, at] of lines) {
    let side = 0;
    let start = 0;
    for (const p of [...at.keys()].sort((a, b) => a - b)) {
      const next = side + at.get(p)!;
      if (next === side) continue;
      if (side !== 0) out.push(side === forward ? { line, from: start, to: p } : { line, from: p, to: start });
      side = next;
      start = p;
    }
  }
  return out;
}

/**
 * The outline as closed loops of corner points, `[x0, y0, x1, y1, …]`: clockwise on screen (y down) round the outside,
 * the other way round a hole. Every side is horizontal or vertical.
 */
export function outlineLoops(boxes: Iterable<Box>): number[][] {
  const level = new Map<number, Map<number, number>>();
  const upright = new Map<number, Map<number, number>>();
  for (const b of boxes) {
    const [x0, x1, y0, y1] = [key(b.x), key(b.x + b.w), key(b.y), key(b.y + b.h)];
    addEdge(level, y0, x0, x1, 1);
    addEdge(level, y1, x0, x1, -1);
    addEdge(upright, x0, y0, y1, 1);
    addEdge(upright, x1, y0, y1, -1);
  }

  /** Every side by the point it starts at; two start at a point where boxes touch at a corner only. */
  const from = new Map<string, [number, number][]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const at = `${x0},${y0}`;
    const list = from.get(at);
    if (list) list.push([x1, y1]);
    else from.set(at, [[x1, y1]]);
  };
  for (const r of runs(level, 1)) add(r.from, r.line, r.to, r.line);
  for (const r of runs(upright, -1)) add(r.line, r.from, r.line, r.to);

  const loops: number[][] = [];
  for (const [start, sides] of from) {
    while (sides.length) {
      const loop: number[] = [];
      let at = start;
      do {
        const [x, y] = from.get(at)!.pop()!;
        loop.push(x, y);
        at = `${x},${y}`;
      } while (at !== start);
      loops.push(loop);
    }
  }
  return loops;
}
