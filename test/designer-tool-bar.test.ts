import { describe, expect, it } from "vitest";
import { disabledReasonKey } from "~/components/designer/tool-bar";

describe("disabledReasonKey (why a tool is disabled, shown in the rail tooltip and the More tools menu)", () => {
  it("asks for a second colour when the gradient has only one", () => {
    expect(disabledReasonKey("gradient", 1)).toBe("designs.editor.addSecondColorFirst");
  });

  it("asks for a first colour when the palette is empty", () => {
    expect(disabledReasonKey("gradient", 0)).toBe("designs.editor.addColorFirst");
    expect(disabledReasonKey("line", 0)).toBe("designs.editor.addColorFirst");
  });

  it("gives no reason for a tool that has enough colours", () => {
    expect(disabledReasonKey("gradient", 2)).toBeNull();
    expect(disabledReasonKey("line", 1)).toBeNull();
    expect(disabledReasonKey("hand", 0)).toBeNull();
  });
});
