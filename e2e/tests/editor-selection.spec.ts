import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// The select tool's modes (issues #248 and #249): Rows, Rectangle and Colour, with add, subtract and invert. The Selection
// itself is checked by the unit tests; here the choices, the selection bar and real clicks, taps and drags on the canvas,
// on a desktop and on a phone.

const COLS = 8;
const ROWS = 6;

/** Two whole rows of red. */
const TWO_ROWS = "0".repeat(COLS * 2) + ".".repeat(COLS * (ROWS - 2));
/** Red at [0, 0], [0, 1] and [3, 4], blue at [2, 2]. */
const SCATTERED = Array.from({ length: COLS * ROWS }, (_, i) => ([0, 1, 28].includes(i) ? "0" : i === 18 ? "1" : ".")).join("");

const LOOM = { stitch: "loom", cols: COLS, rows: ROWS };

/** A design (an 8 × 6 loom unless told) with two colours, made through the app's own routes and opened. */
async function openDesign(page: Page, grid = TWO_ROWS, { stitch, cols, rows } = LOOM) {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Select ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(cols),
    rows: String(rows),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2b5cc0", label: "Blue", symbol: "B" },
  ];
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols, rows, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-grid-drawing]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** Where the bead at [row, column] (from 0) is on the screen. */
async function beadAt(page: Page, [row, col]: [number, number], cols = COLS, rows = ROWS) {
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  const pad = 24;
  return {
    x: box.x + pad + ((col + 0.5) * (box.width - 2 * pad)) / cols,
    y: box.y + pad + ((row + 0.5) * (box.height - 2 * pad)) / rows,
  };
}

/** A drag from one bead to another. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await beadAt(page, from);
  const b = await beadAt(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

/** A click with a key held. */
async function click(page: Page, bead: [number, number], key?: "Shift" | "Alt") {
  const { x, y } = await beadAt(page, bead);
  if (key) await page.keyboard.down(key);
  await page.mouse.click(x, y);
  if (key) await page.keyboard.up(key);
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

test("Colour selects a colour's beads; keys and controls add and subtract; invert and clear", async ({ page }) => {
  await openDesign(page, SCATTERED);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Select by colour" }).click();

  await click(page, [0, 0]);
  await expect(bar(page)).toContainText("3 cells");
  await click(page, [2, 2], "Shift");
  await expect(bar(page)).toContainText("4 cells");
  await click(page, [0, 1], "Alt");
  await expect(bar(page)).toContainText("Area 1 × 1");

  await page.getByRole("radio", { name: "Add to selection" }).click();
  await click(page, [3, 4]);
  await expect(bar(page)).toContainText("4 cells");
  await page.getByRole("radio", { name: "Subtract from selection" }).click();
  await click(page, [2, 2]);
  await expect(bar(page)).toContainText("3 cells");

  await bar(page).getByRole("button", { name: "Invert selection" }).click();
  await expect(bar(page)).toContainText("45 cells");
  await bar(page).getByRole("button", { name: "Clear selection" }).click();
  await expect(bar(page)).toHaveCount(0);
  // Clear also ends subtract, so the next click selects again.
  await expect(page.getByRole("radio", { name: "New selection" })).toBeChecked();
  await click(page, [0, 0]);
  await expect(bar(page)).toContainText("3 cells");
});

test("Escape ends subtract when nothing is selected", async ({ page }) => {
  await openDesign(page);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Subtract from selection" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radio", { name: "New selection" })).toBeChecked();
});

test("a strand selects beads: no rectangle, and they are counted as beads", async ({ page }) => {
  const strand = { stitch: "stringing", cols: 1, rows: 6 };
  await openDesign(page, "0.0...", strand);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Select beads" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Select rectangle" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Select by colour" }).click();
  // A short strand is drawn as one line, left to right: its six beads are six columns of the drawing.
  const { x, y } = await beadAt(page, [0, 0], strand.rows, strand.cols);
  await page.mouse.click(x, y);
  await expect(bar(page)).toContainText("2 beads");
});

test.describe("by finger on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** A choice in "More tools", by tapping. */
  async function choose(page: Page, name: string | RegExp) {
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.getByRole("button", { name: /^More tools/ }).tap();
    await page.getByRole("menuitemradio", { name }).tap();
  }
  const tapBead = async (page: Page, bead: [number, number]) => {
    const { x, y } = await beadAt(page, bead);
    await page.touchscreen.tap(x, y);
  };

  test("the selection bar's title is whole on the narrowest phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openDesign(page);
    await choose(page, /^Select\b.*V$/);
    await tapBead(page, [1, 1]);
    const title = bar(page).getByText("Rows 2–2");
    await expect(title).toBeVisible();
    const cut = await title.evaluate((el: { scrollWidth: number; clientWidth: number }) => el.scrollWidth > el.clientWidth);
    expect(cut).toBe(false);
    // All eight buttons (Flip, #252) stay inside the bar, and the bar inside 320 px. Measured against the bar, not the screen: the
    // editor's bottom bar is wider than this phone, so the view may be panned sideways.
    await expect(bar(page).getByRole("button")).toHaveCount(8);
    const frame = (await bar(page).boundingBox())!;
    expect(frame.width).toBeLessThanOrEqual(320);
    for (const button of await bar(page).getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(frame.x);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
    }
  });

  test("colour, add, subtract, invert and a dragged rectangle", async ({ page }) => {
    await openDesign(page, SCATTERED);
    await choose(page, /^Select\b.*V$/);
    await choose(page, "Select by colour");
    await tapBead(page, [0, 0]);
    await expect(bar(page)).toContainText("3 cells");
    await choose(page, "Add to selection");
    await tapBead(page, [2, 2]);
    await expect(bar(page)).toContainText("4 cells");
    await choose(page, "Subtract from selection");
    await tapBead(page, [2, 2]);
    await expect(bar(page)).toContainText("3 cells");
    await bar(page).getByRole("button", { name: "Invert selection" }).tap();
    await expect(bar(page)).toContainText("45 cells");
    // The bar fits the screen, with every button a finger wide.
    for (const button of await bar(page).getByRole("button").all()) {
      const box = (await button.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    await bar(page).getByRole("button", { name: "Clear selection" }).tap();
    await choose(page, "Select rectangle");
    // A finger drag, sent as touch events: Playwright's touchscreen only taps.
    const cdp = await page.context().newCDPSession(page);
    const from = await beadAt(page, [1, 1]);
    const to = await beadAt(page, [3, 4]);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(bar(page)).toContainText("Area 4 × 3");
  });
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
  await openDesign(page, TWO_ROWS, { ...LOOM, stitch: "peyote" });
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
    const names = [
      "Select",
      "Select rows",
      "Select rectangle",
      "Select by colour",
      "New selection",
      "Add to selection",
      "Subtract from selection",
    ];
    for (const name of names) {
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

test("with Add on, the arrow keys move the cursor, so the keyboard can build a Selection", async ({ page }) => {
  await openDesign(page, SCATTERED);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Select rectangle" }).click();
  const grid = page.getByRole("region", { name: "Bead grid" });
  await grid.focus();
  // The first arrow places the cursor on the first cell, which holds a bead; Space selects it.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(bar(page)).toContainText("Area 1 × 1");

  await page.getByRole("radio", { name: "Add to selection" }).click();
  await grid.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(bar(page)).toContainText("2 cells");
  // Nothing moved on the way, so there is nothing to undo.
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
});

test("on a strand all four arrows move a bead Selection one bead along it", async ({ page }) => {
  const strand = { stitch: "stringing", cols: 1, rows: 6 };
  await openDesign(page, "0.0...", strand);
  const expectSaved = watchSaves(page);
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await page.getByRole("radio", { name: "Select by colour" }).click();
  const { x, y } = await beadAt(page, [0, 0], strand.rows, strand.cols);
  await page.mouse.click(x, y);
  await expect(bar(page)).toContainText("2 beads");

  await page.keyboard.press("ArrowRight");
  await expectSaved([".0.0.."]);
  await page.keyboard.press("ArrowDown");
  await expectSaved(["..0.0."]);
  await page.keyboard.press("ArrowLeft");
  await expectSaved([".0.0.."]);
  await page.keyboard.press("ArrowUp");
  await expectSaved(["0.0..."]);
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
