/**
 * Save queue (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.8; §6 "test/designer-save-queue.test.ts";
 * probe R7, acceptance A33). Pure module: `send` is a fake the test resolves by hand.
 */
import { describe, expect, it } from "vitest";
import { createSaveQueue, sendResultOf, type SendResult } from "~/lib/designer/save-queue";
import type { SavePayload } from "~/lib/designer/save-payload";

describe("sendResultOf (the save route's answers)", () => {
  const of = (status: number, body: unknown = {}) => sendResultOf(Response.json(body, { status }));

  it("spec #105 save cap: 413 is too large; 409 is a conflict; 200 gives the new revision", async () => {
    await expect(of(413, { error: "too_large" })).resolves.toEqual({ ok: false, reason: "tooLarge" });
    await expect(of(409)).resolves.toEqual({ ok: false, reason: "conflict" });
    await expect(of(200, { revision: "r2" })).resolves.toEqual({ ok: true, revision: "r2" });
  });

  it("near miss: any other refusal, and a 200 without a revision, are errors that are retried", async () => {
    for (const status of [400, 408, 414, 429, 500, 503]) {
      await expect(of(status)).resolves.toEqual({ ok: false, reason: "error" });
    }
    await expect(of(200, { revision: 2 })).resolves.toEqual({ ok: false, reason: "error" });
  });
});

/** Lets every pending promise callback run. */
const settle = () => new Promise((r) => setTimeout(r, 0));

/**
 * A fake editor plus a fake network. `onResult` does what the hook does: on success it records the
 * version as saved (the reducer's `saved` action).
 */
function harness() {
  const editor = { version: 0, savedVersion: 0 };
  const sends: { payload: SavePayload; resolve: (r: SendResult) => void }[] = [];
  const results: (SendResult & { version: number })[] = [];
  let revisions = 0;
  const queue = createSaveQueue({
    take: () => {
      const version = editor.version;
      return { version, savedVersion: editor.savedVersion, payload: () => ({ grid: `v${version}` }) as unknown as SavePayload };
    },
    send: (payload) => new Promise<SendResult>((resolve) => sends.push({ payload, resolve })),
    onResult: (r) => {
      results.push(r);
      if (r.ok) editor.savedVersion = Math.max(editor.savedVersion, r.version);
    },
  });
  const ok = (): SendResult => ({ ok: true, revision: `rev-${++revisions}` });
  const tracked = (p: Promise<boolean>) => {
    const t = { done: false, value: undefined as boolean | undefined };
    p.then((v) => Object.assign(t, { done: true, value: v }));
    return t;
  };
  return { editor, sends, results, queue, ok, tracked };
}

describe("createSaveQueue", () => {
  it("nothing new (version = savedVersion): flush resolves true and send is not called", async () => {
    const h = harness();
    await expect(h.queue.flush()).resolves.toBe(true);
    expect(h.sends).toHaveLength(0);
  });

  it("R7: two flush() calls at the same time make one send, and both resolve true", async () => {
    const h = harness();
    h.editor.version = 1;
    const a = h.tracked(h.queue.flush());
    const b = h.tracked(h.queue.flush());
    await settle();
    expect(h.sends).toHaveLength(1);
    expect(a.done || b.done).toBe(false);
    h.sends[0].resolve(h.ok());
    await settle();
    expect(h.sends).toHaveLength(1);
    expect(a).toMatchObject({ done: true, value: true });
    expect(b).toMatchObject({ done: true, value: true });
    expect(h.results).toEqual([{ ok: true, revision: "rev-1", version: 1 }]);
  });

  it("a change while a save runs: exactly one more send after the first returns, with the newest version; flush resolves true only after both", async () => {
    const h = harness();
    h.editor.version = 1;
    const f = h.tracked(h.queue.flush());
    await settle();
    expect(h.sends.map((s) => s.payload)).toEqual([{ grid: "v1" }]);
    h.editor.version = 2; // painted while the request was in flight
    h.editor.version = 3;
    h.sends[0].resolve(h.ok());
    await settle();
    expect(h.sends).toHaveLength(2);
    expect(h.sends[1].payload).toEqual({ grid: "v3" });
    expect(f.done).toBe(false);
    h.sends[1].resolve(h.ok());
    await settle();
    expect(f).toMatchObject({ done: true, value: true });
    expect(h.sends).toHaveLength(2);
    expect(h.results.map((r) => r.version)).toEqual([1, 3]);
  });

  it("a second flush while a save runs, after a change, still makes only one follow-up send", async () => {
    const h = harness();
    h.editor.version = 1;
    const a = h.tracked(h.queue.flush());
    await settle();
    h.editor.version = 2;
    const b = h.tracked(h.queue.flush());
    await settle();
    expect(h.sends).toHaveLength(1); // no second request while one runs
    h.sends[0].resolve(h.ok());
    await settle();
    expect(h.sends).toHaveLength(2);
    h.sends[1].resolve(h.ok());
    await settle();
    expect(h.sends).toHaveLength(2);
    expect(a.value).toBe(true);
    expect(b.value).toBe(true);
  });

  it("near miss: two flushes with a change between them, the second after the first returned, make two sends", async () => {
    const h = harness();
    h.editor.version = 1;
    const first = h.queue.flush();
    await settle();
    h.sends[0].resolve(h.ok());
    await expect(first).resolves.toBe(true);
    h.editor.version = 2;
    const second = h.queue.flush();
    await settle();
    expect(h.sends).toHaveLength(2);
    expect(h.sends[1].payload).toEqual({ grid: "v2" });
    h.sends[1].resolve(h.ok());
    await expect(second).resolves.toBe(true);
  });

  it("conflict: flush resolves false; later flushes send nothing until resume(); after resume() one send", async () => {
    const h = harness();
    h.editor.version = 1;
    const f = h.queue.flush();
    await settle();
    h.sends[0].resolve({ ok: false, reason: "conflict" });
    await expect(f).resolves.toBe(false);
    expect(h.results).toEqual([{ ok: false, reason: "conflict", version: 1 }]);

    h.editor.version = 2;
    await expect(h.queue.flush()).resolves.toBe(false);
    await expect(h.queue.flush()).resolves.toBe(false);
    expect(h.sends).toHaveLength(1);

    h.queue.resume();
    const after = h.queue.flush();
    await settle();
    expect(h.sends).toHaveLength(2);
    expect(h.sends[1].payload).toEqual({ grid: "v2" });
    h.sends[1].resolve(h.ok());
    await expect(after).resolves.toBe(true);
  });

  it("error: flush resolves false; the next flush sends again", async () => {
    const h = harness();
    h.editor.version = 1;
    const f = h.queue.flush();
    await settle();
    h.sends[0].resolve({ ok: false, reason: "error" });
    await expect(f).resolves.toBe(false);
    const again = h.queue.flush();
    await settle();
    expect(h.sends).toHaveLength(2);
    expect(h.sends[1].payload).toEqual({ grid: "v1" });
    h.sends[1].resolve(h.ok());
    await expect(again).resolves.toBe(true);
  });

  it("offline behaves like error: false, and the next flush sends again", async () => {
    const h = harness();
    h.editor.version = 1;
    const f = h.queue.flush();
    await settle();
    h.sends[0].resolve({ ok: false, reason: "offline" });
    await expect(f).resolves.toBe(false);
    void h.queue.flush();
    await settle();
    expect(h.sends).toHaveLength(2);
  });

  it("spec #105 save cap: too large: later flushes of the same change send nothing; the next change is sent", async () => {
    const h = harness();
    h.editor.version = 1;
    const f = h.queue.flush();
    await settle();
    h.sends[0].resolve({ ok: false, reason: "tooLarge" });
    await expect(f).resolves.toBe(false);

    // The retry, the online event and leaving the page all flush: the same body would be refused again.
    await expect(h.queue.flush()).resolves.toBe(false);
    await expect(h.queue.flush()).resolves.toBe(false);
    expect(h.sends).toHaveLength(1);
    expect(h.results).toEqual([{ ok: false, reason: "tooLarge", version: 1 }]);

    h.editor.version = 2; // a change, perhaps one that made the Design smaller
    const after = h.queue.flush();
    await settle();
    expect(h.sends).toHaveLength(2);
    h.sends[1].resolve(h.ok());
    await expect(after).resolves.toBe(true);
  });

  it("a failed save does not start a follow-up send by itself, even if the version moved on", async () => {
    const h = harness();
    h.editor.version = 1;
    const f = h.queue.flush();
    await settle();
    h.editor.version = 2;
    h.sends[0].resolve({ ok: false, reason: "error" });
    await expect(f).resolves.toBe(false);
    await settle();
    expect(h.sends).toHaveLength(1); // retries are the hook's job (5 s, 15 s, 30 s)
  });
});
