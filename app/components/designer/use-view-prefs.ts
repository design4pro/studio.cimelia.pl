import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseViewPrefs, serialiseViewPrefs, VIEW_PREFS_KEY, type ViewPrefs } from "~/lib/designer/view-prefs";

// The editor's Ruler and Grid toggles (issue #151), per browser. `useSyncExternalStore` gives the server and the first
// client render the defaults (off) and then the saved value, so hydration never disagrees with the page the server sent.
// Reading or writing storage can throw (a private window, storage turned off): then the choice lasts for the page only.

const listeners = new Set<() => void>();
/** The saved text when storage cannot be used; also what a write this page made says until the "storage" event of another tab. */
let memory: string | null = null;

function read(): string | null {
  try {
    return window.localStorage.getItem(VIEW_PREFS_KEY) ?? memory;
  } catch {
    return memory;
  }
}

function write(prefs: ViewPrefs) {
  memory = serialiseViewPrefs(prefs);
  try {
    window.localStorage.setItem(VIEW_PREFS_KEY, memory);
  } catch {
    // Kept in `memory` only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === VIEW_PREFS_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The Ruler and Grid toggles, and a way to flip each. Neither touches the Design: no save, no undo entry. */
export function useViewPrefs() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const prefs = useMemo(() => parseViewPrefs(raw), [raw]);
  // Flips one toggle from what is stored now (not from this render), so two quick presses both count.
  const toggle = useCallback((key: keyof ViewPrefs) => {
    const now = parseViewPrefs(read());
    write({ ...now, [key]: !now[key] });
  }, []);
  const toggleRuler = useCallback(() => toggle("ruler"), [toggle]);
  const toggleGrid = useCallback(() => toggle("grid"), [toggle]);
  return { ruler: prefs.ruler, grid: prefs.grid, toggleRuler, toggleGrid };
}
