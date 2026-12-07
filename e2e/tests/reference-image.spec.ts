import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Reference image (ticket #61, spec #60 seam G): added from the editor menu, shrunk and turned upright in the browser
// without its EXIF, shown under the grid, kept over a reload, removed with its stored file.

function createDesign(page: Page, stitch: "loom" | "stringing") {
  return createdId(page, "/designs/new", {
    intent: "create",
    name: `Reference ${uid()}`,
    stitch,
    bead: "round-11",
    cols: stitch === "stringing" ? "1" : "20",
    rows: "20",
    wristCm: "16,5",
  });
}

async function openEditor(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

async function menu(page: Page, item: string) {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Picks `file` in the file dialog the menu item opens. */
async function pick(page: Page, item: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await menu(page, item);
  await (await chooser).setFiles(file);
}

/** An EXIF block that says "turn this a quarter right" (orientation 6), and nothing else. */
const EXIF_TURNED = Buffer.from("ffe10022" + "457869660000" + "49492a0008000000" + "0100" + "120103000100000006000000" + "00000000", "hex");

/** A 2000 x 1000 JPEG that carries EXIF_TURNED, so it is shown as 1000 x 2000. */
async function turnedPhoto(page: Page) {
  const url = await page.evaluate<string>(`(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2000;
    canvas.height = 1000;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#2980b9";
    ctx.fillRect(0, 0, 1000, 1000);
    ctx.fillStyle = "#f1c40f";
    ctx.fillRect(1000, 0, 1000, 1000);
    return canvas.toDataURL("image/jpeg", 0.9);
  })()`);
  const jpeg = Buffer.from(url.split(",")[1], "base64");
  const buffer = Buffer.concat([jpeg.subarray(0, 2), EXIF_TURNED, jpeg.subarray(2)]);
  return { name: "photo.jpg", mimeType: "image/jpeg", buffer };
}

const naturalSize = (page: Page) =>
  page.evaluate<number[]>(`(() => {
    const img = document.querySelector("[data-reference-image]");
    return [img.naturalWidth, img.naturalHeight];
  })()`);

/** A loom design with one colour and no beads, opened in the editor with a picture under it and nothing to undo. */
async function openWithPicture(page: Page) {
  await signUp(page);
  const id = await createDesign(page, "loom");
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 20, rows: 20, grid: ".".repeat(400), mask: null, palette },
  });
  expect(saved.status(), "save palette").toBe(200);
  await openEditor(page, id);
  await pick(page, "Add reference image", await turnedPhoto(page));
  await expect(page.locator("[data-reference-image]")).toBeVisible();
  await expect.poll(() => naturalSize(page)).toEqual([512, 1024]);
  return id;
}

async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  expect(box, selector).not.toBeNull();
  return box!;
}

/** The picture's left, top and width as shares of the beadwork's width, which hold at any zoom. */
async function onGrid(page: Page) {
  const picture = await boxOf(page, "[data-reference-image]");
  const drawing = await boxOf(page, "[data-grid-drawing]");
  const pad = 24; // FRAME_PAD
  const width = drawing.width - 2 * pad;
  return [(picture.x - drawing.x - pad) / width, (picture.y - drawing.y - pad) / width, picture.width / width];
}

async function expectOnGrid(page: Page, expected: number[]) {
  await expect(async () => {
    const actual = await onGrid(page);
    for (const [i, value] of expected.entries()) expect(actual[i]).toBeCloseTo(value, 2);
  }).toPass({ timeout: 5_000 });
}

/** The middle of the part of the grid on screen. */
async function middleOfGrid(page: Page) {
  const frame = (await page.getByRole("region", { name: "Bead grid" }).boundingBox())!;
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

async function drag(page: Page, dx: number, dy: number) {
  const from = await middleOfGrid(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
}

const placementSaved = (page: Page, locked: boolean) =>
  page.waitForResponse((r) => r.url().endsWith("/reference-image/placement") && r.request().postDataJSON().locked === locked && r.ok());

test.describe("reference image", () => {
  test("decision 10, 12: moved, scaled, faded and locked without painting or an undo step, and kept over a reload", async ({ page }) => {
    await openWithPicture(page);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const grid = page.getByRole("img", { name: /^Bead grid, / });
    const move = page.getByRole("button", { name: "Move image" });
    const opacity = page.getByRole("slider", { name: "Image opacity" });
    const picture = page.locator("[data-reference-image]");
    await expect(undo).toBeDisabled();
    await expect(picture).toHaveCSS("opacity", "0.6");

    await move.click();
    const before = await boxOf(page, "[data-reference-image]");
    await drag(page, 40, 30);
    await expect.poll(async () => (await boxOf(page, "[data-reference-image]")).x - before.x).toBeCloseTo(40, 0);
    expect((await boxOf(page, "[data-reference-image]")).y - before.y).toBeCloseTo(30, 0);
    await expect(grid).toHaveAccessibleDescription(/^0 beads/);

    const middle = await middleOfGrid(page);
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await boxOf(page, "[data-reference-image]")).width / before.width).toBeCloseTo(Math.exp(0.3), 2);

    const scaled = (await boxOf(page, "[data-reference-image]")).width;
    await page.getByRole("button", { name: "Make image smaller" }).click();
    await expect.poll(async () => scaled / (await boxOf(page, "[data-reference-image]")).width).toBeCloseTo(1.1, 2);

    for (let i = 0; i < 5; i++) await opacity.press("ArrowLeft");
    await expect(picture).toHaveCSS("opacity", "0.35");
    await expect(undo).toBeDisabled();

    // Story 61: the same place and size on the beadwork at another zoom.
    const placed = await onGrid(page);
    await page.getByRole("button", { name: "Zoom out" }).first().click();
    await expectOnGrid(page, placed);

    const saved = placementSaved(page, true);
    const lock = page.getByRole("button", { name: "Lock image" });
    await lock.click();
    await expect(lock).toHaveAttribute("aria-pressed", "true");
    await expect(move).toBeDisabled();
    await expect(page.getByRole("button", { name: "Make image smaller" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Make image larger" })).toBeDisabled();
    await expect(page.locator("[data-reference-move]")).toHaveCount(0);
    await saved;

    await page.reload({ waitUntil: "networkidle" });
    await expect(lock).toHaveAttribute("aria-pressed", "true");
    await expect(move).toBeDisabled();
    await expect(opacity).toHaveAttribute("aria-valuenow", "35");
    await expect(picture).toHaveCSS("opacity", "0.35");
    await expectOnGrid(page, placed);
  });

  test("decision 12: a locked picture says why it can't be moved or resized; Move image is a plain button until on", async ({ page }) => {
    await openWithPicture(page);
    const why = "Image locked. Unlock to move or resize.";
    const move = page.getByRole("button", { name: "Move image" });
    const lock = page.getByRole("button", { name: "Lock image" });
    await expect(move).toHaveCSS("border-top-width", "0px");
    await expect(page.getByText(why)).toHaveCount(0);

    await lock.click();

    await expect(page.getByText(why)).toBeVisible();
    for (const name of ["Move image", "Make image smaller", "Make image larger"]) {
      await expect(page.getByRole("button", { name })).toHaveAccessibleDescription(why);
    }

    await lock.click();
    await expect(page.getByText(why)).toHaveCount(0);
    await expect(move).toHaveAccessibleDescription("");
  });

  test("decision 12: a tool ends Move image and paints again", async ({ page }) => {
    await openWithPicture(page);
    const move = page.getByRole("button", { name: "Move image" });
    const grid = page.getByRole("img", { name: /^Bead grid, / });
    await move.click();
    await expect(move).toHaveAttribute("aria-pressed", "true");

    await page.keyboard.press("e");
    await page.keyboard.press("b");

    await expect(move).toHaveAttribute("aria-pressed", "false");
    const drawing = await boxOf(page, "[data-grid-drawing]");
    await page.mouse.click(drawing.x + 30, drawing.y + 30);
    await expect(grid).toHaveAccessibleDescription(/^1 bead /);
  });

  test("decision 10: a move made just before leaving the editor is not lost", async ({ page }) => {
    const id = await openWithPicture(page);
    await page.getByRole("button", { name: "Move image" }).click();
    await drag(page, 60, 20);
    const moved = await onGrid(page);
    const saved = placementSaved(page, false);

    await page.getByRole("link", { name: "Bead Mode" }).click();

    await saved;
    await openEditor(page, id);
    await expectOnGrid(page, moved);
  });

  test("decision 12, 13, U2, U3: added upright and shrunk without EXIF, kept over a reload, removed with its file", async ({ page }) => {
    await signUp(page);
    const id = await createDesign(page, "loom");
    await openEditor(page, id);
    const picture = page.locator("[data-reference-image]");
    await expect(picture).toHaveCount(0);

    await pick(page, "Add reference image", await turnedPhoto(page));

    await expect(picture).toBeVisible();
    await expect.poll(() => naturalSize(page)).toEqual([512, 1024]);
    const src = (await picture.getAttribute("src")) ?? "";
    const stored = await (await page.request.get(src)).body();
    expect(stored.subarray(0, 3).toString("hex"), "JPEG").toBe("ffd8ff");
    expect(stored.includes("Exif"), "EXIF left out").toBe(false);

    await page.reload({ waitUntil: "networkidle" });
    await expect(picture).toBeVisible();
    await expect(picture).toHaveAttribute("src", src);

    await menu(page, "Delete");
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("The design's reference image is deleted too.");
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await menu(page, "Remove reference image");
    await expect(picture).toHaveCount(0);
    expect((await page.request.get(src)).status()).toBe(404);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible();
    await expect(picture).toHaveCount(0);
  });

  test("decision 13, story 71: a file that is no picture is refused with a message", async ({ page }) => {
    await signUp(page);
    const id = await createDesign(page, "loom");
    await openEditor(page, id);

    await pick(page, "Add reference image", { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });

    await expect(page.getByText("This picture format can't be opened. Use a JPEG or PNG.")).toBeVisible();
    await expect(page.locator("[data-reference-image]")).toHaveCount(0);
  });

  test("decision 1: a stringing design has no reference image", async ({ page }) => {
    await signUp(page);
    const id = await createDesign(page, "stringing");
    await openEditor(page, id);

    await page.getByRole("button", { name: "More actions" }).click();

    await expect(page.getByRole("menuitem", { name: "Share image" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Add reference image" })).toHaveCount(0);
  });
});
