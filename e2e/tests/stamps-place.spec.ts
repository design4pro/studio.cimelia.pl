import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Placing a Stamp (issue #255): the preview, the press, the drag and the keyboard, on the real canvas. Where the beads
// may go and what joins the Palette are checked by test/designer-stamp-place.test.ts.

const COLS = 8;
const ROWS = 6;
/** A strand as long as the grid, so both save and read back as the same text. It is drawn in lines of 40. */
const STRAND = COLS * ROWS;
const WRAP = 40;
/** The canvas margin round the drawing, in CSS px. */
const PAD = 24;
const EMPTY_ROW = ".".repeat(COLS);
const RED = { kind: "custom", hex: "#c0392b", label: "Red" };
const GREEN = { kind: "custom", hex: "#16a34a", label: "Green" };

/** An 8 × 6 design (or a strand) with one colour (empty unless told), made through the app's own routes, and opened. */
async function openDesign(page: Page, stitch: "loom" | "brick" | "stringing", fringeRows = 0, grid = EMPTY_ROW.repeat(ROWS)) {
  const [cols, rows] = stitch === "stringing" ? [1, STRAND] : [COLS, ROWS];
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Place ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(cols),
    rows: String(rows),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: {
      revision,
      cols,
      rows,
      grid,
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

/**
 * A point on bead `i` of the strand: lines of 40 like text, with 0.6 of a bead's height between them. Both numbers are
 * only read off the layout code: `DEFAULT_WRAP` and `1 + STRINGING_LINE_GAP` in `app/lib/beading/stitches/stringing.ts`.
 */
async function strandBeadAt(page: Page, i: number) {
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  const beadH = (box.height - 2 * PAD) / (1 + (Math.ceil(STRAND / WRAP) - 1) * 1.6);
  return {
    x: box.x + PAD + (((i % WRAP) + 0.5) * (box.width - 2 * PAD)) / WRAP,
    y: box.y + PAD + (Math.floor(i / WRAP) * 1.6 + 0.5) * beadH,
  };
}

/** Three beads of a strand: red, a see-through one, green. */
const RUN = { stitch: "stringing", cols: 1, rows: 3, designRows: STRAND, cells: "0.1" };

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
  // A press on the grid takes focus back from Undo, so the arrow keys reach the Stamp again.
  await page.mouse.click(corner.x, corner.y);
  await expect(page.getByRole("region", { name: "Bead grid" })).toBeFocused();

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

test("on a strand the preview follows the mouse and the arrow keys, onto its second line", async ({ page }) => {
  const id = await openDesign(page, "stringing");
  await makeStamp(page, "Run", RUN);
  await pickStamp(page, "Run");

  // Pointed at the third bead of the second line (bead 42): the green bead lands two beads further on.
  const aim = await strandBeadAt(page, 42);
  const green = await strandBeadAt(page, 44);
  expect(await drawnAt(page, green)).toBe(false);
  await page.mouse.move(aim.x, aim.y);
  await expect.poll(() => drawnAt(page, green)).toBe(true);
  await page.mouse.click(aim.x, aim.y);
  // Read back eight beads to a row, so bead 42 is the third of the sixth row.
  await expect.poll(async () => (await saved(page, id)).rows.slice(4)).toEqual([EMPTY_ROW, "..0.1..."]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await saved(page, id)).rows.slice(4)).toEqual([EMPTY_ROW, EMPTY_ROW]);

  // The first arrow puts the cursor on the first bead, "down" goes a line on.
  await page.getByRole("region", { name: "Bead grid" }).focus();
  for (const key of ["ArrowRight", "ArrowDown", "ArrowRight"]) await page.keyboard.press(key);
  const byKeys = await strandBeadAt(page, 43);
  await expect.poll(() => drawnAt(page, byKeys)).toBe(true);
  await page.keyboard.press(" ");
  await expect.poll(async () => (await saved(page, id)).rows.slice(4)).toEqual([EMPTY_ROW, ".0.1...."]);
});

test("places a Fringe Stamp in Fringe rows only", async ({ page }) => {
  // The last two rows are Fringe.
  const id = await openDesign(page, "brick", 2);
  await makeStamp(page, "Drop", { stitch: "brick", row: 4, cols: 1, fringeRows: 2, cells: "01" });
  await pickStamp(page, "Drop");
  await expect(placeBar(page)).toContainText("It goes in the Fringe.");

  const body = await beadAt(page, [1, 3], "brick");
  await page.mouse.click(body.x, body.y);
  await expect(page.getByText("This stamp was saved from the Fringe. Place it in Fringe rows.").first()).toBeVisible();

  const fringe = await beadAt(page, [4, 3], "brick");
  await page.mouse.click(fringe.x, fringe.y);
  await expect.poll(async () => (await saved(page, id)).rows).toEqual([EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, "...0....", "...1...."]);
});

test("the Ruler hides the grid from the Stamp: no preview under its band, and a release there places nothing", async ({ page }) => {
  const id = await openDesign(page, "loom");
  await makeStamp(page, "Leaf");
  await page.getByRole("button", { name: "Ruler", exact: true }).click();
  await pickStamp(page, "Leaf");

  // Zoom in as far as it goes, so the frame scrolls, then scroll the middle of the top row under the top band (16 px).
  for (let i = 0; i < 20; i++) await page.keyboard.press("+");
  const frame = (await page.getByRole("region", { name: "Bead grid" }).boundingBox())!;
  const topRowY = async () => (await beadAt(page, [0, 2])).y - frame.y;
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await page.mouse.wheel(0, (await topRowY()) - 8);
  await expect.poll(topRowY).toBeLessThan(16);
  const hidden = await beadAt(page, [0, 2]);
  const shown = await beadAt(page, [2, 2]);
  // Where the green bead shows for a Stamp pointed at the top row and at the third row.
  const [underTop, underShown] = [await beadAt(page, [1, 3]), await beadAt(page, [3, 3])];
  const previews = async () => [await drawnAt(page, underTop), await drawnAt(page, underShown)];

  // Hover.
  await page.mouse.move(shown.x, shown.y);
  await expect.poll(previews).toEqual([false, true]);
  await page.mouse.move(hidden.x, hidden.y);
  await expect.poll(previews).toEqual([false, false]);

  // A drag into the band loses the preview, and the release there puts nothing down.
  await page.mouse.move(shown.x, shown.y);
  await page.mouse.down();
  await page.mouse.move(hidden.x, hidden.y, { steps: 8 });
  await expect.poll(previews).toEqual([false, false]);
  await page.mouse.up();

  // A release in the band that no move came before, sent as raw input: Playwright's mouse moves first.
  const cdp = await page.context().newCDPSession(page);
  const lower = await beadAt(page, [3, 2]);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...lower, button: "left", clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...hidden, button: "left", clickCount: 1 });

  // A drag that comes back out has its preview again, and places there. Only this place is in the design.
  await page.mouse.move(shown.x, shown.y);
  await page.mouse.down();
  await page.mouse.move(hidden.x, hidden.y, { steps: 8 });
  await page.mouse.move(shown.x, shown.y, { steps: 8 });
  await expect.poll(previews).toEqual([false, true]);
  await page.mouse.up();
  const placedOnce = [EMPTY_ROW, EMPTY_ROW, "..0.....", "...1....", EMPTY_ROW, EMPTY_ROW];
  await expect.poll(async () => (await saved(page, id)).rows).toEqual(placedOnce);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await saved(page, id)).rows).toEqual(Array(ROWS).fill(EMPTY_ROW));
});

test("a release off the grid places nothing, and the preview goes with the pointer", async ({ page }) => {
  const id = await openDesign(page, "loom");
  await makeStamp(page, "Leaf");
  await pickStamp(page, "Leaf");

  const on = await beadAt(page, [2, 2]);
  const second = await beadAt(page, [3, 3]);
  const drawing = (await page.locator("[data-grid-drawing]").boundingBox())!;
  // Off the beads on the margin round them, and off the grid's frame altogether.
  const margin = { x: drawing.x + 8, y: on.y };
  const outside = { x: 2, y: 2 };
  for (const off of [margin, outside]) {
    await page.mouse.move(on.x, on.y);
    await page.mouse.down();
    await expect.poll(() => drawnAt(page, second)).toBe(true);
    await page.mouse.move(off.x, off.y, { steps: 6 });
    await expect.poll(() => drawnAt(page, second)).toBe(false);
    await page.mouse.up();
  }
  // A release off the grid that no move came before, sent as raw input: Playwright's mouse moves first.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...on, button: "left", clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...margin, button: "left", clickCount: 1 });

  // A drag that leaves the grid and comes back places there. Only this place is in the design.
  await page.mouse.move(on.x, on.y);
  await page.mouse.down();
  await page.mouse.move(margin.x, margin.y, { steps: 6 });
  await page.mouse.move(on.x, on.y, { steps: 6 });
  await expect.poll(() => drawnAt(page, second)).toBe(true);
  await page.mouse.up();
  const placedOnce = [EMPTY_ROW, EMPTY_ROW, "..0.....", "...1....", EMPTY_ROW, EMPTY_ROW];
  await expect.poll(async () => (await saved(page, id)).rows).toEqual(placedOnce);

  // The other tools paint as before: a pencil drag that ends off the grid keeps the beads it crossed.
  await placeBar(page).getByRole("button", { name: "Stop" }).click();
  // The bar is gone, so the frame is taller and the grid moves down to stay in its middle.
  await expect.poll(async () => (await page.locator("[data-grid-drawing]").boundingBox())!.y).toBeGreaterThan(drawing.y);
  const [first, third] = [await beadAt(page, [0, 0]), await beadAt(page, [0, 2])];
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  await page.mouse.move(third.x, third.y, { steps: 6 });
  await page.mouse.move(outside.x, outside.y);
  await page.mouse.up();
  await expect.poll(async () => (await saved(page, id)).rows[0]).toBe("000.....");
});

test("a release past the frame of a scrolled grid places nothing", async ({ page }) => {
  const id = await openDesign(page, "loom");
  await makeStamp(page, "Leaf");
  await pickStamp(page, "Leaf");

  // Zoom in as far as it goes and scroll the top row out of the frame, so the drawing reaches past the frame's edge.
  for (let i = 0; i < 20; i++) await page.keyboard.press("+");
  const frame = (await page.getByRole("region", { name: "Bead grid" }).boundingBox())!;
  const topRowY = async () => (await beadAt(page, [0, 2])).y - frame.y;
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  await page.mouse.wheel(0, (await topRowY()) + 10);
  await expect.poll(topRowY).toBeLessThan(0);
  const past = await beadAt(page, [0, 2]);
  expect(past.y, "still on the page").toBeGreaterThan(0);
  const shown = await beadAt(page, [2, 2]);

  await page.mouse.move(shown.x, shown.y);
  await page.mouse.down();
  await page.mouse.move(past.x, past.y, { steps: 8 });
  await page.mouse.up();

  await page.mouse.click(shown.x, shown.y);
  await expect.poll(async () => (await saved(page, id)).rows).toEqual([EMPTY_ROW, EMPTY_ROW, "..0.....", "...1....", EMPTY_ROW, EMPTY_ROW]);
});

test("while one stamp is read, the other rows stay enabled and a press on them is ignored", async ({ page }) => {
  await openDesign(page, "loom");
  await makeStamp(page, "Leaf");
  await makeStamp(page, "Bud");

  // Hold the read of the picked Stamp.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const reads: string[] = [];
  await page.route(/\/stamps\/[^/?]+$/, async (route) => {
    reads.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Stamps" }).click();
  const library = page.getByRole("dialog", { name: "Stamps" });
  await library.getByRole("button", { name: "Place Leaf" }).click();
  await expect.poll(() => reads.length).toBe(1);

  const other = library.getByRole("button", { name: "Place Bud" });
  await expect(other).toBeEnabled();
  await other.click();
  release();
  await expect(placeBar(page)).toContainText("Placing Leaf");
  expect(reads).toHaveLength(1);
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

  test("aims along a strand with a finger drag across its lines", async ({ page }) => {
    const id = await openDesign(page, "stringing");
    await makeStamp(page, "Run", RUN);
    await pickStamp(page, "Run");

    const cdp = await page.context().newCDPSession(page);
    const from = await strandBeadAt(page, 1);
    const to = await strandBeadAt(page, 42);
    const green = await strandBeadAt(page, 44);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
    await expect.poll(() => drawnAt(page, green)).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await saved(page, id)).rows.slice(4)).toEqual([EMPTY_ROW, "..0.1..."]);
  });

  test("a finger lifted off the grid places nothing", async ({ page }) => {
    const id = await openDesign(page, "loom");
    await makeStamp(page, "Leaf");
    await pickStamp(page, "Leaf");

    const cdp = await page.context().newCDPSession(page);
    const on = await beadAt(page, [2, 2]);
    const second = await beadAt(page, [3, 3]);
    const drawing = (await page.locator("[data-grid-drawing]").boundingBox())!;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [on] });
    await expect.poll(() => drawnAt(page, second)).toBe(true);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: drawing.x + 8, y: on.y }] });
    await expect.poll(() => drawnAt(page, second)).toBe(false);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    // Only a place made after it is in the design.
    const corner = await beadAt(page, [0, 0]);
    await page.touchscreen.tap(corner.x, corner.y);
    await expect
      .poll(async () => (await saved(page, id)).rows)
      .toEqual(["0.......", ".1......", EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, EMPTY_ROW]);
  });
});

test.describe("with a Selection (#251)", () => {
  const BEADS = "00......";

  /** Two red beads in the top row, that row selected, and a Stamp in hand. */
  async function selectTopRowAndPick(page: Page) {
    const id = await openDesign(page, "loom", 0, BEADS + EMPTY_ROW.repeat(ROWS - 1));
    await makeStamp(page, "Leaf");
    await page.getByRole("radio", { name: "Select", exact: true }).click();
    const inRow = await beadAt(page, [0, 4]);
    await page.mouse.click(inRow.x, inRow.y);
    await expect(page.getByRole("toolbar", { name: "Selection" })).toContainText("Rows 1–1");
    await pickStamp(page, "Leaf");
    return id;
  }

  test("the arrow keys move the Stamp, not the Selection, until it is put away", async ({ page }) => {
    const id = await selectTopRowAndPick(page);
    // The first arrow puts the cursor on the top-left bead.
    for (const key of ["ArrowDown", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown", " "]) await page.keyboard.press(key);
    await expect.poll(async () => (await saved(page, id)).rows).toEqual([BEADS, EMPTY_ROW, "..0.....", "...1....", EMPTY_ROW, EMPTY_ROW]);

    await page.keyboard.press("Escape");
    await expect(placeBar(page)).toHaveCount(0);
    await page.keyboard.press("ArrowDown");
    await expect.poll(async () => (await saved(page, id)).rows).toEqual([EMPTY_ROW, BEADS, "..0.....", "...1....", EMPTY_ROW, EMPTY_ROW]);
  });

  test("a drag that starts in the Selection places the Stamp and moves no bead", async ({ page }) => {
    const id = await selectTopRowAndPick(page);
    const from = await beadAt(page, [0, 4]);
    const to = await beadAt(page, [2, 4]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await saved(page, id)).rows).toEqual([BEADS, EMPTY_ROW, "....0...", ".....1..", EMPTY_ROW, EMPTY_ROW]);
  });
});
