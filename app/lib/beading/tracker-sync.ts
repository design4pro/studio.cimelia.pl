// What Bead Mode has not sent to the server yet (ticket #30, ADR 0003). Pure: no React, no fetch. The reducer of the
// Progress is `beadMode(...).reduce`; this wraps it with a version counter, like the designer's editor state, so the
// hook can tell "unsaved steps" from "nothing to send" and never replaces steps it has not sent with the server's.
import type { BeadMode, Progress, ProgressAction } from "./bead-mode";

export type SyncState = {
  progress: Progress;
  /** Counts every change made here (a step that changes nothing is not one). */
  version: number;
  /** The newest version the server has. */
  savedVersion: number;
};

export type SyncAction =
  | ProgressAction
  /** Marks the Progress unsaved without changing it: the first open must save even the default Start corner. */
  | { type: "touch" }
  /** A request carrying `version` came back ok. */
  | { type: "saved"; version: number }
  /** The server's newer Progress (another device, after the tab regained focus). Ignored while steps are unsaved. */
  | { type: "adopt"; progress: Progress };

export const initialSync = (progress: Progress): SyncState => ({ progress, version: 0, savedVersion: 0 });

export const isDirty = (s: SyncState): boolean => s.version > s.savedVersion;

const same = (a: Progress, b: Progress) => JSON.stringify(a) === JSON.stringify(b);

export function syncReducer(mode: BeadMode) {
  return (s: SyncState, a: SyncAction): SyncState => {
    switch (a.type) {
      case "touch":
        return { ...s, version: s.version + 1 };
      case "saved":
        return a.version > s.savedVersion ? { ...s, savedVersion: Math.min(a.version, s.version) } : s;
      case "adopt":
        return isDirty(s) || same(s.progress, a.progress) ? s : { ...s, progress: a.progress };
      default: {
        const progress = mode.reduce(s.progress, a);
        return progress === s.progress ? s : { ...s, progress, version: s.version + 1 };
      }
    }
  };
}
