// Which Palette row's preview popover is open (issue #240): one source of truth, so opening a preview closes any other,
// one pinned by the 3D toggle or the info button included. Rows read it with `useSyncExternalStore`; none listens to
// another. It is only ever set from a user's event in the browser (a server render reads `null`), so no request shares it.
const listeners = new Set<() => void>();
let openId: string | null = null;

const set = (id: string | null) => {
  if (id === openId) return;
  openId = id;
  for (const listener of listeners) listener();
};

/** The row whose preview is open, or null. */
export const openPreviewId = () => openId;

/** Opens this row's preview and closes whichever was open. */
export const openPreview = (id: string) => set(id);

/** Closes this row's preview; a no-op when another row's is the open one (it has already replaced it). */
export const closePreview = (id: string) => {
  if (openId === id) set(null);
};

export function subscribePreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
