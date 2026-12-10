/**
 * Open or collapsed, for the app sidebar. The user's stored choice wins; with none, a tablet held portrait starts
 * collapsed (the open sidebar takes a third of its width) and everything else starts expanded.
 */
import { useState, useSyncExternalStore } from "react";

const TABLET_PORTRAIT = "(orientation: portrait) and (min-width: 768px) and (max-width: 1199px)";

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

const never = () => () => {};

/** Collapses the element before it, the server-rendered sidebar, ahead of the first paint. */
const collapseScript = `(()=>{const s=document.currentScript.previousElementSibling;if(s&&matchMedia("${TABLET_PORTRAIT}").matches){s.dataset.state="collapsed";s.dataset.collapsible="icon"}})()`;

/**
 * Put right after `<Sidebar collapsible="icon">` when there is no stored choice, so a portrait tablet never shows the
 * sidebar open and then closes it. Only the server's HTML needs the script, so it goes away after hydration.
 */
export function SidebarDefaultScript() {
  const serverHtml = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
  return serverHtml ? <script dangerouslySetInnerHTML={{ __html: collapseScript }} /> : null;
}
