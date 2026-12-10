/** The sidebar's viewport default (app/hooks/use-sidebar-open.ts), applied to the server's HTML. */
import { useSyncExternalStore } from "react";
import { TABLET_PORTRAIT } from "~/hooks/use-sidebar-open";

const subscribeNever = () => () => {};

/** Collapses the element before it, the server-rendered sidebar, ahead of the first paint. */
const collapseScript = `(()=>{const s=document.currentScript.previousElementSibling;if(s&&matchMedia("${TABLET_PORTRAIT}").matches){s.dataset.state="collapsed";s.dataset.collapsible="icon"}})()`;

/**
 * Put right after `<Sidebar collapsible="icon">` when there is no stored choice, so a portrait tablet never shows the
 * sidebar open and then closes it. Only the server's HTML needs the script, so it goes away after hydration.
 */
export function SidebarDefaultScript() {
  const serverHtml = useSyncExternalStore(
    subscribeNever,
    () => false,
    () => true,
  );
  return serverHtml ? <script dangerouslySetInnerHTML={{ __html: collapseScript }} /> : null;
}
