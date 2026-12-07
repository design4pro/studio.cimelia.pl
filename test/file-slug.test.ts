/**
 * fileSlug (spec #42, ticket #43; decision Q12): the one file name rule of the Design file (`<slug>.cimelia.json`)
 * and the Share image (`<slug>.png`). Pure: a name goes in, plain ASCII comes out.
 */
import { describe, expect, it } from "vitest";
import { fileSlug } from "~/lib/file-slug";

describe("fileSlug", () => {
  it("decision Q12: turns every Polish letter into its ASCII letter, lower case", () => {
    expect(fileSlug("Zażółć gęślą jaźń")).toBe("zazolc-gesla-jazn");
    expect(fileSlug("ĄĆĘŁŃÓŚŹŻ")).toBe("acelnoszz");
    expect(fileSlug("ąćęłńóśźż")).toBe("acelnoszz");
  });

  it("decision Q12: turns spaces and punctuation into single dashes, with none at the ends", () => {
    expect(fileSlug("Bransoletka  loom -- 11/0!")).toBe("bransoletka-loom-11-0");
    expect(fileSlug("  (Naszyjnik)  ")).toBe("naszyjnik");
    expect(fileSlug("C++ cuff")).toBe("c-cuff");
  });

  it("keeps digits and drops accents of other languages the same way", () => {
    expect(fileSlug("Café 2026")).toBe("cafe-2026");
  });

  it("decision Q12: a name with no letter or digit gives the fallback design", () => {
    expect(fileSlug("")).toBe("design");
    expect(fileSlug("   ")).toBe("design");
    expect(fileSlug("---!!!")).toBe("design");
    expect(fileSlug("🙂")).toBe("design");
  });

  it("near miss: a name that already is a slug stays as it is", () => {
    expect(fileSlug("loom-cuff-2")).toBe("loom-cuff-2");
  });

  it("only ever returns a-z, 0-9 and single dashes", () => {
    for (const name of ["Łódź", "żółw & ślimak", "A_B.C", "日本語", "x\ny\tz", "ǅ ß ø"]) {
      expect(fileSlug(name)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });
});
