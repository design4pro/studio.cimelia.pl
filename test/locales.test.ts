import { describe, expect, it } from "vitest";
import resources from "~/locales";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v ? keys(v, `${prefix}${k}.`) : [`${prefix}${k.replace(/_(zero|one|two|few|many|other)$/, "")}`],
  );
}

describe("locales", () => {
  it("pl has exactly the same keys as en", () => {
    const en = [...new Set(keys(resources.en.translation))].sort();
    const pl = [...new Set(keys(resources.pl.translation))].sort();
    expect(pl).toEqual(en);
  });
});
