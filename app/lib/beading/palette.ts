// Design palettes (plan bead-designer-phase-2 §3.5). Pure.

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

/** Grey used for a catalog bead with no colour yet. */
export const NO_COLOR_HEX = "#9ca3af";
