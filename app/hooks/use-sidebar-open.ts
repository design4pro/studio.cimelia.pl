/**
 * Open or collapsed, for the app sidebar. The user's stored choice wins; with none, a tablet held portrait starts
 * collapsed (the open sidebar takes a third of its width) and everything else starts expanded.
 */
import { useState, useSyncExternalStore } from "react";
import { MOBILE_BREAKPOINT } from "~/hooks/use-mobile";

/** A touch screen, so a tall window on a computer does not count. */
export const TABLET_PORTRAIT = `(orientation: portrait) and (pointer: coarse) and (min-width: ${MOBILE_BREAKPOINT}px) and (max-width: 1199px)`;

function subscribeToViewport(onChange: () => void) {
  const query = window.matchMedia(TABLET_PORTRAIT);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** For `SidebarProvider`'s `open` and `onOpenChange`. `stored` is the choice the server read from the cookie. */
export function useSidebarOpen(stored: boolean | null) {
  const [choice, setChoice] = useState(stored);
  // The server cannot know the viewport: it renders "expanded", and so does the first client render.
  const portraitTablet = useSyncExternalStore(
    subscribeToViewport,
    () => window.matchMedia(TABLET_PORTRAIT).matches,
    () => false,
  );
  return [choice ?? !portraitTablet, setChoice] as const;
}
