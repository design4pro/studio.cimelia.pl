// Which Palette row's preview popover is open (issue #240): one source of truth, so opening a preview closes any other,
// one pinned by the 3D toggle or the info button included. Rows read it with `useSyncExternalStore`; none listens to
// another.
//
// This module-level state is only ever written from a browser event handler (hover, focus, press, Escape) or an effect
// cleanup (`closePreview` when a row goes away), and effects and events never run during a server render, so no request
// shares it. A server render does not read it either: `BeadPreviewRow` passes `() => false` as the server snapshot. The
// same goes for the `givingBack` flag below, which only lives for the length of one `focus()` call in the browser.
const listeners = new Set<() => void>();
let openId: string | null = null;

const setOpenId = (id: string | null) => {
  if (id === openId) return;
  openId = id;
  for (const listener of listeners) listener();
};

/** The row whose preview is open, or null. */
export const openPreviewId = () => openId;

/** Opens this row's preview and closes whichever was open. */
export const openPreview = (id: string) => setOpenId(id);

/** Closes this row's preview; a no-op when another row's is the open one (it has already replaced it). */
export const closePreview = (id: string) => {
  if (openId === id) setOpenId(null);
};

let givingBack = false;

/**
 * Moves the focus to the info button of a row whose preview has just closed. While it does, `isGivingFocusBack` is true, so
 * the row's own focus handler does not take it for the keyboard arriving (which would open that preview again) and the
 * preview that replaced it does not take it for the focus leaving (which would close that one in turn).
 */
export function giveFocusBack(target: HTMLElement | null) {
  givingBack = true;
  try {
    target?.focus();
  } finally {
    givingBack = false;
  }
}

export const isGivingFocusBack = () => givingBack;

export function subscribePreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
