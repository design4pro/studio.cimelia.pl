import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Reorder Palette entries (spec #75, ticket #80): the drag handle (mouse, touch and keyboard) and the row menu. What a
// move does to cells, symbols and history is proved in test/designer-move-colour.test.ts; this checks the wiring.

/** A 3 × 1 loom, one bead of each: Red (A), Green (B), Blue (C). */
async function seedDesign(page: Page): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Reorder ${uid()}`,
    stitch: "loom",
    bead: "round-11",
    cols: "3",
    rows: "1",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#27ae60", label: "Green", symbol: "B" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "C" },
  ];
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 3, rows: 1, grid: "012", mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

/** The design as the server holds it: the palette's names in order, and the name of each cell's colour. */
async function stored(page: Page, id: string) {
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as { grid: string; palette: { label: string }[] };
  const names = file.palette.map((p) => p.label);
  return { names, cells: [...file.grid].map((c) => names[Number(c)]) };
}

const rows = (page: Page) => page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");
const handle = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^Move ${name}, symbol .$`) });
const expectOrder = (page: Page, ...names: string[]) => expect(rows(page)).toContainText(names);

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("decisions 34, 40, 45: the keyboard moves a colour, one undo step each, and the order survives a reload", async ({ page }) => {
  await signUp(page);
  const id = await seedDesign(page);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
  await expectOrder(page, "Red", "Green", "Blue");

  await handle(page, "Red").focus();
  await page.keyboard.press("ArrowDown");
  await expectOrder(page, "Green", "Red", "Blue");
  await expect(page.getByText("Red: place 2 of 3")).toBeAttached();
  // The focus stays on the handle of the moved colour, so the next press moves it again; at the end it stays put.
  await expect(handle(page, "Red")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expectOrder(page, "Green", "Blue", "Red");
  await expect(page.getByText("Red: place 3 of 3")).toBeAttached();

  await page.getByRole("button", { name: "Undo" }).click();
  await expectOrder(page, "Green", "Red", "Blue");
  await handle(page, "Red").focus();
  await page.keyboard.press("ArrowUp");
  await expectOrder(page, "Red", "Green", "Blue");

  // The row menu is the way without a drag: no Move up on the first row, no Move down on the last.
  await page.getByRole("button", { name: "Options for Red" }).click();
  await expect(page.getByRole("menuitem", { name: "Move down" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Move up" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Options for Blue" }).click();
  await expect(page.getByRole("menuitem", { name: "Move down" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move up" }).click();
  await expectOrder(page, "Red", "Blue", "Green");

  await expect.poll(async () => (await stored(page, id)).names).toEqual(["Red", "Blue", "Green"]);
  expect((await stored(page, id)).cells).toEqual(["Red", "Green", "Blue"]);
  await page.reload({ waitUntil: "networkidle" });
  await expectOrder(page, "Red", "Blue", "Green");
});

test("decision 33: a mouse drag drops a colour where the line shows", async ({ page }) => {
  await signUp(page);
  const id = await seedDesign(page);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });

  const from = await centre(handle(page, "Red"));
  const last = (await rows(page).nth(2).boundingBox())!;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, last.y + last.height - 2, { steps: 8 });
  await expect(page.locator("[data-drop-line]")).toHaveCount(1);
  await page.mouse.up();

  await expectOrder(page, "Green", "Blue", "Red");
  await expect(page.locator("[data-drop-line]")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expectOrder(page, "Red", "Green", "Blue");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test.describe("on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("decisions 33, 43: a finger drags a colour, and the handle and menu items are at least 44 px", async ({ page }) => {
    await signUp(page);
    const id = await seedDesign(page);
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Palette: / }).click();
    await expectOrder(page, "Red", "Green", "Blue");

    // Polled: the sheet is measured while it still slides in.
    const atLeast44 = (target: Locator, side: "width" | "height") =>
      expect.poll(async () => (await target.boundingBox())?.[side], { message: String(target) }).toBeGreaterThanOrEqual(44);
    await atLeast44(handle(page, "Blue"), "height");
    await atLeast44(handle(page, "Blue"), "width");

    // Playwright has no touch drag of its own, so the finger is sent through the DevTools protocol.
    const cdp = await page.context().newCDPSession(page);
    // The positions are read once the sheet has stopped sliding up; mid-slide they are over half a row too low.
    type Running = { finished: Promise<unknown> };
    await page.getByRole("dialog").evaluate((sheet) => Promise.allSettled(sheet.getAnimations().map((a: Running) => a.finished)));
    const from = await centre(handle(page, "Blue"));
    const to = { x: from.x, y: (await rows(page).nth(0).boundingBox())!.y + 2 };
    const finger = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: from.x, y }] });
    await finger("touchStart", from.y);
    for (let step = 1; step <= 8; step++) await finger("touchMove", from.y + ((to.y - from.y) * step) / 8);
    await finger("touchEnd");
    await expectOrder(page, "Blue", "Red", "Green");

    await page.getByRole("button", { name: "Options for Red" }).click();
    await atLeast44(page.getByRole("menuitem", { name: "Move up" }), "height");
    await atLeast44(page.getByRole("menuitem", { name: "Move down" }), "height");
  });
});
