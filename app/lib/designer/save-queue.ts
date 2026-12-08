// One save request at a time (plan bead-designer-phase-2 §3.8, probe R7). Pure: no React, no fetch.
// Concurrent flush() calls share the running save. A change made while a request is in flight gets
// exactly one follow-up request when it returns. A conflict pauses the queue until resume(). A change
// refused as too large is never sent again; the next change is.
import type { SavePayload } from "./save-payload";

export type SendResult = { ok: true; revision: string } | { ok: false; reason: "conflict" | "error" | "offline" | "tooLarge" };

/** What the save route's answer means. Throws on a 2xx body that is not JSON, which the queue reads as an error. */
export async function sendResultOf(res: Response): Promise<SendResult> {
  if (res.status === 409) return { ok: false, reason: "conflict" };
  if (res.status === 413) return { ok: false, reason: "tooLarge" };
  if (!res.ok) return { ok: false, reason: "error" };
  const body = (await res.json()) as { revision?: unknown };
  return typeof body.revision === "string" ? { ok: true, revision: body.revision } : { ok: false, reason: "error" };
}

export type SaveQueueOptions = {
  /** Reads the editor now: its version, the version the server has, and a payload builder. */
  take: () => { version: number; savedVersion: number; payload: () => SavePayload };
  send: (payload: SavePayload) => Promise<SendResult>;
  /** Called after each request with the version it carried. On ok the caller dispatches `saved`. */
  onResult: (result: SendResult & { version: number }) => void;
};

export type SaveQueue = {
  /** Saves until the server has the newest version. True when it does; false on conflict, error, offline or too large. */
  flush: () => Promise<boolean>;
  /** Ends the pause after a conflict (after "Keep mine" rebased the revision). */
  resume: () => void;
  readonly paused: boolean;
  readonly running: boolean;
};

export function createSaveQueue({ take, send, onResult }: SaveQueueOptions): SaveQueue {
  let running: Promise<boolean> | null = null;
  let paused = false;
  // The newest version this queue saved. Guards against a caller whose savedVersion lags a render behind.
  let lastSaved = -Infinity;
  /** The version whose body was too large. */
  let refused: number | null = null;

  async function run(): Promise<boolean> {
    for (;;) {
      if (paused) return false;
      const t = take();
      if (t.version <= Math.max(t.savedVersion, lastSaved)) return true;
      if (t.version === refused) return false;
      const version = t.version;
      let result: SendResult;
      try {
        result = await send(t.payload());
      } catch {
        result = { ok: false, reason: "error" };
      }
      if (result.ok) lastSaved = Math.max(lastSaved, version);
      else if (result.reason === "conflict") paused = true;
      else if (result.reason === "tooLarge") refused = version;
      onResult({ ...result, version });
      if (!result.ok) return false;
    }
  }

  return {
    flush() {
      if (paused) return Promise.resolve(false);
      if (!running) {
        running = run().finally(() => {
          running = null;
        });
      }
      return running;
    },
    resume() {
      paused = false;
    },
    get paused() {
      return paused;
    },
    get running() {
      return running != null;
    },
  };
}
