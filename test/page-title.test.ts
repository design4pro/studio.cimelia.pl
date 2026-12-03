// Browser tab titles (`app/lib/page-title.ts`): route `meta` reads the locale from the root loader's data.
import { describe, expect, it } from "vitest";
import { metaLocale, pageTitle } from "~/lib/page-title";

const root = (locale: unknown) => ({ id: "root", loaderData: { locale } });
const layout = { id: "routes/app-layout", loaderData: { user: { id: "u1" } } };

describe("pageTitle", () => {
  it("gives the Polish title when the root loader says pl", () => {
    expect(pageTitle([root("pl"), layout], "designs")).toBe("Projekty · Cimelia");
    expect(pageTitle([root("pl"), layout], "newDesign")).toBe("Nowy projekt · Cimelia");
    expect(pageTitle([root("pl")], "login")).toBe("Logowanie · Cimelia Studio");
  });

  it("gives the English title when the root loader says en", () => {
    expect(pageTitle([root("en"), layout], "designs")).toBe("Designs · Cimelia");
    expect(pageTitle([root("en")], "signup")).toBe("Create account · Cimelia Studio");
  });

  it("falls back to English when there is no root data (error page)", () => {
    expect(pageTitle([], "designs")).toBe("Designs · Cimelia");
    expect(pageTitle([undefined, layout], "designs")).toBe("Designs · Cimelia");
    expect(pageTitle([{ id: "root" }], "designs")).toBe("Designs · Cimelia");
  });

  // Near misses: values that look like Polish but are not a supported locale id.
  it.each(["PL", "pl-PL", "pl ", "polish", 1, null])("falls back to English for locale %j", (locale) => {
    expect(metaLocale([root(locale)])).toBe("en");
    expect(pageTitle([root(locale)], "settings")).toBe("Settings · Cimelia");
  });

  // Near miss: a non-root match carrying `locale: "pl"` must not decide the language.
  it("reads the locale only from the match with id root", () => {
    const impostor = { id: "routes/settings", loaderData: { locale: "pl" } };
    expect(pageTitle([root("en"), impostor], "settings")).toBe("Settings · Cimelia");
    expect(pageTitle([impostor], "settings")).toBe("Settings · Cimelia");
    expect(pageTitle([{ id: "rootish", loaderData: { locale: "pl" } }], "settings")).toBe("Settings · Cimelia");
  });
});
