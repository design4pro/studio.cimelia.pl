import { describe, expect, it } from "vitest";
import { loadRefusal } from "../e2e/load-gate";

describe("e2e load gate", () => {
  it("refuses a local run above load 30 and names the override", () => {
    expect(loadRefusal(31, {})).toBe("Load average 31 is above 30: run e2e later or let CI run it (E2E_ANY_LOAD=1 overrides).");
  });

  it("allows a load of exactly 30 and refuses just above it", () => {
    expect(loadRefusal(30, {})).toBeNull();
    expect(loadRefusal(30.6, {})).not.toBeNull();
  });

  it("never refuses in CI", () => {
    expect(loadRefusal(186, { CI: "true" })).toBeNull();
  });

  it("runs at any load with E2E_ANY_LOAD=1, but not with it empty", () => {
    expect(loadRefusal(186, { E2E_ANY_LOAD: "1" })).toBeNull();
    expect(loadRefusal(186, { E2E_ANY_LOAD: "" })).not.toBeNull();
  });
});
