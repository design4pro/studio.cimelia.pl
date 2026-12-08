// The rules of a Design's Colourway names (spec #105), for the editor reducer and its controls. Pure.
import { colorwayNameKey, stripControls } from "~/lib/beading/palette";
import { MAX_COLORWAY_NAME } from "~/lib/schemas";
import resources from "~/locales";

/**
 * The unnamed Colourway's default label in every language. None is ever saved: it would show in the wrong language
 * later, or look like the unnamed one to a user of the other language.
 */
const DEFAULT_LABELS = Object.values(resources).map((r) => r.translation.designs.colourways.original);

/** One collation for every language and the server, so the list order never depends on who is looking. */
const NAME_ORDER = new Intl.Collator("pl", { sensitivity: "base", numeric: true });

/**
 * The list order of a Design's Colourways (ticket #107): the unnamed one first, then the named ones by name ("Blue 2"
 * before "Blue 10"), ties broken by the plain text so the order is total. It depends only on the stored names
 * (`colorway_name` and `colorways[].name`), so it is the same after a switch, a save and a reload; the current one is
 * marked, never moved. Returns a new array.
 */
export function orderColourways<T extends { name: string | null }>(colourways: readonly T[]): T[] {
  return [...colourways].sort((a, b) => {
    if (a.name == null || b.name == null) return a.name == null ? (b.name == null ? 0 : -1) : 1;
    return NAME_ORDER.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  });
}

/**
 * Whether a Replace may join two Palette entries that name one Bead: only while the Design has one Colourway. With two
 * or more, the others may colour those places differently (spec #105).
 */
export const replaceJoinsEntries = (doc: { colorways: readonly unknown[] }) => doc.colorways.length === 0;

/** A typed name as the save schema will store it. */
export const cleanColourwayName = (typed: string) => stripControls(typed).trim();

export type ColourwayNameError =
  | { kind: "empty" }
  | { kind: "tooLong"; length: number }
  | { kind: "taken"; name: string }
  | { kind: "reserved"; name: string };

/**
 * What is wrong with a name typed for a Colourway, or null. `taken` are the names of the other Colourways (the controls
 * pass the shown ones, the unnamed one's default label included, so two Colourways never look the same). Names are
 * compared as the save schema compares them.
 */
export function colourwayNameError(typed: string, taken: readonly string[]): ColourwayNameError | null {
  const name = cleanColourwayName(typed);
  if (name.length === 0) return { kind: "empty" };
  if (name.length > MAX_COLORWAY_NAME) return { kind: "tooLong", length: name.length };
  const key = colorwayNameKey(name);
  const same = (other: string) => colorwayNameKey(other) === key;
  const clash = taken.find(same);
  if (clash) return { kind: "taken", name: clash };
  const reserved = DEFAULT_LABELS.find(same);
  return reserved ? { kind: "reserved", name: reserved } : null;
}
