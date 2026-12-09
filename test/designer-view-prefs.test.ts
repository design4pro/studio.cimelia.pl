/**
 * The editor's view preferences (issue #151): whether the Ruler and the Grid lines with Centre guides are on, kept per
 * browser (never in the Design). Pure module `~/lib/designer/view-prefs`; the hook around it only reads and writes
 * `localStorage`.
 */
import { describe, expect, it } from "vitest";
import { TOOLS } from "~/components/designer/tool-bar";
import { DEFAULT_VIEW_PREFS, GRID_KEY, parseViewPrefs, RULER_KEY, serialiseViewPrefs } from "~/lib/designer/view-prefs";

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

  it("the shortcut keys are plain lower-case letters (no AltGr), differ from each other and from every tool key", () => {
    // The editor's key listener returns on Alt, which AltGr sets on many layouts, so a symbol key such as "#" never fires.
    for (const key of [RULER_KEY, GRID_KEY]) expect(key, key).toMatch(/^[a-z]$/);
    expect(RULER_KEY).not.toBe(GRID_KEY);
    const toolKeys = TOOLS.flatMap((tool) => (tool.key ? [tool.key.toLowerCase()] : []));
    expect(toolKeys).not.toContain(RULER_KEY);
    expect(toolKeys).not.toContain(GRID_KEY);
    // Near miss: the check does see a real tool key.
    expect(toolKeys).toContain("g");
  });
});
