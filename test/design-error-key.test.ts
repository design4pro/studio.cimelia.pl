/**
 * The toast message of an answer from a design action (the design page and the design list share it): ADR 0009 added
 * `too_large`, which the two pages read the same way. Seam: `designErrorKey`.
 */
import { describe, expect, it } from "vitest";
import { designErrorKey } from "~/lib/designer/error-key";

describe("designErrorKey", () => {
  it.each([
    ["not_found", "designs.errors.not_found"],
    ["limit", "designs.errors.limit"],
    ["too_large", "designs.errors.too_large"],
  ])("ADR 0009 413: the error %s has its own message", (error, key) => {
    expect(designErrorKey(error)).toBe(key);
  });

  it.each([["invalid"], ["conflict"], [""], ["too_larger"], ["toString"], ["constructor"], [null], [undefined], [413]])(
    "ADR 0009 413: near miss, %s is the generic message",
    (error) => {
      expect(designErrorKey(error)).toBe("designs.errors.generic");
    },
  );
});
