// The Reference image's place, scale, opacity and lock in the editor (ticket #65, spec #60 decision 10). Outside the
// document: no undo entry, no revision, its own save, last write wins. Browser wiring only: the rules are in
// `~/lib/beading/reference-image` and the timing is the designer's autosave timing, as for Progress (ADR 0003).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { clampReference, type ReferenceImageView, type ReferenceSettings } from "~/lib/beading/reference-image";
import { debounceDelay, retryDelay } from "~/lib/designer/autosave-timing";
import { saveReferencePlacement } from "./reference-image-requests";
import type { EditorTool } from "./types";

/** Settings changed here, for the picture at `url`. A replaced picture has another URL, so they never move it. */
type Edit = { url: string; settings: ReferenceSettings };

export type ReferenceAdjust = (change: (settings: ReferenceSettings) => Partial<ReferenceSettings>) => void;

/**
 * `image` is the loader's. What was changed here wins over it while the picture is the same one. A change is saved
 * 1.5 s after the last one (10 s at most), and at once when the page is hidden or the editor closes. Choosing a drawing
 * tool ends "Move image", and so does locking.
 */
export function useReferencePlacement(designId: string, image: ReferenceImageView | null, tool: EditorTool) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const shown = useMemo(() => (image && edit?.url === image.url ? { ...image, ...edit.settings } : image), [image, edit]);
  const imageRef = useRef(image);
  imageRef.current = image;
  const { revalidate } = useRevalidator();
  const revalidateRef = useRef(revalidate);
  revalidateRef.current = revalidate;

  /** The newest settings of the picture, read by the next change before React has rendered the last one. */
  const latest = useRef<Edit | null>(null);
  /** Settings the server does not have yet. */
  const unsaved = useRef<Edit | null>(null);
  const firstUnsavedAt = useRef<number | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retries = useRef(0);
  const running = useRef<Promise<void> | null>(null);
  const mounted = useRef(true);

  const clearTimers = useCallback(() => {
    if (debounceTimer.current != null) clearTimeout(debounceTimer.current);
    if (retryTimer.current != null) clearTimeout(retryTimer.current);
    debounceTimer.current = null;
    retryTimer.current = null;
  }, []);

  /** Sends what is unsaved, one request at a time. Resolves when it is saved, refused, or waiting for a retry. */
  const flush = useCallback((): Promise<void> => {
    clearTimers();
    if (running.current) return running.current;
    const run = (async () => {
      for (;;) {
        const sending = unsaved.current;
        // Nothing to send, or the picture it was for has been replaced or removed.
        if (!sending || sending.url !== imageRef.current?.url) break;
        const result = await saveReferencePlacement(designId, sending.settings);
        if (result === "failed") {
          // A closed editor has had its last try; it must not go on retrying behind the next page.
          if (!mounted.current) return;
          clearTimers();
          retryTimer.current = setTimeout(
            () => {
              retryTimer.current = null;
              void flush();
            },
            retryDelay(retries.current++),
          );
          return;
        }
        retries.current = 0;
        // The picture or the design is gone: show what the server has.
        if (result === "refused") void revalidateRef.current();
        if (unsaved.current === sending) break;
      }
      unsaved.current = null;
      firstUnsavedAt.current = null;
    })().finally(() => {
      running.current = null;
    });
    running.current = run;
    return run;
  }, [designId, clearTimers]);

  const adjust = useCallback<ReferenceAdjust>(
    (change) => {
      const image = imageRef.current;
      if (!image) return;
      const { url, ...loaded } = image;
      const current = latest.current?.url === url ? latest.current.settings : loaded;
      const next = { url, settings: clampReference({ ...current, ...change(current) }) };
      latest.current = next;
      unsaved.current = next;
      setEdit(next);

      if (debounceTimer.current != null) clearTimeout(debounceTimer.current);
      const now = Date.now();
      firstUnsavedAt.current ??= now;
      const wait = debounceDelay({
        dirty: true,
        stroking: false,
        conflict: false,
        retryPending: retryTimer.current != null,
        firstDirtyAt: firstUnsavedAt.current,
        now,
      });
      debounceTimer.current = wait == null ? null : setTimeout(() => void flush(), wait);
    },
    [flush],
  );

  useEffect(() => {
    const sendNow = () => {
      const sending = unsaved.current;
      if (sending && sending.url === imageRef.current?.url) {
        void saveReferencePlacement(designId, sending.settings, fetch, { keepalive: true });
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendNow();
    };
    const onOnline = () => void flush();
    window.addEventListener("pagehide", sendNow);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    // Set here, not only at creation: StrictMode runs the cleanup and then the effect again.
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", sendNow);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimers();
      sendNow();
    };
  }, [designId, flush, clearTimers]);

  // --- "Move image" -------------------------------------------------------------------------------------
  /** The picture being moved, by URL, so a replaced one does not start out in "Move image". */
  const [movingUrl, setMovingUrl] = useState<string | null>(null);
  const moving = shown != null && !shown.locked && movingUrl === shown.url;
  const setMoving = useCallback((on: boolean) => setMovingUrl(on ? (imageRef.current?.url ?? null) : null), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new tool, however it was chosen, ends "Move image".
  useEffect(() => setMovingUrl(null), [tool]);
  const setLocked = useCallback(
    (locked: boolean) => {
      setMovingUrl(null);
      adjust(() => ({ locked }));
    },
    [adjust],
  );

  return { image: shown, moving, setMoving, setLocked, adjust, flush };
}
