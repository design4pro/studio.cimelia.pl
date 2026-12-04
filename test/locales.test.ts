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

  it("T5 (plan studio-staging §3.4): the staging badge strings exist, non-empty, in en and pl", () => {
    for (const lang of ["en", "pl"] as const) {
      const staging = (resources[lang].translation as { staging?: Record<string, unknown> }).staging;
      for (const key of ["badge", "badgeDescription"]) {
        expect(typeof staging?.[key], `${lang} staging.${key}`).toBe("string");
        expect((staging?.[key] as string).trim(), `${lang} staging.${key}`).not.toBe("");
      }
    }
  });
});
