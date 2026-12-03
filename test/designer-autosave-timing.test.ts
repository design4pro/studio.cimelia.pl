/**
 * Autosave timing (plan bead-designer-phase-2 §3.8; finding F1 in e2e/domain-switch.smoke.md: the retry
 * storm). Pure module: the hook's debounce effect asks `debounceDelay` whether to schedule a save, and the
 * retry timer waits `retryDelay(n)`.
 */
import { describe, expect, it } from "vitest";
import { debounceDelay, retryDelay } from "~/lib/designer/autosave-timing";

const base = { dirty: true, stroking: false, conflict: false, retryPending: false, firstDirtyAt: 0 };

describe("debounceDelay", () => {
  it("a change: save 1.5 s later", () => {
    expect(debounceDelay({ ...base, now: 0 })).toBe(1500);
  });

  it("changes keep coming: save no later than 10 s after the first one", () => {
    expect(debounceDelay({ ...base, now: 9000 })).toBe(1000);
    expect(debounceDelay({ ...base, now: 12_000 })).toBe(0);
  });

  it("nothing to save, mid-stroke or in conflict: no save", () => {
    expect(debounceDelay({ ...base, dirty: false, now: 0 })).toBeNull();
    expect(debounceDelay({ ...base, stroking: true, now: 0 })).toBeNull();
    expect(debounceDelay({ ...base, conflict: true, now: 0 })).toBeNull();
  });

  it("F1: after a failed save, the next attempt waits for the retry timer, even past the 10 s max wait", () => {
    // The effect re-runs when `net` goes "saving" → "error"; with the retry pending it must not save again.
    expect(debounceDelay({ ...base, retryPending: true, now: 2000 })).toBeNull();
    expect(debounceDelay({ ...base, retryPending: true, now: 60_000 })).toBeNull();
  });

  it("once the retry has fired (none pending), a dirty editor past the max wait saves at once", () => {
    expect(debounceDelay({ ...base, retryPending: false, now: 60_000 })).toBe(0);
  });
});

describe("retryDelay", () => {
  it("5 s, 15 s, 30 s, then every 30 s", () => {
    expect([0, 1, 2, 3, 10].map(retryDelay)).toEqual([5000, 15_000, 30_000, 30_000, 30_000]);
  });
});
