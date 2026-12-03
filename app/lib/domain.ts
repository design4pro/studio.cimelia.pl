// Stable enum keys shared by the UI, the database and the MCP tools.
// Labels are translated in app/locales/*/common.json under "enums.*".

export const UNITS = ["g", "pcs", "m", "spool", "pack"] as const;
export type Unit = (typeof UNITS)[number];

export const SHAPES = [
  "round", "cube", "cylinder", "bugle", "drop", "triangle", "hex", "magatama",
  "peanut", "bicone", "rondelle", "other",
] as const;
export type Shape = (typeof SHAPES)[number];

export const FINISHES = [
  "transparent", "opaque", "matte", "metallic", "galvanized", "permanent-finish",
  "silver-lined", "gold-lined", "color-lined", "inside-color", "ab", "luster",
  "ceylon", "rainbow", "frosted", "gilt-lined", "other",
] as const;
export type Finish = (typeof FINISHES)[number];

export const COLOR_FAMILIES = [
  "white", "black", "gray", "silver", "gold", "bronze", "brown", "beige", "red",
  "pink", "orange", "yellow", "green", "teal", "blue", "purple", "clear", "multi",
] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

/** Units a catalog bead's package size can be in. */
export const BEAD_UNITS = ["g", "pcs"] as const;
export type BeadUnit = (typeof BEAD_UNITS)[number];

/** Where a catalog bead's colour came from. */
export const COLOR_SOURCES = ["photo", "manual"] as const;
export type ColorSource = (typeof COLOR_SOURCES)[number];

export const MOVEMENT_REASONS = ["purchase", "used", "adjustment", "gift"] as const;
export type MovementReason = (typeof MOVEMENT_REASONS)[number];

export const CURRENCIES = ["PLN", "EUR", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const LOCALES = ["en", "pl"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}
