import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadRefusal } from "../e2e/load-gate";

const machine = vi.hoisted(() => ({ load: 0 }));
vi.mock("node:os", () => ({ loadavg: () => [machine.load, 0, 0] }));
// Playwright does not run in workerd, and the config takes only these two from it.
vi.mock("@playwright/test", () => ({ defineConfig: (config: unknown) => config, devices: {} }));

describe("e2e load gate", () => {
  it("refuses a local run above load 30 and names the override", () => {
    expect(loadRefusal(31, {})).toBe("Load average 31.0 is above 30: run e2e later or let CI run it (E2E_ANY_LOAD=1 overrides).");
  });

  it("allows a load of exactly 30 and refuses just above it", () => {
    expect(loadRefusal(30, {})).toBeNull();
    expect(loadRefusal(30.6, {})).not.toBeNull();
  });

  it("shows one decimal, so a load of 30.1 never reads as 30 above 30", () => {
    expect(loadRefusal(30.1, {})).toBe("Load average 30.1 is above 30: run e2e later or let CI run it (E2E_ANY_LOAD=1 overrides).");
  });

  it("never refuses in CI", () => {
    expect(loadRefusal(186, { CI: "true" })).toBeNull();
  });

  it("runs at any load with E2E_ANY_LOAD=1, but not with it empty", () => {
    expect(loadRefusal(186, { E2E_ANY_LOAD: "1" })).toBeNull();
    expect(loadRefusal(186, { E2E_ANY_LOAD: "" })).not.toBeNull();
  });
});

describe("playwright.config.ts", () => {
  /** What Playwright does in its runner, and again in every worker: evaluate the config afresh, with the same environment. */
  async function loadConfigAt(load: number) {
    machine.load = load;
    vi.resetModules();
    await import("../playwright.config");
  }

  beforeEach(() => {
    for (const name of ["CI", "E2E_ANY_LOAD", "E2E_LOAD_CHECKED"]) vi.stubEnv(name, undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Loading the config is the first thing Playwright does, so a throw here comes before the migrations and the dev server.
  it("refuses to load on a loaded machine", async () => {
    await expect(loadConfigAt(186)).rejects.toThrow("is above 30");
  });

  it("checks once per run, so load rising later never fails a worker midway", async () => {
    await loadConfigAt(5);
    await expect(loadConfigAt(186)).resolves.toBeUndefined();
  });
});
