/**
 * The states a Palette row marks with one icon and the preview popover spells out (issue #240). Pure: the popover's
 * badges are named in e2e/tests/palette-preview.spec.ts.
 */
import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { type PaletteStatus, paletteStateLabel, paletteStates, paletteStatus, rowStatusState } from "~/components/designer/palette-status";
import type { ColorStat, PaletteView } from "~/components/designer/types";
import resources from "~/locales";

async function translator(lng: "en" | "pl") {
  const i18n = i18next.createInstance();
  await i18n.init({ resources, lng, fallbackLng: false });
  return i18n.t.bind(i18n);
}

const bead = (over: Record<string, unknown> = {}): PaletteView =>
  ({
    kind: "bead",
    beadId: "b1",
    symbol: "A",
    hex: "#1a2b3c",
    code: "TR-11-8F",
    label: "Cobalt",
    bead: { id: "b1", name: "Cobalt", sizeLabel: "11/0", archived: false, ...over },
  }) as unknown as PaletteView;

const custom = { kind: "custom", symbol: "B", hex: "#c0392b", label: "Red", bead: null } as unknown as PaletteView;

const stat = (over: Partial<ColorStat> = {}): ColorStat => ({
  index: 0,
  count: 80,
  grams: 0.8,
  stock: { quantity: 50, unit: "g", archived: false },
  stockState: "ok",
  ...over,
});

const NONE = { short: false, otherSize: null, archived: false, noStock: false, unknown: false };

describe("paletteStatus", () => {
  it("a bead of the design's size with enough stock has no state", () => {
    expect(paletteStatus(bead(), stat(), "11/0")).toEqual(NONE);
  });

  it("short: painted, and the linked stock does not cover the need", () => {
    expect(paletteStatus(bead(), stat({ stockState: "short" }), "11/0").short).toBe(true);
  });

  it("near miss: stock that is short but not painted is not short", () => {
    expect(paletteStatus(bead(), stat({ count: 0, stockState: "short" }), "11/0").short).toBe(false);
  });

  it("other size: the bead's own size, normalised, when it is not the design's", () => {
    expect(paletteStatus(bead({ sizeLabel: "15/0" }), stat(), "11/0").otherSize).toBe("15/0");
    expect(paletteStatus(bead({ sizeLabel: "15/0" }), undefined, "11/0").otherSize).toBe("15/0");
  });

  it("near miss: the design's own size, and a bead with no size, are not another size", () => {
    expect(paletteStatus(bead({ sizeLabel: "11/0" }), stat(), "11/0").otherSize).toBeNull();
    expect(paletteStatus(bead({ sizeLabel: null }), stat(), "11/0").otherSize).toBeNull();
  });

  it("archived: an archived bead, painted or not", () => {
    expect(paletteStatus(bead({ archived: true }), stat({ count: 0 }), "11/0").archived).toBe(true);
    expect(paletteStatus(bead({ archived: false }), stat(), "11/0").archived).toBe(false);
  });

  it("no stock: a painted bead with no stock item linked", () => {
    expect(paletteStatus(bead(), stat({ stock: null, stockState: "unknown" }), "11/0").noStock).toBe(true);
  });

  it("near miss: a bead that is not painted, or has stock, is not 'no stock'", () => {
    expect(paletteStatus(bead(), stat({ count: 0, stock: null, stockState: "unknown" }), "11/0").noStock).toBe(false);
    expect(paletteStatus(bead(), stat(), "11/0").noStock).toBe(false);
  });

  it("unknown: painted, with stock that can't be compared (no beads per gram)", () => {
    const s = paletteStatus(bead(), stat({ grams: null, stockState: "unknown" }), "11/0");
    expect(s.unknown).toBe(true);
    expect(s.noStock).toBe(false);
  });

  it("near miss: unknown without a stock item is 'no stock', not 'unknown'", () => {
    expect(paletteStatus(bead(), stat({ stock: null, stockState: "unknown" }), "11/0").unknown).toBe(false);
  });

  it("a custom colour has no state of a bead, painted or not", () => {
    expect(paletteStatus(custom, stat({ stock: null, stockState: "unknown" }), "11/0")).toEqual(NONE);
    expect(paletteStatus(custom, undefined, "11/0")).toEqual(NONE);
  });

  it("a bead entry whose bead is gone reads as a custom colour", () => {
    const gone = {
      kind: "bead",
      beadId: "x",
      symbol: "C",
      hex: "#112233",
      code: "X-1",
      label: "Gone",
      bead: null,
    } as unknown as PaletteView;
    expect(paletteStatus(gone, stat({ stock: null }), "11/0")).toEqual(NONE);
  });
});

// One list of states, read by the row's icon, the radio's words and the popover's badges.
const only = (over: Partial<PaletteStatus>): PaletteStatus => ({ ...NONE, ...over });
const ALL = only({ short: true, otherSize: "15/0", archived: true, noStock: true });

describe("paletteStates", () => {
  it("no state, no entry; stock that can't be compared is a note, not a state", () => {
    expect(paletteStates(NONE)).toEqual([]);
    expect(paletteStates(only({ unknown: true }))).toEqual([]);
  });

  it("lists the states that apply, most pressing first: short, other size, archived, not in stock", () => {
    expect(paletteStates(ALL).map((s) => s.key)).toEqual(["short", "otherSize", "archived", "noStock"]);
    expect(paletteStates(only({ noStock: true, archived: true })).map((s) => s.key)).toEqual(["archived", "noStock"]);
  });

  it("tones: short is a warning, the rest muted", () => {
    expect(paletteStates(ALL).map((s) => s.tone)).toEqual(["warning", "muted", "muted", "muted"]);
  });
});

describe("the row's one status icon", () => {
  const icon = (status: PaletteStatus) => rowStatusState(paletteStates(status))?.icon ?? null;

  it("short wins over other size, which wins over archived", () => {
    expect(icon(only({ short: true, otherSize: "15/0", archived: true }))).toBe("alert");
    expect(icon(only({ otherSize: "15/0", archived: true }))).toBe("diameter");
    expect(icon(only({ archived: true }))).toBe("archive");
  });

  it("each state alone gets its own icon", () => {
    expect(icon(only({ short: true }))).toBe("alert");
    expect(icon(only({ otherSize: "15/0" }))).toBe("diameter");
  });

  it("near miss: not in stock has no icon, so it neither shows one nor hides a lower state's", () => {
    expect(icon(only({ noStock: true }))).toBeNull();
    expect(icon(only({ noStock: true, archived: true }))).toBe("archive");
    expect(icon(NONE)).toBeNull();
  });
});

describe("paletteStateLabel", () => {
  it("names each state in English, the other size with the bead's own", async () => {
    const t = await translator("en");
    expect(paletteStates(ALL).map((s) => paletteStateLabel(s, t))).toEqual(["Short", "Other size · 15/0", "Archived", "Not in stock"]);
  });

  it("names each state in Polish", async () => {
    const t = await translator("pl");
    expect(paletteStates(ALL).map((s) => paletteStateLabel(s, t))).toEqual([
      "Brakuje",
      "Inny rozmiar · 15/0",
      "Zarchiwizowany",
      "Brak w zapasach",
    ]);
  });

  it("near miss: the other size's own size is not in the label of the others", async () => {
    const t = await translator("en");
    expect(paletteStates(only({ short: true, otherSize: "15/0" })).map((s) => paletteStateLabel(s, t))[0]).toBe("Short");
  });
});
