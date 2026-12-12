import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Placing a Stamp (issue #255): the preview, the press, the drag and the keyboard, on the real canvas. Where the beads
// may go and what joins the Palette are checked by test/designer-stamp-place.test.ts.

const COLS = 8;
const ROWS = 6;
/** The canvas margin round the drawing, in CSS px. */
const PAD = 24;
const EMPTY_ROW = ".".repeat(COLS);
const RED = { kind: "custom", hex: "#c0392b", label: "Red" };
const GREEN = { kind: "custom", hex: "#16a34a", label: "Green" };

/** An empty 8 × 6 design with one colour, made through the app's own routes, and opened. */
async function openDesign(page: Page, stitch: "loom" | "brick", fringeRows = 0) {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Place ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(COLS),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: {
      revision,
      cols: COLS,
      rows: ROWS,
      grid: EMPTY_ROW.repeat(ROWS),
      mask: null,
      palette: [{ ...RED, symbol: "A" }],
      ...(stitch === "brick" ? { fringeRows } : {}),
    },
  });
  expect(saved.status(), "save grid").toBe(200);
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-grid-drawing]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return id;
}

/** A 2 × 2 Stamp: red top left, green bottom right, the other two cells see-through. */
async function makeStamp(page: Page, name: string, over: Record<string, unknown> = {}) {
  const res = await page.request.post("/stamps", {
    data: {
      name,
      stitch: "loom",
      drop: 1,
      col: 0,
      row: 0,
      cols: 2,
      rows: 2,
      designRows: ROWS,
      fringeRows: 0,
      cells: "0..1",
      colors: [RED, GREEN],
      ...over,
    },
  });
  expect(res.status(), await res.text()).toBe(200);
}

/** The design as it is saved, one string per row, and its Palette's labels. */
async function saved(page: Page, id: string) {
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as { grid: string; palette: { label: string }[] };
  return { rows: file.grid.match(new RegExp(`.{${COLS}}`, "g"))!, palette: file.palette.map((p) => p.label) };
}

/** A point on the bead at [row, column]. Brick rows are half a bead apart, so it is right of the middle there. */
async function beadAt(page: Page, [row, col]: [number, number], stitch: "loom" | "brick" = "loom") {
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  const [across, inBead] = stitch === "brick" ? [COLS + 0.5, 0.75] : [COLS, 0.5];
  return {
    x: box.x + PAD + ((col + inBead) * (box.width - 2 * PAD)) / across,
    y: box.y + PAD + ((row + 0.5) * (box.height - 2 * PAD)) / ROWS,
  };
}

/** Whether the overlay has anything drawn at a page point. A string, as in design-3d.spec.ts: e2e has no DOM types. */
const drawnAt = (page: Page, { x, y }: { x: number; y: number }) =>
  page.evaluate<boolean>(`(() => {
    const c = document.querySelector("canvas[data-grid-overlay]");
    const box = c.getBoundingClientRect();
    const k = c.width / box.width;
    const [px, py] = [Math.round((${x} - box.left) * k), Math.round((${y} - box.top) * k)];
    return c.getContext("2d").getImageData(px, py, 1, 1).data[3] > 0;
  })()`);

const placeBar = (page: Page) => page.getByRole("region", { name: "Placing a stamp" });

async function pickStamp(page: Page, name: string) {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Stamps" }).click();
  const library = page.getByRole("dialog", { name: "Stamps" });
  await library.getByRole("button", { name: `Place ${name}` }).click();
  await expect(library).toHaveCount(0);
  await expect(placeBar(page)).toContainText(`Placing ${name}`);
}

test.beforeEach(async ({ page }) => {
  await signUp(page);
});

test("previews under the mouse, places with a click, and undoes in one step", async ({ page }) => {
  const id = await openDesign(page, "loom");
  await makeStamp(page, "Leaf");
  await pickStamp(page, "Leaf");
  await expect(page.getByRole("region", { name: "Bead grid" })).toBeFocused();

  const corner = await beadAt(page, [1, 2]);
  const second = await beadAt(page, [2, 3]);
  expect(await drawnAt(page, second)).toBe(false);
  await page.mouse.move(corner.x, corner.y);
  await expect.poll(() => drawnAt(page, second)).toBe(true);
  expect((await saved(page, id)).rows).toEqual(Array(ROWS).fill(EMPTY_ROW));
  // The preview goes with the pointer.
  await page.mouse.move(2, 2);
  await expect.poll(() => drawnAt(page, second)).toBe(false);

  await page.mouse.click(corner.x, corner.y);
  await expect
    .poll(() => saved(page, id))
    .toEqual({ rows: [EMPTY_ROW, "..0.....", "...1....", EMPTY_ROW, EMPTY_ROW, EMPTY_ROW], palette: ["Red", "Green"] });

  // The Stamp stays in hand; one Undo takes back the beads and the colour.
  await expect(placeBar(page)).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => saved(page, id)).toEqual({ rows: Array(ROWS).fill(EMPTY_ROW), palette: ["Red"] });

  await placeBar(page).getByRole("button", { name: "Stop" }).click();
  await expect(placeBar(page)).toHaveCount(0);
});

test("places from the keyboard, and Escape puts the Stamp away", async ({ page }) => {
  const id = await openDesign(page, "loom");
  await makeStamp(page, "Leaf");
  await pickStamp(page, "Leaf");

  // The first arrow puts the cursor on the top-left bead.
  for (const key of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowDown", " "]) await page.keyboard.press(key);
  await expect.poll(async () => (await saved(page, id)).rows.slice(0, 4)).toEqual([EMPTY_ROW, "..0.....", "...1....", EMPTY_ROW]);

  await page.keyboard.press("Escape");
  await expect(placeBar(page)).toHaveCount(0);
});

test("places a Fringe Stamp in Fringe rows only", async ({ page }) => {
  // The last two rows are Fringe.
  const id = await openDesign(page, "brick", 2);
  await makeStamp(page, "Drop", { stitch: "brick", row: 4, cols: 1, fringeRows: 2, cells: "01" });
  await pickStamp(page, "Drop");
  await expect(placeBar(page)).toContainText("It goes in the Fringe.");

  const body = await beadAt(page, [1, 3], "brick");
  await page.mouse.click(body.x, body.y);
  await expect(page.getByText("This stamp was cut from the Fringe. Place it in Fringe rows.").first()).toBeVisible();

  const fringe = await beadAt(page, [4, 3], "brick");
  await page.mouse.click(fringe.x, fringe.y);
  await expect.poll(async () => (await saved(page, id)).rows).toEqual([EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, "...0....", "...1...."]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("aims with a finger drag and places on lift; every new control is a finger wide", async ({ page }) => {
    const id = await openDesign(page, "loom");
    await makeStamp(page, "A rather long stamp name that has to be cut short");
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Stamps" }).click();
    const library = page.getByRole("dialog", { name: "Stamps" });
    const tile = library.getByRole("button", { name: /^Place / });
    // Polled: the dialog scales up as it opens.
    await expect.poll(async () => (await tile.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const size = (await tile.boundingBox())!;
    expect(size.width).toBeGreaterThanOrEqual(44);
    // The picture keeps its own size inside the button.
    expect((await tile.locator("svg").boundingBox())!.width).toBeGreaterThan(40);
    for (const name of [/^Rename /, /^Delete /]) {
      const box = (await library.getByRole("button", { name }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    await tile.tap();
    await expect(library).toHaveCount(0);

    const stop = (await placeBar(page).getByRole("button", { name: "Stop" }).boundingBox())!;
    expect(stop.width).toBeGreaterThanOrEqual(44);
    expect(stop.height).toBeGreaterThanOrEqual(44);
    expect(stop.x + stop.width).toBeLessThanOrEqual(360);

    // A finger drag, sent as touch events: Playwright's touchscreen only taps.
    const cdp = await page.context().newCDPSession(page);
    const from = await beadAt(page, [0, 0]);
    const to = await beadAt(page, [2, 3]);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
    await expect.poll(() => drawnAt(page, to)).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect
      .poll(async () => (await saved(page, id)).rows)
      .toEqual([EMPTY_ROW, EMPTY_ROW, "...0....", "....1...", EMPTY_ROW, EMPTY_ROW]);

    // Picking a tool puts the Stamp away.
    await page.getByRole("button", { name: "More tools" }).click();
    await page.getByRole("menuitemradio", { name: /^Select\b.*V$/ }).click();
    await expect(placeBar(page)).toHaveCount(0);
  });
});
