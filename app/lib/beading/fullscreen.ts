// A fullscreen toggle for Bead Mode (ticket #32, spec #26 user story 26). Feature detected: `fullscreenSupport` gives
// null where the browser has no Fullscreen API for the page, and the toggle is then not shown. iPad Safari answers to the
// WebKit-prefixed names, so both are used. How iPad Safari behaves is `unverified` (e2e/bead-mode.smoke.md).

type Listener = () => void;

/** The parts of `Document` and its root element the toggle uses, standard and WebKit-prefixed. */
export type FullscreenHost = {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: unknown;
  webkitFullscreenElement?: unknown;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => Promise<void> | void;
  documentElement: {
    requestFullscreen?: () => Promise<void>;
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
};

export type FullscreenToggle = {
  /** Whether the page is fullscreen now. */
  active(): boolean;
  /** Enters or leaves fullscreen. A refusal is swallowed: the page stays as it was. */
  toggle(): Promise<void>;
  /** Calls `listener` whenever fullscreen changes (including the user leaving with Esc); returns the unsubscribe. */
  subscribe(listener: Listener): () => void;
};

const CHANGE_EVENTS = ["fullscreenchange", "webkitfullscreenchange"] as const;

/** The toggle for this page, or null when the browser cannot show it fullscreen. */
export function fullscreenSupport(host: FullscreenHost): FullscreenToggle | null {
  const enabled = host.fullscreenEnabled ?? host.webkitFullscreenEnabled ?? false;
  const root = host.documentElement;
  const request = root.requestFullscreen
    ? () => root.requestFullscreen?.()
    : root.webkitRequestFullscreen
      ? () => root.webkitRequestFullscreen?.()
      : null;
  if (!enabled || !request) return null;

  const active = () => (host.fullscreenElement ?? host.webkitFullscreenElement ?? null) != null;
  const exit = () => (host.exitFullscreen ? host.exitFullscreen() : host.webkitExitFullscreen?.());

  return {
    active,
    async toggle() {
      try {
        await (active() ? exit() : request());
      } catch {
        // Refused (no user gesture, blocked by the browser): nothing to undo.
      }
    },
    subscribe(listener) {
      for (const type of CHANGE_EVENTS) host.addEventListener(type, listener);
      return () => {
        for (const type of CHANGE_EVENTS) host.removeEventListener(type, listener);
      };
    },
  };
}
