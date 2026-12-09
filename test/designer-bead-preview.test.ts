/**
 * The facts a Palette row's preview popover lists (issue #149): which of a Bead's fields show, in which words, and that an
 * empty field is left out. Pure: the popover itself (hover, focus, touch) is in e2e/tests/palette-preview.spec.ts.
 */
import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { previewFacts } from "~/components/designer/bead-preview-facts";
import type { ColorStat, PaletteView } from "~/components/designer/types";
import { beadFacts, httpUrl } from "~/lib/beading/bead-facts";
import { resolveGeometry } from "~/lib/beading/geometry";
import resources from "~/locales";

async function translator(lng: "en" | "pl") {
  const i18n = i18next.createInstance();
  await i18n.init({ resources, lng, fallbackLng: false });
  return { t: i18n.t.bind(i18n), lang: lng };
}

const FULL = {
  imageKey: "u/cobalt.jpg",
  brand: "TOHO",
  finish: "ab",
  colorFamily: "blue",
  shape: "cylinder",
  supplier: "Royal Stone",
  price: 12.5,
  currency: "PLN",
  notes: "Hand wash only",
  sourceUrl: "https://royal-stone.pl/toho-tr-11-8f",
} as const;

const EMPTY = {
  imageKey: null,
  brand: null,
  finish: null,
  colorFamily: null,
  shape: null,
  supplier: null,
  price: null,
  currency: null,
  notes: null,
  sourceUrl: null,
} as const;

const beadEntry = (
  over: Record<string, unknown> = {},
  geometry = resolveGeometry({ sizeLabel: "11/0", shape: "cylinder", beadsPerGram: 190 }),
) =>
  ({
    kind: "bead",
    beadId: "b1",
    symbol: "A",
    hex: "#1a2b3c",
    code: "TR-11-8F",
    label: "Matte Cobalt AB",
    bead: {
      id: "b1",
      name: "Matte Cobalt AB",
      colorHex: "#1a2b3c",
      code: "TR-11-8F",
      sizeLabel: "11/0",
      archived: false,
      geometry,
      stock: null,
      ...FULL,
      ...over,
    },
  }) as unknown as PaletteView;

const custom = { kind: "custom", symbol: "B", hex: "#c0392b", label: "Red", bead: null } as unknown as PaletteView;

const stat = (over: Partial<ColorStat> = {}): ColorStat => ({
  index: 0,
  count: 400,
  grams: 3.7,
  stock: { quantity: 12, unit: "g", archived: false },
  stockState: "ok",
  ...over,
});

describe("previewFacts: a Bead", () => {
  it("lists brand, colour family, finish, size and shape, beads per gram, need, stock, supplier, price and notes, in that order", async () => {
    const { t, lang } = await translator("en");

    const facts = previewFacts(beadEntry(), stat(), t, lang);

    expect(facts.map((f) => [f.key, f.value])).toEqual([
      ["brand", "TOHO"],
      ["colorFamily", "Blue"],
      ["finish", "AB / Rainbow"],
      ["size", "11/0 · Cylinder"],
      ["beadsPerGram", "190"],
      ["need", "400 beads · ≈ 3.7 g"],
      ["stock", "12 g"],
      ["supplier", "Royal Stone"],
      // Intl puts a no-break space between the code and the amount.
      ["price", "PLN 12.50"],
      ["notes", "Hand wash only"],
    ]);
  });

  it("leaves out every field that is empty, never a dash", async () => {
    const { t, lang } = await translator("en");
    const geometry = resolveGeometry({ sizeLabel: null, shape: null });

    const facts = previewFacts(
      beadEntry({ ...EMPTY, sizeLabel: null, geometry }),
      stat({ count: 0, grams: null, stock: null, stockState: "unknown" }),
      t,
      lang,
    );

    expect(facts).toEqual([]);
  });

  it("near miss: notes of only spaces are empty, a price of 0 is a price", async () => {
    const { t, lang } = await translator("en");

    const facts = previewFacts(beadEntry({ notes: "   ", price: 0 }), undefined, t, lang);

    expect(facts.map((f) => f.key)).not.toContain("notes");
    expect(facts.find((f) => f.key === "price")?.value).toBe("PLN 0.00");
  });

  it("marks stock that does not cover the need, and keeps the need without grams when beads per gram is unknown", async () => {
    const { t, lang } = await translator("en");

    const facts = previewFacts(
      beadEntry(),
      stat({ grams: null, stockState: "short", stock: { quantity: 1, unit: "g", archived: false } }),
      t,
      lang,
    );

    expect(facts.find((f) => f.key === "stock")).toMatchObject({ value: "1 g", tone: "warning" });
    expect(facts.find((f) => f.key === "need")?.value).toBe("400 beads");
  });

  it("a default beads-per-gram value shows with ≈, the Bead's own value without", async () => {
    const { t, lang } = await translator("en");
    const guessed = resolveGeometry({ brand: "TOHO", sizeLabel: "11/0", shape: "round" });

    expect(previewFacts(beadEntry({}, guessed), undefined, t, lang).find((f) => f.key === "beadsPerGram")?.value).toMatch(/^≈ \d/);
    expect(previewFacts(beadEntry(), undefined, t, lang).find((f) => f.key === "beadsPerGram")?.value).toBe("190");
  });

  it("reads in Polish with Polish names and separators", async () => {
    const { t, lang } = await translator("pl");

    const facts = previewFacts(beadEntry({ price: 12.5, notes: null }), stat({ grams: 1234.5 }), t, lang);

    expect(facts.find((f) => f.key === "colorFamily")?.value).toBe("Niebieski");
    expect(facts.find((f) => f.key === "need")?.value).toMatch(/1\s?234,5 g$/);
  });
});

describe("previewFacts: a custom colour", () => {
  it("lists its hex, symbol and how many beads use it, and nothing of a Bead", async () => {
    const { t, lang } = await translator("en");

    const facts = previewFacts(custom, stat({ count: 100, grams: null, stock: null, stockState: "unknown" }), t, lang);

    expect(facts.map((f) => [f.key, f.value])).toEqual([
      ["hex", "#C0392B"],
      ["symbol", "B"],
      ["need", "100 beads"],
    ]);
  });

  it("a colour that is not on the grid shows no count", async () => {
    const { t, lang } = await translator("en");

    expect(previewFacts(custom, stat({ count: 0, grams: null }), t, lang).map((f) => f.key)).toEqual(["hex", "symbol"]);
  });

  it("a Bead entry whose Bead is gone reads as a custom colour with its stored hex", async () => {
    const { t, lang } = await translator("en");
    const gone = {
      kind: "bead",
      beadId: "x",
      symbol: "C",
      hex: "#112233",
      code: "X-1",
      label: "Gone",
      bead: null,
    } as unknown as PaletteView;

    expect(previewFacts(gone, undefined, t, lang).map((f) => f.key)).toEqual(["hex", "symbol"]);
  });
});

describe("beadFacts", () => {
  it("near miss: only http and https shop links are kept", () => {
    expect(httpUrl("https://royal-stone.pl/p")).toBe("https://royal-stone.pl/p");
    expect(httpUrl("http://royal-stone.pl/p")).toBe("http://royal-stone.pl/p");
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "ftp://royal-stone.pl/p",
      "//royal-stone.pl/p",
      "royal-stone.pl",
      "",
      null,
      undefined,
    ]) {
      expect(httpUrl(bad), String(bad)).toBeNull();
    }
  });

  it("copies the facts and nothing else from a Bead row", () => {
    const row = { ...FULL, id: "b1", userId: "u1", name: "x", archivedAt: null };

    expect(Object.keys(beadFacts(row)).sort()).toEqual(Object.keys(EMPTY).sort());
  });
});
