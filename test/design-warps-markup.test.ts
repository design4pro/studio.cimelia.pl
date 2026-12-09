/**
 * Ticket #154 (spec #153), the markup that must not change: what a Design that is not a loom renders as a thumbnail
 * once Warps exist. Seam: `DesignPreview` rendered to HTML with react-dom/server, as test/design-warps.test.ts does for
 * the card. The expected strings are written out in full from the drawing rules (ACROSS 20, ALONG 27, STAGGER_D 28, a
 * bead inset of 9), worked by hand for the 2 x 2 preview below, not taken from the component.
 *
 * The settings dialog cannot be rendered here: its Radix portal renders nothing on the server. That it has a loom
 * section on a loom only is checked in e2e/tests/loom-warps.spec.ts.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DesignPreview } from "~/components/designer/design-preview";
import { HEX, HexInput } from "~/components/designer/hex-input";
import type { Preview } from "~/components/designer/types";
import { DEFAULT_WARP_HEX } from "~/lib/domain";

/** Beads 0, 1 and 3 in one colour; cell 2 (row 2, column 1) empty. */
const preview: Preview = { cols: 2, rows: 2, cells: "00.0", colors: ["#336699"] };

const html = (stitch: "peyote" | "brick" | "stringing" | "loom", extra: Record<string, unknown> = {}) =>
  renderToString(createElement(DesignPreview, { preview, stitch, ...extra })).replace(/design-preview-[\w-]+/g, "id");

/** The thumbnail as it was before Warps: the viewBox, the empty beads of a staggered stitch (if any) and the beads. */
const pinned = (viewBox: string, empty: string, beads: string) =>
  `<svg viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" class="block max-h-full max-w-full">` +
  (empty
    ? `<path d="${empty}" stroke-linejoin="round" style="fill:var(--bead-empty);stroke:var(--bead-empty);stroke-width:14"></path>`
    : "") +
  `<use href="#id" style="--bead-fill:none;--bead-stroke:var(--swatch-edge);--bead-stroke-width:17"></use>` +
  `<g id="id" stroke-linejoin="round"><path d="${beads}" style="fill:var(--bead-fill, #336699);stroke:var(--bead-stroke, #336699);stroke-width:var(--bead-stroke-width, 14)"></path></g>` +
  `</svg>`;

const warpProps = { warpShown: true, warpHex: "#ff0000", designCols: 2 };

describe("story 14: the thumbnail of a stitch that is not a loom is the markup it had before Warps", () => {
  it("peyote: 70 x 40 (2 rows of 28 and a 14 stagger; 2 columns of 20), no Warp, no padded viewBox, whatever the Warp props say", () => {
    const out = html("peyote", warpProps);
    expect(out).toBe(pinned("0 0 70 40", "M37 9h10v2h-10z", "M9 9h10v2h-10zM23 29h10v2h-10zM51 29h10v2h-10z"));
    expect(out).not.toContain("data-warp");
    expect(out).not.toContain("#ff0000");
  });

  it("brick: 40 x 70 (2 rows of 20; 2 columns of 28 and a 14 stagger), no Warp, no padded viewBox", () => {
    const out = html("brick", warpProps);
    expect(out).toBe(pinned("0 0 40 70", "M29 23h2v10h-2z", "M9 9h2v10h-2zM9 37h2v10h-2zM29 51h2v10h-2z"));
    expect(out).not.toContain("data-warp");
    expect(out).not.toContain("#ff0000");
  });

  it("stringing: 80 x 27 (4 beads of 20 in one line), no Warp, no padded viewBox", () => {
    const out = html("stringing", warpProps);
    expect(out).toBe(pinned("0 0 80 27", "", "M9 9h2v9h-2zM29 9h2v9h-2zM69 9h2v9h-2z"));
    expect(out).not.toContain("data-warp");
    expect(out).not.toContain("#ff0000");
  });

  it("story 12: a loom with Warps off is 54 x 40 (2 rows of 27; 2 columns of 20), whatever its Warp colour", () => {
    const out = html("loom", { ...warpProps, warpShown: false });
    expect(out).toBe(
      `<svg viewBox="0 0 54 40" preserveAspectRatio="xMidYMid meet" aria-hidden="true" class="block max-h-full max-w-full">` +
        `<rect width="54" height="40" rx="7" fill="var(--bead-empty)"></rect>` +
        `<use href="#id" style="--bead-fill:none;--bead-stroke:var(--swatch-edge);--bead-stroke-width:17"></use>` +
        `<g id="id" stroke-linejoin="round"><path d="M9 9h9v2h-9zM9 29h9v2h-9zM36 29h9v2h-9z" style="fill:var(--bead-fill, #336699);stroke:var(--bead-stroke, #336699);stroke-width:var(--bead-stroke-width, 14)"></path></g>` +
        `</svg>`,
    );
  });

  it("near miss: the same props on a loom with Warps on do draw Warps, and the viewBox grows by half an Edge warp (2) each side", () => {
    const out = html("loom", warpProps);
    expect(out).toContain('data-warp="edge"');
    expect(out).toContain('viewBox="0 -2 54 44"'); // 2 rows x 27 wide, 2 columns x 20 high
  });
});

describe("the hex field of the Warp colour has one hex rule", () => {
  const field = (name?: string) =>
    renderToString(
      createElement(HexInput, { id: "h", name, label: "Colour", value: "", onChange: () => {}, valid: true, emptyIs: DEFAULT_WARP_HEX }),
    );
  /** The `pattern` the browser applies to the whole value. */
  const pattern = () => new RegExp(`^(?:${/pattern="([^"]+)"/.exec(field("warpHex"))?.[1]})$`);

  it("a posted field carries a pattern that accepts what HEX accepts and refuses what it refuses, near misses included", () => {
    for (const v of ["#c0392b", "#C0392B", "#000000"]) expect([v, pattern().test(v), HEX.test(v)]).toEqual([v, true, true]);
    for (const v of ["#c0392", "#c0392bb", "c0392b", "#c0392g", "red", " #c0392b", "#c0392b "])
      expect([v, pattern().test(v), HEX.test(v)]).toEqual([v, false, false]);
  });

  it("a field that is not posted has no pattern, and an empty one shows the default colour as its placeholder", () => {
    expect(field()).not.toContain("pattern=");
    expect(field("warpHex")).toContain('placeholder="#000000"');
  });
});
