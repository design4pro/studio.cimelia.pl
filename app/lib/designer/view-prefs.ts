// The editor's view preferences (issue #151): the Ruler and the Grid lines with Centre guides. They help the eye and are
// not part of the Design, so they are kept per browser (`localStorage`, see `use-view-prefs`), never saved with it. Pure.

export type ViewPrefs = { ruler: boolean; grid: boolean };

export const DEFAULT_VIEW_PREFS: ViewPrefs = { ruler: false, grid: false };

/**
 * The shortcut keys of the two toggles, lower-cased as the editor's key listener sees them; the shortcuts dialog lists them.
 * Plain letters: a symbol such as `#` needs AltGr on many layouts, and the listener ignores events with Alt held. Neither
 * letter may be a tool key (`TOOLS` in the tool bar).
 */
export const RULER_KEY = "u";
export const GRID_KEY = "d";

/** The `localStorage` key. */
export const VIEW_PREFS_KEY = "cimelia.editor.view";

/** The saved text as preferences. Anything unreadable, or any field that is not exactly `true`, is off. */
export function parseViewPrefs(raw: string | null | undefined): ViewPrefs {
  if (!raw) return DEFAULT_VIEW_PREFS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return DEFAULT_VIEW_PREFS;
    const { ruler, grid } = value as Record<string, unknown>;
    return { ruler: ruler === true, grid: grid === true };
  } catch {
    return DEFAULT_VIEW_PREFS;
  }
}

export const serialiseViewPrefs = (prefs: ViewPrefs): string => JSON.stringify({ ruler: prefs.ruler, grid: prefs.grid });
