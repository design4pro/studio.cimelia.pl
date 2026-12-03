// Handles each blocked in-app navigation once (plan bead-designer-phase-2 §3.8, probe R7: the blocker
// effect ran again and proceed() was called twice). Pure: the hook passes a key per blocked navigation.
export type LeaveRun = {
  /** Saves; true when the server has the newest version. */
  flush: () => Promise<boolean>;
  /** Lets the navigation go on. */
  proceed: () => void;
  /** Save failed: ask the user "Leave without saving?". */
  askLeave: () => void;
};

export type LeaveGuard = {
  /** Call on every render that sees a blocked navigation; only the first call per key does anything. */
  blocked: (key: string, run: LeaveRun) => void;
  /** The blocker was reset ("Stay") or the editor unmounted: forget handled keys, ignore running flushes. */
  clear: () => void;
};

export function createLeaveGuard(): LeaveGuard {
  let generation = 0;
  let handled = new Set<string>();
  return {
    blocked(key, run) {
      if (handled.has(key)) return;
      handled.add(key);
      const gen = generation;
      run.flush().then(
        (ok) => {
          if (gen !== generation) return;
          if (ok) run.proceed();
          else run.askLeave();
        },
        () => {
          if (gen === generation) run.askLeave();
        },
      );
    },
    clear() {
      generation++;
      handled = new Set();
    },
  };
}
