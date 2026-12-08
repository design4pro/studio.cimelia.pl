// Design palettes (plan bead-designer-phase-2 §3.5). Pure.
import { EMPTY, type Grid } from "./grid";

/** Stored in design.palette. hex, code and label of a bead entry are copies the server takes from the bead row on save. */
export type PaletteEntry =
  | { kind: "bead"; beadId: string; symbol: string; hex: string; code: string | null; label: string }
  | { kind: "custom"; symbol: string; hex: string; label: string };

/**
 * A Colourway that is not the Current one, as stored in design.colorways (ADR 0008). Its Palette has the same length as
 * the current one, and the same symbol at the same place. A null name is the one unnamed Colourway.
 */
export type Colorway = { name: string | null; palette: PaletteEntry[] };

/**
 * A label or name without control characters and lone surrogates. JSON writes each of those as six bytes, so a full
 * Design carrying them would pass the save cap. Dropped, not refused, so that a stored one never blocks a save.
 */
export function stripControls(text: string): string {
  return text.replace(/[\p{Cc}\p{Cs}]/gu, "");
}

/** Two Colourway names with the same key are the same name: trimmed, case ignored (JavaScript folds Ł and Ż too). */
export function colorwayNameKey(name: string): string {
  return name.trim().toLowerCase();
}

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
 * another entry already has that Bead and `join` is on, the cells and selected colours of `index` move to it and the
 * entry at `index` goes, so entries after it move down by one. A Design with two or more Colourways turns `join` off:
 * the others may colour the two places differently (spec #105). `index` must be in the Palette. Null when that entry
 * already has this Bead.
 */
export function replaceEntry<E extends PaletteEntry>(
  before: PaletteState<E>,
  index: number,
  bead: E & { kind: "bead" },
  join = true,
): (PaletteState<E> & { palette: E[] }) | null {
  const holdsIt = (p: E) => p.kind === "bead" && p.beadId === bead.beadId;
  // Asked first: another entry may hold the same Bead too (spec #105).
  if (holdsIt(before.palette[index])) return null;
  const into = join ? before.palette.findIndex(holdsIt) : -1;
  if (into >= 0) {
    const order = [...before.palette.keys()].filter((i) => i !== index);
    return remapPalette(before, order, new Map([[index, into]]));
  }
  const palette = before.palette.map((p, i) => (i === index ? { ...bead, symbol: p.symbol } : p));
  return { ...before, palette };
}

/** The ids of the Beads that have a Palette entry. With one Colourway, a Replace with one of them merges two entries. */
export function paletteBeadIds(palette: readonly PaletteEntry[]): Set<string> {
  return new Set(palette.flatMap((p) => (p.kind === "bead" ? [p.beadId] : [])));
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

/**
 * The Palette with SYMBOLS given out in its order: A, B, C… An entry that already has its symbol is returned as it is.
 * A Palette has at most as many entries as there are symbols.
 */
export function symbolsInOrder<E extends { symbol: string }>(palette: readonly E[]): E[] {
  return palette.map((entry, i) => (entry.symbol === SYMBOLS[i] ? entry : { ...entry, symbol: SYMBOLS[i] }));
}

/** "keep" leaves the order alone, so that symbols can be re-assigned after a manual reorder. */
export type PaletteSortBy = "count" | "code" | "keep";
export type SortDirection = "asc" | "desc";

/** Natural order (TR-2 before TR-10), case ignored. Fixed to Polish, so ł and ż sort the same on every machine. */
const BY_TEXT = new Intl.Collator("pl", { numeric: true, sensitivity: "accent" });

/** Sort by code: beads with a code, then beads without one, then custom colours; the last two by name. */
function codeKey(entry: PaletteEntry): { group: number; text: string } {
  if (entry.kind === "custom") return { group: 2, text: entry.label };
  return entry.code ? { group: 0, text: entry.code } : { group: 1, text: entry.label };
}

/**
 * The old indexes in sorted order, for `remapPalette`. Ties keep their order. `counts` holds the cells per entry.
 * `direction` reverses the order inside a code group, never the groups themselves.
 */
export function paletteOrder(
  palette: readonly PaletteEntry[],
  counts: ArrayLike<number>,
  by: PaletteSortBy,
  direction: SortDirection,
): number[] {
  const sign = direction === "asc" ? 1 : -1;
  const order = [...palette.keys()];
  if (by === "count") order.sort((a, b) => sign * (counts[a] - counts[b]));
  if (by === "code") {
    const keys = palette.map(codeKey);
    order.sort((a, b) => keys[a].group - keys[b].group || sign * BY_TEXT.compare(keys[a].text, keys[b].text));
  }
  return order;
}
