import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Flip a Selection (issue #252): the menu in the selection bar, the saved grid and the half-bead hint. What a flip does
// to the cells is checked by the unit tests.

const COLS = 8;
const ROWS = 6;

/** An 8 × 6 design with three beads at the left of the first row, opened. */
async function openDesign(page: Page, stitch: "loom" | "peyote" | "brick", fringeRows = 0) {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Flip ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(COLS),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const grid = `000${".".repeat(COLS * ROWS - 3)}`;
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: COLS, rows: ROWS, grid, mask: null, palette, ...(stitch === "brick" ? { fringeRows } : {}) },
  });
  expect(saved.status(), "save grid").toBe(200);
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-grid-drawing]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return id;
}

/** The saved grid's first row, read back from the Design file. */
const savedRow = async (page: Page, id: string) => {
  const text = await (await page.request.get(`/designs/${id}/export`)).text();
  return /"grid":"([^"]*)"/.exec(text)?.[1].slice(0, COLS) ?? text.slice(0, 600);
};

/** Selects the whole first row with the select tool. */
async function selectFirstRow(page: Page) {
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + 24 + (box.height - 48) / ROWS / 4);
}

async function flip(page: Page, name: string) {
  await page.getByRole("toolbar", { name: "Selection" }).getByRole("button", { name: "Flip" }).click();
  await page.getByRole("menuitem", { name }).click();
}

test.beforeEach(async ({ page }) => {
  await signUp(page);
});

test("flips the selected row left to right, and undoes it in one step", async ({ page }) => {
  const id = await openDesign(page, "loom");
  await selectFirstRow(page);
  await flip(page, "Flip left and right");
  await expect.poll(() => savedRow(page, id)).toBe(".....000");
  await expect(page.getByText(/half a bead off/)).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect.poll(() => savedRow(page, id)).toBe("000.....");
});

test("says when the flipped beads sit half a bead off", async ({ page }) => {
  await openDesign(page, "peyote");
  await selectFirstRow(page);
  await flip(page, "Flip left and right");
  await expect(page.getByText("Mirrored beads sit half a bead off on this grid.")).toBeVisible();
});

test("the keyboard reaches a blocked direction and hears why", async ({ page }) => {
  await openDesign(page, "brick", 2);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  // Every row: the beads of the first would land in the Fringe.
  await page.mouse.move(box.x + box.width / 2, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 30, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("toolbar", { name: "Selection" }).getByRole("button", { name: "Flip" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Flip left and right" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const blocked = page.getByRole("menuitem", { name: "Flip top and bottom" });
  await expect(blocked).toBeFocused();
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAccessibleDescription(/Fringe/);
  await page.keyboard.press("Enter");
  await expect(blocked, "the menu stays open").toBeVisible();
});

test("on a phone the bar fits and Flip takes a finger", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDesign(page, "loom");
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("menuitemradio", { name: /^Select\b.*V$/ }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  const drawing = (await page.locator("[data-grid-drawing]").boundingBox())!;
  await page.mouse.click(drawing.x + drawing.width / 2, drawing.y + drawing.height / 2);
  const bar = page.getByRole("toolbar", { name: "Selection" });
  await expect(bar).toContainText(/Rows/);
  for (const button of await bar.getByRole("button").all()) {
    const box = (await button.boundingBox())!;
    expect(box.x, "inside the screen").toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, "inside the screen").toBeLessThanOrEqual(375);
  }
});

// The bar floats over the canvas, which is far narrower than the screen once the side panel shows.
for (const width of [1024, 1280])
  test(`at ${width} px the bar stays between the tool rail and the side panel`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openDesign(page, "loom");
    await selectFirstRow(page);
    const panel = (await page.getByRole("complementary", { name: "Palette and materials" }).boundingBox())!;
    const rail = (await page.getByRole("radio", { name: "Select", exact: true }).boundingBox())!;
    // Each button, not the toolbar: its box is held to the frame even when what is in it runs out.
    for (const button of await page.getByRole("toolbar", { name: "Selection" }).getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(rail.x + rail.width);
      expect(box.x + box.width).toBeLessThanOrEqual(panel.x);
    }
  });
