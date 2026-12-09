/**
 * The editor's view preferences (issue #151): whether the Ruler and the Grid lines with Centre guides are on, kept per
 * browser (never in the Design). Pure module `~/lib/designer/view-prefs`; the hook around it only reads and writes
 * `localStorage`.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW_PREFS, parseViewPrefs, serialiseViewPrefs } from "~/lib/designer/view-prefs";

describe("view preferences", () => {
  it("both default to off", () => {
    expect(DEFAULT_VIEW_PREFS).toEqual({ ruler: false, grid: false });
    expect(parseViewPrefs(null)).toEqual({ ruler: false, grid: false });
  });

  it("what is saved reads back, each toggle on its own", () => {
    for (const prefs of [
      { ruler: true, grid: false },
      { ruler: false, grid: true },
      { ruler: true, grid: true },
    ]) {
      expect(parseViewPrefs(serialiseViewPrefs(prefs))).toEqual(prefs);
    }
  });

  it("near miss: text that is not saved preferences gives the defaults", () => {
    for (const raw of ["", "not json", "null", "[]", "true", '"ruler"', "{"]) {
      expect(parseViewPrefs(raw), raw).toEqual({ ruler: false, grid: false });
    }
  });

  it("near miss: only a real true turns a toggle on", () => {
    expect(parseViewPrefs('{"ruler":"true","grid":1}')).toEqual({ ruler: false, grid: false });
    expect(parseViewPrefs('{"ruler":true}')).toEqual({ ruler: true, grid: false });
    expect(parseViewPrefs('{"ruler":true,"other":9}')).toEqual({ ruler: true, grid: false });
  });
});
