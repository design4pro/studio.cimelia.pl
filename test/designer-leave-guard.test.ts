/**
 * Leave guard (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.8; §6 "test/designer-leave-guard.test.ts";
 * probe R7: proceed() ran twice; acceptance A33). Pure module.
 */
import { describe, expect, it } from "vitest";
import { createLeaveGuard } from "~/lib/designer/leave-guard";

const settle = () => new Promise((r) => setTimeout(r, 0));

/** A blocked navigation whose flush the test resolves by hand. */
function navigation() {
  const calls = { flush: 0, proceed: 0, askLeave: 0 };
  const pending: ((ok: boolean) => void)[] = [];
  const run = {
    flush: () => {
      calls.flush++;
      return new Promise<boolean>((r) => pending.push(r));
    },
    proceed: () => void calls.proceed++,
    askLeave: () => void calls.askLeave++,
  };
  return { calls, run, resolve: (ok: boolean, k = 0) => pending[k](ok), pending };
}

describe("createLeaveGuard", () => {
  it("R7: blocked('k1') twice (the effect running again) -> flush once, proceed once", async () => {
    const g = createLeaveGuard();
    const n = navigation();
    g.blocked("1:/catalog", n.run);
    g.blocked("1:/catalog", n.run);
    expect(n.calls.flush).toBe(1);
    n.resolve(true);
    await settle();
    g.blocked("1:/catalog", n.run); // and once more after the save, as in R7
    await settle();
    expect(n.calls).toEqual({ flush: 1, proceed: 1, askLeave: 0 });
  });

  it("R7 with a new run object on the re-render (flush changed identity): still once", async () => {
    const g = createLeaveGuard();
    const a = navigation();
    const b = navigation();
    g.blocked("1:/catalog", a.run);
    g.blocked("1:/catalog", b.run);
    a.resolve(true);
    await settle();
    expect(a.calls.proceed + b.calls.proceed).toBe(1);
    expect(a.calls.flush + b.calls.flush).toBe(1);
  });

  it("flush fails -> askLeave once, proceed never", async () => {
    const g = createLeaveGuard();
    const n = navigation();
    g.blocked("1:/catalog", n.run);
    g.blocked("1:/catalog", n.run);
    n.resolve(false);
    await settle();
    g.blocked("1:/catalog", n.run);
    await settle();
    expect(n.calls).toEqual({ flush: 1, proceed: 0, askLeave: 1 });
  });

  it("remount: clear() while the flush is still running, then it resolves -> neither proceed nor askLeave", async () => {
    for (const ok of [true, false]) {
      const g = createLeaveGuard();
      const n = navigation();
      g.blocked("1:/catalog", n.run);
      g.clear(); // the editor unmounted, or the user chose "Stay"
      n.resolve(ok);
      await settle();
      expect(n.calls, `flush ${ok}`).toEqual({ flush: 1, proceed: 0, askLeave: 0 });
    }
  });

  it("near miss: blocked('k1'), clear(), blocked('k1') again (a second try to the same place) -> handled twice", async () => {
    const g = createLeaveGuard();
    const n = navigation();
    g.blocked("1:/catalog", n.run);
    n.resolve(false, 0);
    await settle();
    g.clear();
    g.blocked("1:/catalog", n.run);
    expect(n.calls.flush).toBe(2);
    n.resolve(true, 1);
    await settle();
    expect(n.calls).toEqual({ flush: 2, proceed: 1, askLeave: 1 });
  });

  it("blocked('k1'), clear(), blocked('k2') -> each handled once", async () => {
    const g = createLeaveGuard();
    const n = navigation();
    g.blocked("1:/catalog", n.run);
    n.resolve(true, 0);
    await settle();
    g.clear();
    g.blocked("2:/designs", n.run);
    g.blocked("2:/designs", n.run);
    n.resolve(true, 1);
    await settle();
    expect(n.calls).toEqual({ flush: 2, proceed: 2, askLeave: 0 });
  });

  it("a stale flush from before clear() is ignored even when the same key is blocked again; only the new flush counts", async () => {
    const g = createLeaveGuard();
    const n = navigation();
    g.blocked("1:/catalog", n.run); // flush #0 pending
    g.clear();
    g.blocked("1:/catalog", n.run); // flush #1 pending
    n.resolve(true, 0); // the old one ends first
    await settle();
    expect(n.calls.proceed).toBe(0);
    n.resolve(true, 1);
    await settle();
    expect(n.calls).toEqual({ flush: 2, proceed: 1, askLeave: 0 });
  });
});
