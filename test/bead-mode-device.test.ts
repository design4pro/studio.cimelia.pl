/**
 * Wake Lock and Fullscreen for Bead Mode (ticket #32): feature detection and behaviour against fake browser hosts.
 * The fakes stand in for the browser (a system boundary); how real iPad Safari answers is `unverified` until the manual
 * smoke checklist (e2e/bead-mode.smoke.md) is run there. Bead Mode must work without both.
 */
import { describe, expect, it } from "vitest";
import { type FullscreenHost, fullscreenSupport } from "~/lib/beading/fullscreen";
import { type KeepAwakeHost, keepAwake } from "~/lib/beading/wake-lock";

type Listener = () => void;

/** A document that records its listeners and can flip between visible and hidden. */
function fakeDocument(visibility: "visible" | "hidden" = "visible") {
  const listeners = new Map<string, Set<Listener>>();
  const doc = {
    visibilityState: visibility,
    addEventListener(type: string, fn: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners.get(type)?.delete(fn);
    },
  };
  return {
    doc,
    count: (type: string) => listeners.get(type)?.size ?? 0,
    fire(type: string) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
    setVisibility(v: "visible" | "hidden") {
      doc.visibilityState = v;
      this.fire("visibilitychange");
    },
  };
}

/** A Wake Lock whose `request` the test settles by hand. */
function fakeWakeLock(mode: "grant" | "refuse" = "grant") {
  const sentinels: { released: boolean; onrelease: Listener[] }[] = [];
  let requests = 0;
  const wakeLock = {
    async request(type: "screen") {
      expect(type).toBe("screen");
      requests++;
      if (mode === "refuse") throw new DOMException("not allowed", "NotAllowedError");
      const s = { released: false, onrelease: [] as Listener[] };
      sentinels.push(s);
      return {
        released: false,
        async release() {
          s.released = true;
        },
        addEventListener(_: "release", fn: Listener) {
          s.onrelease.push(fn);
        },
      };
    },
  };
  return { wakeLock, sentinels, requests: () => requests };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("keepAwake: the screen stays on while Bead Mode is open, where the browser can do it", () => {
  it("does nothing, and does not throw, without a Wake Lock", async () => {
    const d = fakeDocument();
    const stop = keepAwake({ navigator: {}, document: d.doc } satisfies KeepAwakeHost);
    await tick();
    expect(d.count("visibilitychange")).toBe(0);
    expect(() => stop()).not.toThrow();
  });

  it("asks for a screen lock when it starts", async () => {
    const d = fakeDocument();
    const w = fakeWakeLock();
    keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    await tick();
    expect(w.requests()).toBe(1);
    expect(w.sentinels.map((s) => s.released)).toEqual([false]);
  });

  it("swallows a refusal (low battery, no permission) and carries on without it", async () => {
    const d = fakeDocument();
    const w = fakeWakeLock("refuse");
    keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    await tick();
    expect(w.requests()).toBe(1);
  });

  it("asks again when the page comes back, because the browser drops the lock while it is hidden", async () => {
    const d = fakeDocument();
    const w = fakeWakeLock();
    keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    await tick();
    d.setVisibility("hidden");
    for (const s of w.sentinels) for (const fn of s.onrelease) fn(); // the browser's release event
    d.setVisibility("visible");
    await tick();
    expect(w.requests()).toBe(2);
  });

  it("near miss: coming back while the lock is still held does not ask a second time", async () => {
    const d = fakeDocument();
    const w = fakeWakeLock();
    keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    await tick();
    d.setVisibility("hidden");
    d.setVisibility("visible");
    await tick();
    expect(w.requests()).toBe(1);
  });

  it("near miss: a page that is hidden does not ask", async () => {
    const d = fakeDocument("hidden");
    const w = fakeWakeLock();
    keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    await tick();
    expect(w.requests()).toBe(0);
    d.setVisibility("visible");
    await tick();
    expect(w.requests()).toBe(1);
  });

  it("stopping releases the lock and stops listening", async () => {
    const d = fakeDocument();
    const w = fakeWakeLock();
    const stop = keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    await tick();
    stop();
    await tick();
    expect(w.sentinels.map((s) => s.released)).toEqual([true]);
    expect(d.count("visibilitychange")).toBe(0);
    d.setVisibility("hidden");
    d.setVisibility("visible");
    await tick();
    expect(w.requests()).toBe(1);
  });

  it("a lock granted after stopping is released at once", async () => {
    const d = fakeDocument();
    const w = fakeWakeLock();
    const stop = keepAwake({ navigator: { wakeLock: w.wakeLock }, document: d.doc });
    stop(); // before the request has settled
    await tick();
    expect(w.sentinels.map((s) => s.released)).toEqual([true]);
  });
});

/** A document with the Fullscreen API: `element` is what is fullscreen now. */
function fullscreenDocument(over: Partial<FullscreenHost> = {}) {
  const d = fakeDocument();
  let element: object | null = null;
  const root = {
    async requestFullscreen() {
      element = root;
      d.fire("fullscreenchange");
    },
  };
  const host = {
    ...d.doc,
    fullscreenEnabled: true,
    get fullscreenElement() {
      return element;
    },
    documentElement: root,
    async exitFullscreen() {
      element = null;
      d.fire("fullscreenchange");
    },
    ...over,
  } as FullscreenHost;
  return { host, d, leave: () => (element = null) };
}

describe("fullscreenSupport: a toggle only where the browser has the Fullscreen API", () => {
  it("is null when the browser has none", () => {
    expect(fullscreenSupport({ ...fakeDocument().doc, documentElement: {} } as unknown as FullscreenHost)).toBeNull();
  });

  it("is null when fullscreen is switched off for the page, even if the methods exist", () => {
    expect(fullscreenSupport(fullscreenDocument({ fullscreenEnabled: false }).host)).toBeNull();
  });

  it("near miss: enabled but with no way to ask for it is not supported", () => {
    const { host } = fullscreenDocument({ documentElement: {} });
    expect(fullscreenSupport(host)).toBeNull();
  });

  it("toggles in and out and tells its listeners", async () => {
    const { host } = fullscreenDocument();
    const fs = fullscreenSupport(host);
    expect(fs).not.toBeNull();
    const seen: boolean[] = [];
    const off = fs?.subscribe(() => seen.push(fs.active()));
    expect(fs?.active()).toBe(false);
    await fs?.toggle();
    expect(fs?.active()).toBe(true);
    await fs?.toggle();
    expect(fs?.active()).toBe(false);
    expect(seen).toEqual([true, false]);
    off?.();
  });

  it("supports the WebKit-prefixed API (iPad Safari)", async () => {
    const d = fakeDocument();
    let element: object | null = null;
    const root = {
      async webkitRequestFullscreen() {
        element = root;
        d.fire("webkitfullscreenchange");
      },
    };
    const host = {
      ...d.doc,
      webkitFullscreenEnabled: true,
      get webkitFullscreenElement() {
        return element;
      },
      documentElement: root,
      async webkitExitFullscreen() {
        element = null;
        d.fire("webkitfullscreenchange");
      },
    } as unknown as FullscreenHost;
    const fs = fullscreenSupport(host);
    expect(fs).not.toBeNull();
    let changes = 0;
    fs?.subscribe(() => changes++);
    await fs?.toggle();
    expect(fs?.active()).toBe(true);
    await fs?.toggle();
    expect(fs?.active()).toBe(false);
    expect(changes).toBe(2);
  });

  it("a refused request is swallowed: the page stays as it was", async () => {
    const { host } = fullscreenDocument({
      documentElement: {
        async requestFullscreen() {
          throw new TypeError("not allowed");
        },
      },
    });
    const fs = fullscreenSupport(host);
    await expect(fs?.toggle()).resolves.toBeUndefined();
    expect(fs?.active()).toBe(false);
  });

  it("unsubscribing stops the listener", async () => {
    const { host, d } = fullscreenDocument();
    const fs = fullscreenSupport(host);
    const off = fs?.subscribe(() => {});
    expect(d.count("fullscreenchange")).toBe(1);
    off?.();
    expect(d.count("fullscreenchange")).toBe(0);
  });
});
