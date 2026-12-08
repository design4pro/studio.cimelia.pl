/**
 * Shared fixtures for the designer editor tests (plan docs/plans/bead-designer-phase-2-designer.md rev 2, §3.7–3.9).
 * Not a test file. Builds a `DesignDoc` (what `designs.get` returns and `initEditor` takes) without D1.
 */
import { resolveGeometry } from "~/lib/beading/geometry";
import type { EditorState, initEditor } from "~/lib/designer/editor-state";

export type DocInput = Parameters<typeof initEditor>[0];
export type PaletteViewT = EditorState["doc"]["palette"][number];

export function customColor(symbol: string, hex = "#ff0000", label = "red"): PaletteViewT {
  return { kind: "custom", symbol, hex, label, bead: null } as unknown as PaletteViewT;
}

export function beadColor(beadId: string, symbol: string, hex = "#112233"): PaletteViewT {
  return {
    kind: "bead",
    beadId,
    symbol,
    hex,
    code: "TR-11-8",
    label: `Bead ${beadId}`,
    bead: {
      id: beadId,
      name: `Bead ${beadId}`,
      colorHex: hex,
      code: "TR-11-8",
      sizeLabel: "11/0",
      archived: false,
      geometry: resolveGeometry({ sizeLabel: "11/0", shape: "round" }),
      stock: null,
    },
  } as unknown as PaletteViewT;
}

/** A loom Round 11/0 design; `grid` defaults to all empty. */
export function makeDoc(over: Partial<Record<string, unknown>> & { cols?: number; rows?: number } = {}): DocInput {
  const cols = over.cols ?? 5;
  const rows = over.rows ?? 4;
  const now = new Date("2026-12-03T10:00:00Z");
  return {
    id: "design-1",
    userId: "user-1",
    name: "Test",
    stitch: "loom",
    beadSize: "11/0",
    beadShape: "round",
    cols,
    rows,
    grid: ".".repeat(cols * rows),
    mask: null,
    palette: [],
    colorwayName: null,
    colorways: null,
    beadworkLengthMm: rows * 2.1,
    revision: "rev-1",
    wristCm: null,
    easeCm: 1.5,
    claspMm: 10,
    cord: null,
    collection: null,
    createdAt: now,
    updatedAt: now,
    ...over,
  } as unknown as DocInput;
}
