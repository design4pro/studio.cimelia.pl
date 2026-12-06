// Bead Mode's Progress on the server (ticket #30, ADR 0003). Browser wiring only: timers, fetch, and the pagehide,
// visibility, focus and online listeners. The rules are in `~/lib/beading/tracker-sync` (what is unsaved) and in the
// reducer (`~/lib/beading/bead-mode`); the timing is the designer's autosave timing (`~/lib/designer/autosave-timing`).
// `pagehide` with a `keepalive` fetch, and a send when the page turns hidden, are browser behaviour still `unverified`
// on iPad Safari (the designer's probes R8 and R9 say the same).
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import type { SaveStatus } from "~/components/designer/types";
import type { BeadMode, Progress } from "~/lib/beading/bead-mode";
import { initialSync, isDirty, type SyncAction, syncReducer } from "~/lib/beading/tracker-sync";
import { debounceDelay, retryDelay } from "~/lib/designer/autosave-timing";

type Net = "idle" | "saving" | "error" | "offline";

const trackerUrl = (designId: string) => `/designs/${encodeURIComponent(designId)}/tracker`;
const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

type Sent = "ok" | "retry" | "stale" | "offline";

/**
 * Progress for one design: the reducer's state, saved debounced (1.5 s after the last step, 10 s at most), at once when
 * the page is hidden or leaves (`pagehide`), and reloaded from the server when the tab regains focus (last write wins:
 * steps not sent yet are never replaced). A save the server refuses as stale (409, or 400: the design was resized in
 * another tab, so this tab's chart is out of date) reloads the page's data; the route then remounts on the new design.
 */
export function useBeadProgress({ designId, mode, saved }: { designId: string; mode: BeadMode; saved: Progress | null }) {
  const [state, dispatch] = useReducer(syncReducer(mode), saved, (raw) => {
    const result = mode.normalise(raw);
    return initialSync(result.ok ? result.progress : mode.initial());
  });
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });
  const dispatchRef = useRef<(a: SyncAction) => void>(dispatch);
  dispatchRef.current = dispatch;
  const idRef = useRef(designId);
  idRef.current = designId;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const [net, setNet] = useState<Net>("idle");
  const mounted = useRef(true);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCount = useRef(0);
  /** The version whose save the server refused as stale; nothing is sent again until a newer step is made. */
  const blockedAt = useRef<number | null>(null);
  const lastSaved = useRef(0);
  const running = useRef<Promise<boolean> | null>(null);
  const fetching = useRef(false);
  const flushRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));
  const { revalidate } = useRevalidator();
  const revalidateRef = useRef(revalidate);
  revalidateRef.current = revalidate;

  const clearRetry = useCallback(() => {
    if (retryTimer.current != null) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  }, []);

  const send = useCallback(async (progress: Progress): Promise<Sent> => {
    if (isOffline()) return "offline";
    if (mounted.current) setNet("saving");
    try {
      const res = await fetch(trackerUrl(idRef.current), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(progress),
      });
      if (res.ok) return "ok";
      return res.status === 400 || res.status === 404 || res.status === 409 ? "stale" : "retry";
    } catch {
      return isOffline() ? "offline" : "retry";
    }
  }, []);

  const flush = useCallback((): Promise<boolean> => {
    if (running.current) return running.current;
    const run = (async () => {
      for (;;) {
        const s = stateRef.current;
        if (s.version <= Math.max(s.savedVersion, lastSaved.current)) {
          if (mounted.current) setNet("idle");
          return true;
        }
        if (blockedAt.current === s.version) return false;
        const version = s.version;
        const result = await send(s.progress);
        if (result === "ok") {
          lastSaved.current = Math.max(lastSaved.current, version);
          retryCount.current = 0;
          clearRetry();
          dispatchRef.current({ type: "saved", version });
          continue;
        }
        if (!mounted.current) return false;
        if (result === "stale") {
          blockedAt.current = version;
          setNet("error");
          void revalidateRef.current();
          return false;
        }
        setNet(result === "offline" ? "offline" : "error");
        if (result === "retry") {
          clearRetry();
          const delay = retryDelay(retryCount.current);
          retryCount.current++;
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            void flushRef.current();
          }, delay);
        }
        return false;
      }
    })().finally(() => {
      running.current = null;
    });
    running.current = run;
    return run;
  }, [send, clearRetry]);
  flushRef.current = flush;

  const dirty = isDirty(state);

  // --- Debounce: 1.5 s after the last step, at most 10 s after the first unsaved one; the retry timer owns the next
  // attempt after a failure, and a stale refusal waits for a newer step --------------------------------------------
  const firstDirtyAt = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `net` re-runs the effect after every save attempt, so it re-reads the retry and stale refs.
  useEffect(() => {
    if (!dirty) {
      firstDirtyAt.current = null;
      return;
    }
    const now = Date.now();
    firstDirtyAt.current ??= now;
    const wait = debounceDelay({
      dirty,
      stroking: false,
      conflict: blockedAt.current === state.version,
      retryPending: retryTimer.current != null,
      firstDirtyAt: firstDirtyAt.current,
      now,
    });
    if (wait == null) return;
    const t = setTimeout(() => {
      if (retryTimer.current == null) void flushRef.current();
    }, wait);
    return () => clearTimeout(t);
  }, [dirty, state.version, net]);

  // --- Leaving: a keepalive send when the page is hidden or goes away; reload when it comes back ---------------------
  useEffect(() => {
    const sendNow = () => {
      const s = stateRef.current;
      if (!isDirty(s) || s.version <= lastSaved.current || blockedAt.current === s.version) return;
      try {
        void fetch(trackerUrl(idRef.current), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(s.progress),
          keepalive: true,
        }).catch(() => {});
      } catch {
        // keepalive quota exceeded: nothing more can be done while the page goes away
      }
    };
    const reload = async () => {
      // Never over steps that are not saved yet, and not while a request is on its way.
      if (fetching.current || running.current || isDirty(stateRef.current) || isOffline()) return;
      fetching.current = true;
      const at = stateRef.current.version;
      try {
        const res = await fetch(trackerUrl(idRef.current), { headers: { accept: "application/json" } });
        if (!res.ok) return;
        const body = (await res.json()) as { progress?: unknown };
        if (!mounted.current || stateRef.current.version !== at || body.progress == null) return;
        const result = modeRef.current.normalise(body.progress);
        if (result.ok) dispatchRef.current({ type: "adopt", progress: result.progress });
      } catch {
        // offline or a bad answer: keep what is on screen
      } finally {
        fetching.current = false;
      }
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? sendNow() : void reload());
    const onOnline = () => {
      if (isDirty(stateRef.current)) void flushRef.current();
    };
    window.addEventListener("pagehide", sendNow);
    window.addEventListener("focus", reload);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", sendNow);
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Set in the body, not only at creation: StrictMode runs the cleanup and then the effect again.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearRetry();
    };
  }, [clearRetry]);

  const status: SaveStatus = net === "idle" ? (dirty ? "pending" : "saved") : net;
  return { progress: state.progress, dispatch, status };
}
