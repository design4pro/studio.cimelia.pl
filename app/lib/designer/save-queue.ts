// One save request at a time (plan bead-designer-phase-2 §3.8, probe R7). Pure: no React, no fetch.
// Concurrent flush() calls share the running save. A change made while a request is in flight gets
// exactly one follow-up request when it returns. A conflict pauses the queue until resume().
import type { SavePayload } from "./save-payload";

export type SendResult = { ok: true; revision: string } | { ok: false; reason: "conflict" | "error" | "offline" };

export type SaveQueueOptions = {
  /** Reads the editor now: its version, the version the server has, and a payload builder. */
  take: () => { version: number; savedVersion: number; payload: () => SavePayload };
  send: (payload: SavePayload) => Promise<SendResult>;
  /** Called after each request with the version it carried. On ok the caller dispatches `saved`. */
  onResult: (result: SendResult & { version: number }) => void;
};

export type SaveQueue = {
  /** Saves until the server has the newest version. True when it does; false on conflict, error or offline. */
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

  async function run(): Promise<boolean> {
    for (;;) {
      if (paused) return false;
      const t = take();
      if (t.version <= Math.max(t.savedVersion, lastSaved)) return true;
      const version = t.version;
      let result: SendResult;
      try {
        result = await send(t.payload());
      } catch {
        result = { ok: false, reason: "error" };
      }
      if (result.ok) lastSaved = Math.max(lastSaved, version);
      else if (result.reason === "conflict") paused = true;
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
