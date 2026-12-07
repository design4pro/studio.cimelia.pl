import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { countParams } from "~/lib/format";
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

  // The wizard's caption stands alone, so it takes the nominative, not the locative of "koraliki w 2 kolorach".
  it.each([
    ["pl", 1, "1 kolor"],
    ["pl", 2, "2 kolory"],
    ["pl", 5, "5 kolorów"],
    ["pl", 12, "12 kolorów"],
    ["pl", 22, "22 kolory"],
    ["en", 1, "1 colour"],
    ["en", 2, "2 colours"],
  ])("story 72: the pattern preview counts colours (%s, %i)", async (lng, count, caption) => {
    const i18n = i18next.createInstance();
    await i18n.init({ resources, lng, fallbackLng: false });

    expect(i18n.t("designs.photoPattern.colors", countParams(count, lng))).toBe(caption);
  });
});
