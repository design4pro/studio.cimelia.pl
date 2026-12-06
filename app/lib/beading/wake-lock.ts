// Keeps the screen on while Bead Mode is open (ticket #32, spec #26 user story 25). The Screen Wake Lock API is feature
// detected: without it nothing happens and nothing throws. The browser drops the lock whenever the page is hidden, so it
// asks again when the page is visible again. Behaviour on iPad Safari is `unverified` (e2e/bead-mode.smoke.md).

/** What the code uses of a `WakeLockSentinel`. */
export type WakeLockSentinelLike = {
  release(): Promise<void>;
  addEventListener?(type: "release", listener: () => void): void;
};

/** What the code uses of the browser; `window`'s `navigator` and `document` fit. */
export type KeepAwakeHost = {
  navigator: { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } };
  document: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
};

/** Starts keeping the screen on; the returned function releases the lock and stops listening. */
export function keepAwake(host: KeepAwakeHost): () => void {
  const wakeLock = host.navigator.wakeLock;
  if (!wakeLock) return () => {};

  let stopped = false;
  let held: WakeLockSentinelLike | null = null;
  let asking = false;

  const ask = async () => {
    if (stopped || held || asking || host.document.visibilityState !== "visible") return;
    asking = true;
    try {
      const sentinel = await wakeLock.request("screen");
      if (stopped) {
        await sentinel.release().catch(() => {});
        return;
      }
      held = sentinel;
      sentinel.addEventListener?.("release", () => {
        if (held === sentinel) held = null;
      });
    } catch {
      // Refused (low battery, no permission, a hidden page): Bead Mode works without it.
    } finally {
      asking = false;
    }
  };

  const onVisibility = () => void ask();
  host.document.addEventListener("visibilitychange", onVisibility);
  void ask();

  return () => {
    stopped = true;
    host.document.removeEventListener("visibilitychange", onVisibility);
    const sentinel = held;
    held = null;
    void sentinel?.release().catch(() => {});
  };
}
