import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Ruler and Grid with centre guides (issue #151): two view toggles in the editor's top bar. They draw on the grid's overlay
// canvas, are kept per browser, and never touch the saved Design: no save request, no undo entry, the same file on export.

const COLS = 20;
const ROWS = 40;

/** A 20 × 40 loom with two colours, made through the app's own routes with the signed-in session. */
async function seedDesign(page: Page): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Ruler ${uid()}`,
    stitch: "loom",
    bead: "round-11",
    cols: String(COLS),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const grid = Array.from({ length: COLS * ROWS }, (_, i) => String(i % 2)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: COLS, rows: ROWS, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

async function openEditor(page: Page, id: string) {
  const ruler = page.getByRole("button", { name: "Ruler", exact: true });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(ruler).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** What the overlay canvas shows: pixels in the Ruler's top and left bands, and pixels in the Centre colour (magenta). */
async function overlay(page: Page) {
  return page.locator("canvas[data-grid-overlay]").evaluate((el) => {
    // This project's e2e type setup has no DOM lib, so the canvas is typed by the few members used here.
    const canvas = el as unknown as {
      width: number;
      height: number;
      getContext(kind: "2d"): { getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } } | null;
      ownerDocument: { defaultView: { devicePixelRatio: number } | null };
    };
    const { width, height } = canvas;
    const px = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const topBand = Math.round(16 * dpr);
    const leftBand = Math.round(24 * dpr);
    let top = 0;
    let left = 0;
    let centre = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (px[i + 3] === 0) continue;
        if (y < topBand) top++;
        else if (x < leftBand) left++;
        if (px[i + 3] === 255 && px[i] > 150 && px[i + 1] < 90 && px[i + 2] > 60 && px[i] > px[i + 2]) centre++;
      }
    }
    return { top, left, centre };
  });
}

const exported = async (page: Page, id: string) => (await page.request.get(`/designs/${id}/export`)).text();

test.describe("editor ruler and grid toggles", () => {
  test("both default to off, show on the overlay, survive a reload and leave the saved Design alone", async ({ page }) => {
    await signUp(page);
    const id = await seedDesign(page);
    const before = await exported(page, id);
    const saves: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes(`/designs/${id}`)) saves.push(r.url());
    });

    await openEditor(page, id);
    const ruler = page.getByRole("button", { name: "Ruler", exact: true });
    const grid = page.getByRole("button", { name: "Grid and centre lines", exact: true });
    await expect(ruler).toHaveAttribute("aria-pressed", "false");
    await expect(grid).toHaveAttribute("aria-pressed", "false");
    expect(await overlay(page)).toEqual({ top: 0, left: 0, centre: 0 });

    // Ruler on: the bands appear, no Centre colour yet. They work on their own.
    await ruler.click();
    await expect(ruler).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await overlay(page)).top).toBeGreaterThan(0);
    expect((await overlay(page)).left).toBeGreaterThan(0);
    expect((await overlay(page)).centre).toBe(0);

    // Grid on too: the Centre guides show in their colour.
    await grid.click();
    await expect(grid).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await overlay(page)).centre).toBeGreaterThan(0);
    expect((await overlay(page)).top).toBeGreaterThan(0);

    // Ruler off: the bands go, the guides stay.
    await ruler.click();
    await expect(ruler).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => (await overlay(page)).top).toBe(0);
    expect((await overlay(page)).centre).toBeGreaterThan(0);
    await ruler.click();

    // The choice is per browser: still on after a reload.
    await page.reload({ waitUntil: "networkidle" });
    await expect(ruler).toHaveAttribute("aria-pressed", "true");
    await expect(grid).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await overlay(page)).centre).toBeGreaterThan(0);
    expect((await overlay(page)).top).toBeGreaterThan(0);

    // The keys U and # flip them (listed in the shortcuts dialog), from the page, not from a field.
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("u");
    await expect(ruler).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("#");
    await expect(grid).toHaveAttribute("aria-pressed", "false");
    await expect.poll(async () => await overlay(page)).toEqual({ top: 0, left: 0, centre: 0 });

    // Nothing was edited: no undo entry, no save, and the Design file is byte for byte what it was.
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    await page.waitForTimeout(2_500); // longer than the editor waits before it saves an edit
    expect(saves).toEqual([]);
    expect(await exported(page, id)).toBe(before);
  });
});
