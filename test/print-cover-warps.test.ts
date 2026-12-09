/**
 * Ticket #157 (spec #153, ADR 0012; seam 3: the print sheet rendered to HTML, as print-charts.test.ts does): the Print
 * page cover shows a loom band as it will be woven. A loom cover builds its preview at step 1 (no downsampling), so with
 * Warps shown it draws all columns + 1 of them even for a Design the card downsamples, and a Cone Ending draws the cone.
 * Other stitches build the cover as before.
 *
 * Drawing units (ACROSS 20, ALONG 27, STAGGER_D 28; see design-preview.tsx), worked by hand for the viewBox literals:
 * - loom 10 columns x 60 rows, step 1: width 60 x 27 = 1620, height 10 x 20 = 200; with Warps (or a Cone) the viewBox grows
 *   by half an Edge warp (2) above and below: "0 -2 1620 204". A Cone reaches one band width (200) past each end:
 *   "-200 -2 2020 204".
 * - the same Design downsampled by 2 (the card): 5 columns x 30 rows, width 810, height 100.
 * - peyote 10 x 60 downsampled by 2 (5 x 30): 30 x 28 + 14 = 854 wide, 5 x 20 = 100 high.
 * - brick 10 x 60 downsampled by 2 (5 x 30): 30 x 20 = 600 wide, 5 x 28 + 14 = 154 high.
 * - stringing 1 x 100 downsampled by 3 (1 x 34), 24 beads to a line: 24 x 20 = 480 wide, 2 lines x 43 - 16 = 70 high.
 */
import i18next from "i18next";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { describe, expect, it } from "vitest";
import { type PrintDesign, PrintSheet } from "~/components/print/print-sheet";
import type { PrintSection } from "~/lib/beading/print-sections";
import type { LoomLook } from "~/lib/domain";
import resources from "~/locales";

const PALETTE = [
  { symbol: "A", hex: "#c0392b", label: "Red", code: null, beadsPerGram: null, lengthMm: null },
  { symbol: "B", hex: "#2980b9", label: "Blue", code: null, beadsPerGram: null, lengthMm: null },
];

const WARPS: LoomLook = { loomEnding: "square", warpShown: true, warpHex: "#ff0000" };

function design(stitch: PrintDesign["stitch"], cols: number, rows: number, look: LoomLook = WARPS): PrintDesign {
  const grid = Array.from({ length: cols * rows }, (_, i) => String(i % 2)).join("");
  return {
    id: "d1",
    name: "Test design",
    stitch,
    cols,
    rows,
    drop: 1,
    fringeRows: 0,
    grid,
    beadSize: "11/0",
    beadShape: "cylinder",
    cord: null,
    claspMm: null,
    palette: PALETTE,
    ...look,
  };
}

const COVER: Record<PrintSection, boolean> = { cover: true, colour: false, symbol: false, legend: false, words: false, thread: false };

async function cover(d: PrintDesign) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ resources, lng: "en", fallbackLng: "en", interpolation: { escapeValue: false } });
  return renderToString(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(PrintSheet, { design: d, legend: [], corner: "top-left", sections: COVER, paper: "a4", colourway: null }),
    ),
  );
}

const count = (html: string, needle: string) => html.split(needle).length - 1;
const viewBox = (html: string) => /<svg viewBox="([^"]*)"/.exec(html)?.[1];

describe("story 19: a loom cover draws every Warp, built at step 1", () => {
  it("story 19: a 10 x 60 loom, which the card downsamples to 5 columns, has 11 Warps and 2 Edge warps on the cover", async () => {
    const html = await cover(design("loom", 10, 60));
    expect(count(html, "data-warp=")).toBe(11);
    expect(count(html, 'data-warp="edge"')).toBe(2);
    expect(count(html, 'data-warp="inner"')).toBe(9);
    expect(count(html, 'stroke="#ff0000"')).toBe(11);
    expect(viewBox(html)).toBe("0 -2 1620 204");
  });

  it("story 19: a loom no larger than the card's preview has columns + 1 Warps too", async () => {
    expect(count(await cover(design("loom", 6, 6)), "data-warp=")).toBe(7);
  });

  it("near miss: a loom with Warps not shown has none, and no padded viewBox", async () => {
    const html = await cover(design("loom", 10, 60, { ...WARPS, warpShown: false }));
    expect(html).not.toContain("data-warp");
    expect(viewBox(html)).toBe("0 0 1620 200");
  });
});

describe("stories 7 and 9: a Cone loom cover has the cone", () => {
  it("story 7: a Cone ending draws a cone at each end, in the Warp colour, one line per Warp", async () => {
    const html = await cover(design("loom", 10, 60, { ...WARPS, loomEnding: "cone" }));
    expect(count(html, 'data-ending="cone"')).toBe(2);
    // 11 Warps drawn along the band, and 11 lines in each of the 2 cones.
    expect(count(html, "data-warp=")).toBe(11);
    expect(count(html, "<line")).toBe(11 + 22);
    expect(viewBox(html)).toBe("-200 -2 2020 204");
  });

  it("story 9: a Cone with Warps not shown still draws the cone, and no Warp along the band", async () => {
    const html = await cover(design("loom", 10, 60, { ...WARPS, loomEnding: "cone", warpShown: false }));
    expect(count(html, 'data-ending="cone"')).toBe(2);
    expect(html).not.toContain("data-warp");
  });

  it("near miss: a Square ending has no cone", async () => {
    expect(await cover(design("loom", 10, 60))).not.toContain("data-ending");
  });
});

describe("story 14: peyote, brick and stringing covers are unchanged", () => {
  // Whatever look the Design carries (the print page passes it for every stitch), these draw no Warp and no cone, and
  // keep the downsampled preview.
  const CONE: LoomLook = { loomEnding: "cone", warpShown: true, warpHex: "#ff0000" };

  it("story 14: peyote 10 x 60 stays downsampled (854 x 100), with no Warp and no cone", async () => {
    const html = await cover(design("peyote", 10, 60, CONE));
    expect(viewBox(html)).toBe("0 0 854 100");
    expect(html).not.toContain("data-warp");
    expect(html).not.toContain("data-ending");
  });

  it("story 14: brick 10 x 60 stays downsampled (600 x 154), with no Warp and no cone", async () => {
    const html = await cover(design("brick", 10, 60, CONE));
    expect(viewBox(html)).toBe("0 0 600 154");
    expect(html).not.toContain("data-warp");
    expect(html).not.toContain("data-ending");
  });

  it("story 14: stringing 1 x 100 stays downsampled (480 x 70), with no Warp and no cone", async () => {
    const html = await cover(design("stringing", 1, 100, CONE));
    expect(viewBox(html)).toBe("0 0 480 70");
    expect(html).not.toContain("data-warp");
    expect(html).not.toContain("data-ending");
  });
});
