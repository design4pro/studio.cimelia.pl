// Design palettes (plan bead-designer-phase-2 §3.5). Pure.
import { EMPTY, type Grid } from "./grid";

/** Stored in design.palette. hex, code and label of a bead entry are copies the server takes from the bead row on save. */
export type PaletteEntry =
  | { kind: "bead"; beadId: string; symbol: string; hex: string; code: string | null; label: string }
  | { kind: "custom"; symbol: string; hex: string; label: string };

/**
 * 62 symbols that read clearly on paper: A–Z without I and O, a–z without l and o, 2–9, and + * # @ % &.
 * I, O, l and o are left out on purpose: on a printed chart they look like 1 and 0.
 */
export const SYMBOLS: readonly string[] = Object.freeze([
  ..."ABCDEFGHJKLMNPQRSTUVWXYZ",
  ..."abcdefghijkmnpqrstuvwxyz",
  ..."23456789",
  ..."+*#@%&",
]);

const SYMBOL_SET = new Set(SYMBOLS);
export function isSymbol(value: string): boolean {
  return SYMBOL_SET.has(value);
}

/** First symbol in SYMBOLS not already used; null when all 62 are used. */
export function nextSymbol(used: readonly string[]): string | null {
  const taken = new Set(used);
  return SYMBOLS.find((s) => !taken.has(s)) ?? null;
}

/**
 * Replace (a colour): the entry at `index` becomes `bead` and keeps its own symbol (`bead.symbol` is ignored). When
 * another entry already has that Bead, the cells and selected colours of `index` move to it and the entry at `index`
 * goes, so entries after it move down by one. `index` must be in the Palette. Null when that entry already has this
 * Bead.
 */
export function replaceEntry<E extends PaletteEntry>(
  before: PaletteState<E>,
  index: number,
  bead: E & { kind: "bead" },
): (PaletteState<E> & { palette: E[] }) | null {
  const into = before.palette.findIndex((p) => p.kind === "bead" && p.beadId === bead.beadId);
  if (into === index) return null;
  if (into >= 0) {
    const order = [...before.palette.keys()].filter((i) => i !== index);
    return remapPalette(before, order, new Map([[index, into]]));
  }
  const palette = before.palette.map((p, i) => (i === index ? { ...bead, symbol: p.symbol } : p));
  return { ...before, palette };
}

/** Grey used for a catalog bead with no colour yet. */
export const NO_COLOR_HEX = "#9ca3af";

/** What moves when Palette entries move: the cells and the two selected colours (-1 for none). */
export type PaletteState<E> = { grid: Grid; palette: readonly E[]; color: number; color2: number };

/**
 * Permutes, drops or merges Palette entries, so that every cell and selected colour still points at its entry.
 * `order` lists the old indexes that stay, each once, in their new order. An old index left out is dropped: its
 * cells become empty, `color` falls back to the first entry and `color2` is unset. `mergeInto` maps a left-out
 * index to a kept one, which takes its cells and selected colours instead. Every returned index is below the new
 * Palette size. Returns a new grid and Palette; the input is not changed.
 */
export function remapPalette<E>(
  before: PaletteState<E>,
  order: readonly number[],
  mergeInto: ReadonlyMap<number, number> = new Map(),
): PaletteState<E> & { palette: E[] } {
  const moved = new Map(order.map((from, to) => [from, to]));
  for (const [from, into] of mergeInto) moved.set(from, moved.get(into) ?? EMPTY);
  const cells = before.grid.cells.map((v) => moved.get(v) ?? EMPTY);
  const palette = order.map((from) => before.palette[from]);
  const color = moved.get(before.color) ?? (palette.length ? 0 : EMPTY);
  const color2 = moved.get(before.color2) ?? EMPTY;
  return { grid: { ...before.grid, cells }, palette, color, color2 };
}
