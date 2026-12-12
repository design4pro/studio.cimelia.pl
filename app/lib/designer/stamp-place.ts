// Placing a Stamp on a Design (issue #255, spec #247, ADR 0016). Pure.
import type { PickerBead } from "~/components/designer/types";
import { GRID_ALPHABET, MAX_COLORS } from "~/lib/beading/grid";
import { nextSymbol } from "~/lib/beading/palette";
import type { Patch } from "~/lib/beading/pattern";
import { customLabel } from "~/lib/beading/stamp";
import { fringeRowsOf, placementSteps } from "~/lib/beading/stitches";
import type { DesignStitch } from "~/lib/domain";
import { beadPaletteEntry } from "./bead-entry";
import type { EditorState, NewPaletteView, PaletteView } from "./editor-state";
import type { LibraryStamp } from "./stamp-api";

/** A Stamp ready to be placed: its cells, and each of its colours as a Palette entry without a symbol. */
export type PlacingStamp = {
  name: string;
  stitch: DesignStitch;
  drop: number;
  cols: number;
  rows: number;
  cells: string;
  fromFringe: boolean;
  colors: NewPaletteView[];
};

/** "stamp": cut on another Stitch or Drop count. "empty": no bead of it would land. */
export type StampRefusal = "stamp" | "body-only" | "fringe-only" | "empty" | "palette-full";

/** `beads`: what would land, for the preview. `added`: the entries the Palette gains, which `patch` counts on. */
export type StampPlan =
  | { refusal: StampRefusal }
  | { refusal?: undefined; beads: { cell: number; hex: string }[]; patch: Patch; added: PaletteView[] };

type Design = Pick<EditorState, "stitch" | "drop" | "doc">;

/** A Stamp of the library, ready to be placed. A colour whose Bead is not among `beads` is a Custom colour. */
export function placingStamp(
  { name, stitch, drop, cols, rows, cells, fromFringe, colors }: LibraryStamp,
  beads: PickerBead[],
): PlacingStamp {
  return {
    name,
    stitch,
    drop,
    cols,
    rows,
    cells,
    fromFringe,
    colors: colors.map((c): NewPaletteView => {
      if (c.kind === "custom") return { kind: "custom", hex: c.hex, label: c.label, bead: null };
      const bead = beads.find((b) => b.id === c.beadId);
      return bead ? beadPaletteEntry(bead) : { kind: "custom", hex: c.hex, label: customLabel(c.label, c.hex), bead: null };
    }),
  };
}

/** Whether a Palette entry is the Stamp's colour: the same Bead, or a Custom colour of the same colour and label. */
function sameColor(p: NewPaletteView, c: NewPaletteView): boolean {
  if (c.kind === "bead") return p.kind === "bead" && p.beadId === c.beadId;
  return p.kind === "custom" && p.hex.toLowerCase() === c.hex.toLowerCase() && p.label === c.label;
}

/** What placing `stamp` with the pointer on the cell `at` would change. */
export function planStamp({ stitch, drop, doc }: Design, stamp: PlacingStamp, at: number): StampPlan {
  if (stamp.stitch !== stitch || stamp.drop !== drop) return { refusal: "stamp" };
  const { grid, palette } = doc;
  const input = { stitch, drop, cols: grid.cols, rows: grid.rows, fringeRows: doc.fringeRows };
  const body = grid.rows - fringeRowsOf(input);
  const [pointedRow, pointedCol] = [Math.floor(at / grid.cols), at % grid.cols];
  // A Fringe Stamp goes down in Fringe rows and a body Stamp in body rows, told by the pointed cell.
  if (stamp.fromFringe !== pointedRow >= body) return { refusal: stamp.fromFringe ? "fringe-only" : "body-only" };

  const beads = [...stamp.cells].flatMap((char, i) => {
    const color = GRID_ALPHABET.indexOf(char);
    return color < 0 ? [] : [{ row: Math.floor(i / stamp.cols), col: i % stamp.cols, color }];
  });
  // The Stamp was padded to the stagger's steps when it was cut (ADR 0016), so its corner moves by those steps. The
  // brick Fringe is straight: there any step keeps the stagger, and the first bead column goes on the pointed one.
  const steps = placementSteps(input);
  const corner = stamp.fromFringe
    ? { row: pointedRow, col: pointedCol - Math.min(...beads.map((b) => b.col)) }
    : { row: pointedRow - (pointedRow % steps.rows), col: pointedCol - (pointedCol % steps.cols) };
  const until = stamp.fromFringe ? grid.rows : body;

  const targets = beads.flatMap((bead) => {
    const [row, col] = [corner.row + bead.row, corner.col + bead.col];
    const cell = row * grid.cols + col;
    // Past an edge (or the Fringe) the Stamp is cut off; a Locked cell never changes.
    return row >= until || col >= grid.cols || doc.mask?.[cell] ? [] : [{ cell, color: bead.color }];
  });
  if (!targets.length) return { refusal: "empty" };

  // Only the colours that land somewhere join the Palette, after the entries it has.
  const added: PaletteView[] = [];
  const entryOf = new Map<number, number>();
  for (const { color } of targets) {
    if (entryOf.has(color)) continue;
    const c = stamp.colors[color];
    let entry = [...palette, ...added].findIndex((p) => sameColor(p, c));
    if (entry < 0) {
      if (palette.length + added.length >= MAX_COLORS) return { refusal: "palette-full" };
      const symbol = nextSymbol([...palette, ...added].map((p) => p.symbol))!;
      entry = palette.length + added.push({ ...c, symbol } as PaletteView) - 1;
    }
    entryOf.set(color, entry);
  }

  const changed = targets.filter(({ cell, color }) => grid.cells[cell] !== entryOf.get(color));
  const entries = [...palette, ...added];
  return {
    beads: targets.map(({ cell, color }) => ({ cell, hex: entries[entryOf.get(color)!].hex })),
    added,
    patch: {
      index: Int32Array.from(changed, (t) => t.cell),
      before: Int8Array.from(changed, (t) => grid.cells[t.cell]),
      after: Int8Array.from(changed, (t) => entryOf.get(t.color)!),
    },
  };
}
