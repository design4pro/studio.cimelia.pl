import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// The select tool's two modes (issue #248): Rows, as before, and Rectangle. The Selection itself is checked by the unit
// tests; here the mode choice, the selection bar and a real drag on the canvas, on a desktop and on a phone.

const COLS = 8;
const ROWS = 6;

/** An 8 × 6 loom with one colour, made through the app's own routes with the signed-in session, and opened. */
async function openDesign(page: Page, stitch: "loom" | "peyote" = "loom") {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Select ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(COLS),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const grid = "0".repeat(COLS * 2) + ".".repeat(COLS * (ROWS - 2));
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: COLS, rows: ROWS, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-grid-drawing]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** A drag from one bead to another, both as [row, column] from 0. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  const pad = 24;
  const at = ([row, col]: [number, number]) => ({
    x: box.x + pad + ((col + 0.5) * (box.width - 2 * pad)) / COLS,
    y: box.y + pad + ((row + 0.5) * (box.height - 2 * pad)) / ROWS,
  });
  const a = at(from);
  const b = at(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

const bar = (page: Page) => page.getByRole("toolbar", { name: "Selection" });

test.beforeEach(async ({ page }) => {
  await signUp(page);
});

test("Rows selects whole rows with their actions; Rectangle selects an area without Repeat", async ({ page }) => {
  await openDesign(page);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Select rows", exact: true })).toBeChecked();

  await drag(page, [1, 1], [2, 3]);
  await expect(bar(page)).toContainText("Rows 2–3");
  await expect(bar(page).getByRole("button", { name: "Copy" })).toBeVisible();

  await page.getByRole("radio", { name: "Select rectangle" }).click();
  // A drag from inside a Selection with beads moves it, so clear it first.
  await page.keyboard.press("Escape");
  await drag(page, [1, 1], [3, 4]);
  await expect(bar(page)).toContainText("Area 4 × 3");
  await expect(bar(page).getByRole("button", { name: "Cut" })).toBeVisible();
  await expect(bar(page).getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(bar(page).getByRole("button", { name: "Repeat" })).toHaveCount(0);
  // Nothing is copied, so there is nothing to paste yet.
  await expect(bar(page).getByRole("button", { name: "Paste" })).toBeDisabled();

  // A rectangle across the full width is a row Selection again.
  await drag(page, [4, 0], [4, COLS - 1]);
  await expect(bar(page)).toContainText("Rows 5–5");

  await page.keyboard.press("Escape");
  await expect(bar(page)).toHaveCount(0);
});

test("rows copied can be pasted from the bar with a rectangle selected, as with Ctrl+V", async ({ page }) => {
  await openDesign(page);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await drag(page, [1, 1], [1, 2]);
  await bar(page).getByRole("button", { name: "Copy" }).click();
  await page.getByRole("radio", { name: "Select rectangle" }).click();
  await drag(page, [3, 1], [4, 3]);
  await bar(page).getByRole("button", { name: "Paste" }).click();
  // The copied row lands at the rectangle's top row: 8 more red beads on the 16 there were.
  await expect(page.getByText("24", { exact: true })).toBeVisible();
});

/** The beads in the grid, as the Materials panel counts them. */
const beadCount = (page: Page, n: number) => expect(page.getByText(String(n), { exact: true })).toBeVisible();

test("cut and paste a rectangle with the keyboard and the bar, each one undo step", async ({ page }) => {
  await openDesign(page);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Select rectangle" }).click();
  await drag(page, [0, 0], [1, 2]);
  await page.keyboard.press("Control+x");
  await beadCount(page, 10);
  // The paste lands with its top-left on the selected cell.
  await drag(page, [3, 3], [3, 3]);
  await bar(page).getByRole("button", { name: "Paste" }).click();
  await beadCount(page, 16);
  await page.keyboard.press("Control+z");
  await beadCount(page, 10);
  await page.keyboard.press("Control+z");
  await beadCount(page, 16);

  // Copied beads paste over beads and empty cells alike; here six land on empty cells.
  await drag(page, [0, 0], [1, 2]);
  await bar(page).getByRole("button", { name: "Copy" }).click();
  await drag(page, [4, 4], [4, 4]);
  await page.keyboard.press("Control+v");
  await beadCount(page, 22);
});

test("a paste that would break the stagger says why, in the bar and on Ctrl+V", async ({ page }) => {
  await openDesign(page, "peyote");
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Select rectangle" }).click();
  await drag(page, [0, 0], [0, 1]);
  await page.keyboard.press("Control+c");
  await drag(page, [3, 1], [3, 1]);
  const why = "In peyote stitch, paste a multiple of 2 columns away from where the beads came from. Otherwise the pattern shifts.";
  await expect(page.getByText(why)).toBeVisible();
  await expect(bar(page).getByRole("button", { name: "Paste" })).toBeDisabled();
  await page.keyboard.press("Control+v");
  await expect(page.locator("[data-sonner-toast]")).toContainText(why);
  await beadCount(page, 16);
});

test.describe("on a touch screen with the rail", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true });

  test("the tools and the select modes take a finger", async ({ page }) => {
    await openDesign(page);
    await page.getByRole("radio", { name: "Select", exact: true }).tap();
    for (const name of ["Select", "Select rows", "Select rectangle"]) {
      const box = (await page.getByRole("radio", { name, exact: true }).boundingBox())!;
      expect(box.width, name).toBeGreaterThanOrEqual(44);
      expect(box.height, name).toBeGreaterThanOrEqual(44);
    }
  });
});

test("on a phone the mode is in More tools", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDesign(page);
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("menuitemradio", { name: /^Select\b.*V$/ }).click();
  // The first menu is still closing for a moment; a press on the button then would be lost with it.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.getByRole("button", { name: /^More tools/ }).click();
  await page.getByRole("menuitemradio", { name: "Select rectangle" }).click();
  await drag(page, [0, 0], [2, 2]);
  await expect(bar(page)).toContainText("Area 3 × 3");
});

/** Follows the autosave: `expectSaved` waits until the last grid sent is these rows. */
function watchSaves(page: Page) {
  let last = "";
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname.endsWith("/save")) last = request.postDataJSON().grid;
  });
  return (rows: string[]) => expect.poll(() => last, { timeout: 15_000 }).toBe(rows.join(""));
}

const red = "00......";
const blank = "........";

test("a Selection moves with the arrow keys and by a drag, stops at the edge, and each move is one undo step", async ({ page }) => {
  await openDesign(page);
  const expectSaved = watchSaves(page);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Select rectangle" }).click();
  await drag(page, [0, 0], [1, 1]);

  // The keys follow the drag, with no click back on the grid; the second press is at the left edge.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowLeft");
  await expectSaved(["..000000", "00000000", red, blank, blank, blank]);
  await expect(page.getByRole("radio", { name: "Select rectangle" })).toBeChecked();

  // A drag from a selected bead takes the beads along, as far as the edge.
  await drag(page, [2, 1], [5, 7]);
  await expectSaved(["..000000", "..000000", blank, blank, "......00", "......00"]);
  await expect(bar(page)).toContainText("Area 2 × 2");

  await page.keyboard.press("Control+z");
  await expectSaved(["..000000", "00000000", "00......", blank, blank, blank]);
  await page.keyboard.press("Control+z");
  await expectSaved(["00000000", "00000000", blank, blank, blank, blank]);
});

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a disabled Paste says why, with no hover", async ({ page }) => {
    await openDesign(page);
    await page.getByRole("button", { name: "More tools" }).tap();
    await page.getByRole("menuitemradio", { name: /^Select\b.*V$/ }).tap();
    await expect(page.getByRole("menu")).toHaveCount(0);
    const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);

    const paste = bar(page).getByRole("button", { name: "Paste" });
    const why = "Nothing to paste yet. Copy or cut first.";
    await expect(paste).toBeDisabled();
    await expect(page.getByText(why)).toBeVisible();
    await expect(paste).toHaveAccessibleDescription(why);

    await bar(page).getByRole("button", { name: "Copy" }).tap();
    // An empty row copies too, so there is something to paste now.
    await expect(paste).toBeEnabled();
    await expect(page.getByText(why)).toHaveCount(0);
  });
});
