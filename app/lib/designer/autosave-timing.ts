// When autosave sends (plan bead-designer-phase-2 §3.8). Pure: no React, no timers. use-autosave.ts
// owns the timers and asks these functions how long to wait.

/** Saves 1.5 s after the last change, and at most 10 s after the first unsaved change. */
export const SAVE_DEBOUNCE_MS = 1500;
export const SAVE_MAX_WAIT_MS = 10_000;
/** Retry after a network error or 5xx: 5 s, 15 s, 30 s, then every 30 s. */
export const RETRY_DELAYS_MS: readonly number[] = [5000, 15_000, 30_000];

/**
 * Milliseconds until the debounced save, or null when none should be scheduled: nothing to save, a stroke
 * in progress, a conflict, or a retry pending after a failed save. The retry timer then owns the next
 * attempt, so the backoff holds; scheduling here too would save again on every failure (finding F1).
 */
export function debounceDelay(o: {
  dirty: boolean;
  stroking: boolean;
  conflict: boolean;
  retryPending: boolean;
  /** When the first unsaved change was made (ms). */
  firstDirtyAt: number;
  now: number;
}): number | null {
  if (!o.dirty || o.stroking || o.conflict || o.retryPending) return null;
  return Math.max(0, Math.min(SAVE_DEBOUNCE_MS, o.firstDirtyAt + SAVE_MAX_WAIT_MS - o.now));
}

/** The wait before retry `attempt` (0 for the first) after a failed save. */
export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
}
