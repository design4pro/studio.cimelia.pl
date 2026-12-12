import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { countParams, stockLimitParams } from "~/lib/format";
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

  // The limit reaches these from MAX_STOCK_AMOUNT, so none of them types it.
  it.each([
    ["en", "1,000,000"],
    ["pl", "1\u00a0000\u00a0000"],
  ])("the stock limit strings of %s show the limit they are given, in its format", async (lng, shown) => {
    const i18n = i18next.createInstance();
    await i18n.init({ resources, lng, fallbackLng: false });

    for (const key of [
      "inventory.bulk.skipped.over_limit",
      "stockImport.reasons.over_limit",
      "item.errors.limit",
      "shoppingList.toStock.errors.limit",
    ]) {
      expect(i18n.t(key as "item.errors.limit", { ...stockLimitParams(lng), count: 2 }), key).toContain(shown);
      expect(i18n.t(key as "item.errors.limit", { max: "7", count: 2 }), key).not.toContain("000");
    }
  });

  // Ticket #110: one Bead may sit in two Palette entries, so only the symbol tells their row controls apart.
  it.each(["en", "pl"])("story 23: the Palette row labels of %s name the entry's symbol", async (lng) => {
    const i18n = i18next.createInstance();
    await i18n.init({ resources, lng, fallbackLng: false });

    for (const key of ["designs.palette.rowMenu", "designs.palette.remove", "designs.palette.dragHandle"]) {
      const label = i18n.t(key as "designs.palette.rowMenu", { name: "Bead", symbol: "#" });
      expect(label, key).toContain("Bead");
      expect(label, key).toContain("#");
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

  // Issue #255: a Design is „projekt” in the UI; „wzór” is its picture, so the two must not take turns in one bar.
  it("the Stamp placement strings of pl call a Design „projekt”, not „wzór”", () => {
    const { place } = resources.pl.translation.designs.stamps;
    expect(place.noFringe).toContain("projekt");
    expect(place.refused.empty).toContain("projektu");
    expect(JSON.stringify(place)).not.toMatch(/wz(ór|or)/i);
  });
});
