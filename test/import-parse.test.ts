import { describe, expect, it } from "vitest";
import { detectColorFamily, detectFinish, parsePackage, parseProductPage } from "~/server/import/parse";
import royalStone from "./fixtures/royal-stone-toho-round-8-0-cobalt.html?raw";

const URL_ = "https://royal-stone.pl/pl/products/toho/toho-round/toho-round-8-0-3-0mm/toho-round-8-0-transparent-cobalt-10g-24581.html";

describe("parseProductPage (royal-stone.pl / IdoSell)", () => {
  const p = parseProductPage(royalStone, URL_);

  it("reads the reference Toho Round product", () => {
    expect(p).toMatchObject({
      name: "Toho Round 8/0 Transparent Cobalt [10g]",
      brand: "TOHO",
      series: "Round",
      manufacturerCode: "TR-08-8",
      sizeLabel: "8/0",
      sizeMm: 3,
      holeMm: 1,
      shape: "round",
      material: "szkło",
      colorName: "Transparent Cobalt",
      colorFamily: "blue",
      finish: "transparent",
      unit: "g",
      packageSize: 10,
      price: 4.3,
      currency: "PLN",
      supplier: "royal-stone.pl",
      sourceUrl: URL_,
    });
    expect(p.imageUrl).toMatch(/^https:\/\/royal-stone\.pl\/.+\.jpg$/);
    expect(p.categoryPath).toEqual(["TOHO", "Toho Round", "Toho Round 8.0 - 3,0mm"]);
  });
});

describe("parseProductPage (generic OpenGraph)", () => {
  it("falls back to meta tags", () => {
    const html = `<html><head><title>x</title>
      <meta property="og:title" content="Miyuki Delica 11/0 DB-0010 Black 5g">
      <meta property="og:image" content="/img/db10.jpg">
      <meta property="product:price:amount" content="12,50">
      <meta property="product:price:currency" content="PLN"></head></html>`;
    const p = parseProductPage(html, "https://shop.example.com/p/db10");
    expect(p).toMatchObject({
      name: "Miyuki Delica 11/0 DB-0010 Black 5g",
      brand: "Miyuki",
      sizeLabel: "11/0",
      shape: "cylinder",
      colorFamily: "black",
      unit: "g",
      packageSize: 5,
      price: 12.5,
      currency: "PLN",
      imageUrl: "https://shop.example.com/img/db10.jpg",
    });
  });
});

describe("detectors", () => {
  it.each([
    ["Silver-Lined Crystal", "silver-lined"],
    ["Permanent Finish Galvanized Starlight", "permanent-finish"],
    ["Opaque-Lustered Navy", "luster"],
    ["Matte Opaque Black", "matte"],
  ])("finish of %s", (text, finish) => expect(detectFinish(text)).toBe(finish));

  it.each([
    ["granatowy", "blue"],
    ["Transparent Siam Ruby", "red"],
    ["Crystal", "clear"],
  ])("color family of %s", (text, family) => expect(detectColorFamily(text)).toBe(family));

  it("parses packages", () => {
    expect(parsePackage("10 gramów")).toEqual({ size: 10, unit: "g" });
    expect(parsePackage("100 szt.")).toEqual({ size: 100, unit: "pcs" });
    expect(parsePackage("Nici Miyuki 50 m")).toEqual({ size: 50, unit: "m" });
  });
});
