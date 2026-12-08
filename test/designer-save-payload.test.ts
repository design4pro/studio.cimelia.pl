/**
 * Save payload (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.8; §6 "test/designer-save-payload.test.ts";
 * acceptance A14, A15). Pure module.
 * Rev 4 (2b, step 2b.2): F1, the worst case with a full mask in the 6-cells-per-character format (§3.15.1).
 */
import { describe, expect, it } from "vitest";
import { encodeMask } from "~/lib/beading/grid";
import { SYMBOLS } from "~/lib/beading/palette";
import { editorReducer, initEditor } from "~/lib/designer/editor-state";
import { MAX_SAVE_BYTES, toSavePayload } from "~/lib/designer/save-payload";
import { beadColor, customColor, makeDoc } from "./designer-fixtures";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

describe("size (A15)", () => {
  it("MAX_SAVE_BYTES is 60 KiB", () => {
    expect(MAX_SAVE_BYTES).toBe(60 * 1024);
  });

  it("A15 (2a worst case): 30 000 cells, no mask, 62 custom colours with 80-character Polish labels is under MAX_SAVE_BYTES", () => {
    let grid = "";
    for (let i = 0; i < 30_000; i++) grid += ALPHABET[i % 62];
    const label = "żółćęśąźń".repeat(9).slice(0, 80);
    const palette = SYMBOLS.map((sym, i) => customColor(sym, `#${(0xabc000 + i).toString(16)}`, label));
    const payload = toSavePayload(initEditor(makeDoc({ cols: 150, rows: 200, grid, palette })));
    expect(payload.grid).toHaveLength(30_000);
    expect(payload.mask).toBeNull();
    expect(payload.palette).toHaveLength(62);
    expect(new TextEncoder().encode(JSON.stringify(payload)).length).toBeLessThan(MAX_SAVE_BYTES);
  });

  // F1 (rev 4, §3.15.1): the mask is packed 6 cells per character (base64url), so a full mask is 5 000
  // characters. Planned worst case: 48 621 bytes (computed 2026-12-03), 12 819 under MAX_SAVE_BYTES.
  // Was it.skip in 2a: one character per cell came to 73 590 bytes.
  // Ticket #109: a save always names its Colourways, 37 bytes with none, so the worst case is 48 627 bytes.
  it("F1: the worst case (30 000 cells, every cell locked, 62 custom colours with 80-character Polish labels) is at most 48 627 bytes and under MAX_SAVE_BYTES", () => {
    // Every cell painted with a mix of all 62 colours, every cell locked.
    let grid = "";
    for (let i = 0; i < 30_000; i++) grid += ALPHABET[i % 62];
    const label = "żółćęśąźń".repeat(9).slice(0, 80); // 80 characters, each 2 bytes in UTF-8
    expect([...label]).toHaveLength(80);
    expect(new TextEncoder().encode(label).length).toBe(160);
    const palette = SYMBOLS.map((sym, i) => customColor(sym, `#${(0xabc000 + i).toString(16)}`, label));
    const mask = encodeMask(new Uint8Array(30_000).fill(1));
    expect(mask).toHaveLength(5_000);
    const state = initEditor(makeDoc({ cols: 150, rows: 200, grid, mask, palette }));

    const payload = toSavePayload(state);
    // The worst case really was built (guards against a vacuous pass).
    expect(payload.grid).toHaveLength(30_000);
    expect(payload.mask).toBe(mask);
    expect(payload.mask).toHaveLength(5_000);
    expect(payload.palette).toHaveLength(62);
    expect(payload.palette.every((p) => p.kind === "custom" && p.label === label)).toBe(true);

    const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    expect(bytes).toBeLessThanOrEqual(48_627);
    expect(bytes).toBeLessThan(MAX_SAVE_BYTES);
  });

  it("near miss for F1: the 2a mask format (one character per cell) is not what the payload carries", () => {
    const mask = encodeMask(new Uint8Array(30_000).fill(1));
    expect(mask).not.toBe("1".repeat(30_000));
    // A 2a-format mask in a saved doc is not a mask any more: initEditor reads nothing locked.
    const state = initEditor(makeDoc({ cols: 150, rows: 200, mask: "1".repeat(30_000) }));
    expect(toSavePayload(state).mask).toBeNull();
  });
});

describe("mask (F1, §3.15.1)", () => {
  it('a doc mask survives initEditor → toSavePayload unchanged (cells 0 and 7 of 12 → "BC")', () => {
    const state = initEditor(makeDoc({ cols: 4, rows: 3, mask: "BC" }));
    expect(toSavePayload(state).mask).toBe("BC");
  });

  it("an all-zero mask is sent as null", () => {
    const state = initEditor(makeDoc({ cols: 4, rows: 3, mask: "AA" }));
    expect(toSavePayload(state).mask).toBeNull();
  });
});

describe("content (A14)", () => {
  it("bead entries carry only kind, beadId and symbol; custom entries carry kind, hex, label and symbol", () => {
    const state = initEditor(
      makeDoc({ cols: 2, rows: 1, grid: "01", palette: [beadColor("bead-1", "A"), customColor("B", "#00ff00", "green")] }),
    );
    const p = toSavePayload(state);
    expect(Object.keys(p.palette[0]).sort()).toEqual(["beadId", "kind", "symbol"]);
    expect(p.palette[0]).toEqual({ kind: "bead", beadId: "bead-1", symbol: "A" });
    expect(Object.keys(p.palette[1]).sort()).toEqual(["hex", "kind", "label", "symbol"]);
    expect(p.palette[1]).toEqual({ kind: "custom", hex: "#00ff00", label: "green", symbol: "B" });
  });

  it("carries the revision, the size and the grid in the grid alphabet; mask null when nothing is locked", () => {
    let state = initEditor(makeDoc({ cols: 3, rows: 2, palette: [customColor("A"), customColor("B")] }));
    state = [
      { type: "setTool", tool: "pencil" },
      { type: "setColor", index: 1 },
      { type: "strokeStart", cell: 0 },
      { type: "strokeMove", cell: 2 },
      { type: "strokeEnd" },
    ].reduce((s, a) => editorReducer(s, a as Parameters<typeof editorReducer>[1]), state);
    const p = toSavePayload(state);
    expect(p).toMatchObject({ revision: "rev-1", cols: 3, rows: 2, grid: "111...", mask: null });
  });

  it("uses the revision from a rebase", () => {
    const state = editorReducer(initEditor(makeDoc()), { type: "rebase", revision: "rev-7" });
    expect(toSavePayload(state).revision).toBe("rev-7");
  });

  it("has no server-owned keys at the top level", () => {
    const p = toSavePayload(initEditor(makeDoc()));
    expect(Object.keys(p).sort()).toEqual(["colorwayName", "colorways", "cols", "grid", "mask", "palette", "revision", "rows"]);
  });
});
