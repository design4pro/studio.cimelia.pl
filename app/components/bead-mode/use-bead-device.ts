// Browser wiring for Bead Mode's Wake Lock and Fullscreen (ticket #32). The rules are in `~/lib/beading/wake-lock` and
// `~/lib/beading/fullscreen`; both are feature detected, so a browser without them shows no toggle and no error.
import { useCallback, useEffect, useState } from "react";
import { type FullscreenHost, type FullscreenToggle, fullscreenSupport } from "~/lib/beading/fullscreen";
import { keepAwake } from "~/lib/beading/wake-lock";

/** Keeps the screen on while the component is mounted, where the browser has a Wake Lock. */
export function useKeepAwake() {
  useEffect(() => keepAwake({ navigator, document }), []);
}

/**
 * The fullscreen toggle: `null` on the server, before mount and in a browser without the Fullscreen API, so the first
 * render is the same everywhere and the control only appears where it works.
 */
export function useFullscreen(): { active: boolean; toggle: () => void } | null {
  const [support, setSupport] = useState<FullscreenToggle | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const found = fullscreenSupport(document as unknown as FullscreenHost);
    setSupport(found);
    if (!found) return;
    setActive(found.active());
    return found.subscribe(() => setActive(found.active()));
  }, []);

  const toggle = useCallback(() => void support?.toggle(), [support]);
  return support ? { active, toggle } : null;
}
