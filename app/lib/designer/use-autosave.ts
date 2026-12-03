// Browser wiring for autosave (plan bead-designer-phase-2 §3.8): timers, online events, fetch, the
// in-app navigation blocker, beforeunload and pagehide. The rules live in save-queue.ts and leave-guard.ts.
// `beforeunload` and the pagehide `keepalive` fetch are browser behaviour still `unverified` (plan R8, R9).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPath, useBlocker } from "react-router";
import { debounceDelay, retryDelay } from "./autosave-timing";
import { editorReducer, isDirty, type EditorAction, type EditorState } from "./editor-state";
import { createLeaveGuard } from "./leave-guard";
import { createSaveQueue, type SendResult } from "./save-queue";
import { MAX_SAVE_BYTES, toSavePayload, type SavePayload } from "./save-payload";

export type AutosaveStatus = "saved" | "pending" | "saving" | "error" | "conflict" | "offline";
export { RETRY_DELAYS_MS, SAVE_DEBOUNCE_MS, SAVE_MAX_WAIT_MS } from "./autosave-timing";

type Net = "idle" | "saving" | "error" | "conflict" | "offline";

const saveUrl = (designId: string) => `/designs/${encodeURIComponent(designId)}/save`;
const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export function useAutosave({
  designId,
  state,
  dispatch,
}: {
  designId: string;
  state: EditorState;
  dispatch: (a: EditorAction) => void;
}): {
  status: AutosaveStatus;
  /** Same function for the life of the editor (it reads state through refs). */
  flush: () => Promise<boolean>;
  /** "Keep mine" after a conflict. Same function for the life of the editor. */
  overwrite: () => Promise<void>;
  /** The "Leave without saving?" dialog: open after a blocked navigation whose save failed. */
  leave: { open: boolean; confirm: () => void; cancel: () => void };
} {
  // The newest state for the queue, the timers and the listeners. Updated after each commit, and at once
  // for the `saved` and `rebase` actions the hook dispatches itself, so a follow-up save in the same tick
  // sends the new revision.
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const idRef = useRef(designId);
  idRef.current = designId;
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const mounted = useRef(true);

  const [net, setNet] = useState<Net>("idle");
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCount = useRef(0);
  const flushRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));

  const act = (a: Extract<EditorAction, { type: "saved" | "rebase" }>) => {
    stateRef.current = editorReducer(stateRef.current, a);
    dispatchRef.current(a);
  };

  const clearRetry = () => {
    if (retryTimer.current != null) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  };

  const [queue] = useState(() =>
    createSaveQueue({
      take: () => {
        const s = stateRef.current;
        return { version: s.version, savedVersion: s.savedVersion, payload: () => toSavePayload(s) };
      },
      send: async (payload: SavePayload): Promise<SendResult> => {
        if (isOffline()) return { ok: false, reason: "offline" };
        if (mounted.current) setNet("saving");
        try {
          const res = await fetch(saveUrl(idRef.current), {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (res.status === 409) return { ok: false, reason: "conflict" };
          if (!res.ok) return { ok: false, reason: "error" };
          const body = (await res.json()) as { revision?: unknown };
          return typeof body.revision === "string" ? { ok: true, revision: body.revision } : { ok: false, reason: "error" };
        } catch {
          return { ok: false, reason: isOffline() ? "offline" : "error" };
        }
      },
      onResult: (r) => {
        if (r.ok) {
          act({ type: "saved", version: r.version, revision: r.revision });
          retryCount.current = 0;
          clearRetry();
          if (mounted.current) setNet("idle");
          return;
        }
        if (!mounted.current) return;
        setNet(r.reason);
        if (r.reason === "error") {
          clearRetry();
          const delay = retryDelay(retryCount.current);
          retryCount.current++;
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            void flushRef.current();
          }, delay);
        }
      },
    }),
  );
  const [guard] = useState(createLeaveGuard);

  const flush = useCallback(() => queue.flush(), [queue]);
  flushRef.current = flush;

  const overwrite = useCallback(async () => {
    try {
      const res = await fetch(saveUrl(idRef.current), { headers: { accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { revision?: unknown };
      if (typeof body.revision !== "string") throw new Error("no revision");
      act({ type: "rebase", revision: body.revision });
    } catch {
      return; // still in conflict; the banner stays
    }
    queue.resume();
    if (mounted.current) setNet("idle");
    await queue.flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- act only touches refs
  }, [queue]);

  const dirty = isDirty(state);
  const stroking = state.stroke != null;

  // --- Timers: 1.5 s after the last change, at most 10 s after the first; never during a stroke, a
  // conflict or a pending retry (the retry timer owns the next attempt, so the backoff holds) ----------
  const firstDirtyAt = useRef<number | null>(null);
  useEffect(() => {
    if (!dirty) {
      firstDirtyAt.current = null;
      return;
    }
    const now = Date.now();
    firstDirtyAt.current ??= now;
    const wait = debounceDelay({
      dirty,
      stroking,
      conflict: net === "conflict",
      retryPending: retryTimer.current != null,
      firstDirtyAt: firstDirtyAt.current,
      now,
    });
    if (wait == null) return;
    const t = setTimeout(() => {
      // A save that failed after this timer was set has started a retry timer: leave the attempt to it.
      if (retryTimer.current == null) void flushRef.current();
    }, wait);
    return () => clearTimeout(t);
  }, [state.version, dirty, stroking, net]);

  // --- Back online: save again --------------------------------------------------------------------
  useEffect(() => {
    const onOnline = () => {
      if (isDirty(stateRef.current)) void flushRef.current();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // --- In-app navigation (probe R7): save first, then go on; ask if the save failed -----------------
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => isDirty(stateRef.current) && currentLocation.pathname !== nextLocation.pathname,
  );
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const blockCount = useRef(0);
  const blockKey = useRef<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  useEffect(() => {
    if (blocker.state !== "blocked") {
      blockKey.current = null;
      guard.clear();
      setLeaveOpen(false);
      return;
    }
    if (blockKey.current == null) blockKey.current = `${++blockCount.current}:${createPath(blocker.location)}`;
    const key = blockKey.current;
    guard.blocked(key, {
      flush,
      proceed: () => {
        const b = blockerRef.current;
        if (b.state === "blocked" && blockKey.current === key) b.proceed();
      },
      askLeave: () => {
        if (blockKey.current === key) setLeaveOpen(true);
      },
    });
  }, [blocker.state, blocker.location, flush, guard]);

  const confirmLeave = useCallback(() => {
    setLeaveOpen(false);
    const b = blockerRef.current;
    if (b.state === "blocked") b.proceed();
  }, []);
  const cancelLeave = useCallback(() => {
    setLeaveOpen(false);
    const b = blockerRef.current;
    if (b.state === "blocked") b.reset();
  }, []);

  // --- Reload, closing the tab, a Back that leaves the app (R8, R9: unverified) ---------------------
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  useEffect(() => {
    const onPageHide = () => {
      const s = stateRef.current;
      if (!isDirty(s) || queue.paused) return;
      const body = JSON.stringify(toSavePayload(s));
      if (new TextEncoder().encode(body).length >= MAX_SAVE_BYTES) return;
      try {
        void fetch(saveUrl(idRef.current), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
          keepalive: true,
        }).catch(() => {});
      } catch {
        // keepalive quota exceeded: nothing more can be done while the page goes away
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [queue]);

  // Set in the body, not only at creation: StrictMode (and any remount that keeps the refs) runs this
  // cleanup and then the effect again, and a `false` left behind would drop every later 409 or offline.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearRetry();
      guard.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount only
  }, []);

  let status: AutosaveStatus;
  if (net === "conflict" || net === "saving" || net === "error" || net === "offline") status = net;
  else status = dirty ? "pending" : "saved";

  return { status, flush, overwrite, leave: { open: leaveOpen, confirm: confirmLeave, cancel: cancelLeave } };
}
