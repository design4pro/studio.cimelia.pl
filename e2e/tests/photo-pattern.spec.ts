import { crc32, deflateSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Photo to pattern in the editor (ticket #66, spec #60 seam G): a photo made here goes through the wizard into a
// Design, and one Undo takes it back. Beads and designs are made through the app's own routes.

const RED = "#d0021b";
const BLUE = "#1f4fd8";
const GREEN = "#2e7d32";

/** A square PNG, red on the left half and blue on the right. */
function photo(side = 64): Buffer {
  const raw = Buffer.alloc((side * 3 + 1) * side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const hex = x < side / 2 ? RED : BLUE;
      raw.set(Buffer.from(hex.slice(1), "hex"), y * (side * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), out.length - 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2], 8); // 8 bits per channel, RGB
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function seedBeads(page: Page) {
  const tag = uid();
  for (const [name, colorHex] of [
    ["Red", RED],
    ["Blue", BLUE],
  ]) {
    await createdId(page, "/catalog/new", {
      intent: "create",
      name: `${name} ${tag}`,
      brand: "TOHO",
      manufacturerCode: `${name}-${tag}`,
      sizeLabel: "11/0",
      beadsPerGram: "100",
      unit: "g",
      colorHex,
    });
  }
}

const COLS = 20;
const ROWS = 4;
/** The editor saves a moment after an edit. */
const SAVED = { timeout: 20_000 };

/** A 20 × 4 design (much wider than the square photo); `grid` paints it with one green custom colour. */
async function seedDesign(page: Page, grid: string, stitch: "loom" | "stringing" = "loom"): Promise<string> {
  const cols = stitch === "stringing" ? 1 : COLS;
  const rows = stitch === "stringing" ? 20 : ROWS;
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Photo ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(cols),
    rows: String(rows),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: GREEN, label: "Green", symbol: "A" }];
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols, rows, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

/** The saved grid, one string per row: r, b, g for the colour in a cell and "." for an empty one. */
async function savedRows(page: Page, id: string): Promise<string[]> {
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as {
    cols: number;
    grid: string;
    palette: { hex: string }[];
  };
  const letters: Record<string, string> = { [RED]: "r", [BLUE]: "b", [GREEN]: "g" };
  const cells = [...file.grid].map((c) => (c === "." ? "." : (letters[file.palette[Number(c)].hex] ?? "?")));
  return Array.from({ length: cells.length / file.cols }, (_, y) => cells.slice(y * file.cols, (y + 1) * file.cols).join(""));
}

async function openEditor(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await more.click();
}

async function openWizard(page: Page, id: string) {
  await openEditor(page, id);
  await page.getByRole("menuitem", { name: "Photo to pattern" }).click();
  const dialog = page.getByRole("dialog", { name: "Photo to pattern" });
  await expect(dialog).toBeVisible();
  return {
    dialog,
    accept: dialog.getByRole("button", { name: "Accept" }),
    preview: dialog.getByRole("img", { name: "Pattern preview" }),
    pick: (buffer: Buffer = photo()) =>
      dialog.locator("input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer }),
  };
}

test.describe("photo to pattern in the editor", () => {
  test("decisions 7 and 14: Replace all puts the unstretched photo in the design, and one Undo restores it", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const id = await seedDesign(page, "0".repeat(COLS * ROWS));
    const wizard = await openWizard(page, id);
    await expect(wizard.accept).toBeDisabled();

    // The pattern is made in a Web Worker, with no console error and without the page loading again.
    const errors: string[] = [];
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.evaluate("window.samePage = true"); // gone if the page loads again
    const worker = page.waitForEvent("worker");

    await wizard.pick();
    expect((await worker).url()).toContain("photo-pattern.worker");
    await expect(wizard.preview).toBeVisible();
    await expect(wizard.accept).toBeEnabled();
    expect(await page.evaluate("window.samePage")).toBe(true);
    expect(errors).toEqual([]);
    await wizard.accept.click();
    await expect(wizard.dialog).toBeHidden();

    // The square photo sits in the middle of the wide design; the cells beside it are empty.
    await expect.poll(async () => (await savedRows(page, id))[0], SAVED).toMatch(/^\.{5,}r{2,}b{2,}\.{5,}$/);
    for (const row of await savedRows(page, id)) expect(row).toMatch(/^\.{5,}r{2,}b{2,}\.{5,}$/);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => savedRows(page, id), SAVED).toEqual(Array(ROWS).fill("g".repeat(COLS)));
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  test("decision 5: a rotated photo is beaded as shown, and Fill empty cells keeps painted beads", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const painted = [".".repeat(COLS), "0".repeat(COLS), ".".repeat(COLS), ".".repeat(COLS)];
    const id = await seedDesign(page, painted.join(""));
    const wizard = await openWizard(page, id);
    await wizard.pick();
    await expect(wizard.accept).toBeEnabled();

    await wizard.dialog.getByRole("button", { name: "Rotate" }).click();
    await wizard.dialog.getByRole("radio", { name: "Fill empty cells" }).click();
    await expect(wizard.accept).toBeEnabled();
    await wizard.accept.click();

    // Turned clockwise, the red left half is on top and the blue right half below.
    await expect.poll(async () => (await savedRows(page, id))[0], SAVED).toMatch(/^\.{5,}r{3,}\.{5,}$/);
    const rows = await savedRows(page, id);
    expect(rows[1]).toBe("g".repeat(COLS));
    expect(rows[2]).toMatch(/^\.{5,}b{3,}\.{5,}$/);
    expect(rows[3]).toMatch(/^\.{5,}b{3,}\.{5,}$/);
  });

  test("decision 13: a file that cannot be opened says so; Cancel changes nothing", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const id = await seedDesign(page, "0".repeat(COLS * ROWS));
    const wizard = await openWizard(page, id);
    await expect(wizard.dialog.locator("input[type=file]")).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");

    await wizard.pick(Buffer.from("not a picture"));
    await expect(wizard.dialog.getByText("This file could not be opened. Use a JPEG or PNG photo.")).toBeVisible();
    await expect(wizard.accept).toBeDisabled();

    await wizard.pick();
    await expect(wizard.accept).toBeEnabled();
    await wizard.dialog.getByLabel("Palette limit").fill("63");
    await expect(wizard.dialog.getByText("Enter a whole number from 1 to 62.")).toBeVisible();
    await expect(wizard.accept).toBeDisabled();

    await wizard.dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(wizard.dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "More actions" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(await savedRows(page, id)).toEqual(Array(ROWS).fill("g".repeat(COLS)));
  });

  test("decision 2: with no candidate Bead the wizard says why and Accept stays off", async ({ page }) => {
    await signUp(page);
    const id = await seedDesign(page, "0".repeat(COLS * ROWS));
    const wizard = await openWizard(page, id);
    await wizard.pick();
    await expect(wizard.dialog.getByText("None of your beads of this size and shape has a colour.")).toBeVisible();
    await expect(wizard.accept).toBeDisabled();

    // Beads without stock are candidates, but not In stock.
    await wizard.dialog.getByRole("button", { name: "Cancel" }).click();
    await seedBeads(page);
    const again = await openWizard(page, id);
    await again.pick();
    await expect(again.accept).toBeEnabled();
    await again.dialog.getByRole("radio", { name: "In stock only" }).click();
    await expect(again.dialog.getByText("None of these beads is in stock.")).toBeVisible();
    await expect(again.accept).toBeDisabled();
  });

  test("decision 1: a stringing design does not offer it", async ({ page }) => {
    await signUp(page);
    const id = await seedDesign(page, "0".repeat(20), "stringing");
    await openEditor(page, id);
    await expect(page.getByRole("menuitem", { name: "Share image" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Photo to pattern" })).toHaveCount(0);
  });
});
