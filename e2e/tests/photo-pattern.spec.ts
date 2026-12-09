import { crc32, deflateSync } from "node:zlib";
import { expect, type Locator, type Page, test } from "@playwright/test";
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

async function openNewDesign(page: Page) {
  const fromPhoto = page.getByRole("radio", { name: "Start from a photo" });
  const choose = page.getByRole("button", { name: "Choose photo" });
  // A cold dev server may reload the page once (see `signUp`), which would drop the choice.
  await expect(async () => {
    await page.goto("/designs/new", { waitUntil: "networkidle" });
    await fromPhoto.click();
    await expect(choose).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return {
    fromPhoto,
    create: page.getByRole("button", { name: "Create design" }),
    width: page.getByLabel("Width in beads"),
    preview: page.getByRole("img", { name: "Pattern preview" }),
    pick: () => page.locator("input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: photo() }),
  };
}

/** The Design the editor has open, from its own export. */
async function savedDesign(page: Page) {
  await expect(page).toHaveURL(/\/designs\/(?!new)[^/]+$/);
  const id = new URL(page.url()).pathname.split("/")[2];
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as Record<string, unknown>;
  return { file, rows: await savedRows(page, id) };
}

test.describe("start a new design from a photo", () => {
  test("decisions 6 and 8: a photo becomes a Design of the chosen name and width, open in the editor", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const form = await openNewDesign(page);
    const name = `From photo ${uid()}`;
    await page.getByLabel("Name", { exact: true }).fill(name);
    await expect(form.create).toBeDisabled();

    await form.pick();
    await expect(form.preview).toBeVisible();
    await page.getByRole("radio", { name: "Simple" }).click();
    const simple = Number(await form.width.inputValue());
    await page.getByRole("radio", { name: "Detailed" }).click();
    expect(Number(await form.width.inputValue())).toBeGreaterThan(simple);
    await form.width.fill("30");
    const size = await page.getByText(/^30 × \d+ beads$/).textContent();
    await expect(page.getByText(/^≈ [\d.]+ cm$/)).toHaveCount(2);
    await expect(form.create).toBeEnabled();
    await form.create.click();

    const { file, rows } = await savedDesign(page);
    expect(file).toMatchObject({ name, stitch: "loom", cols: 30 });
    expect(size).toBe(`30 × ${rows.length} beads`);
    // The square photo keeps its shape: red on the left, blue on the right, no empty cells.
    for (const row of rows) expect(row).toMatch(/^r{14,16}b{14,16}$/);
  });

  test("decision 6: a width over the limit is clamped with a note; a width that is no number blocks Create", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const form = await openNewDesign(page);
    await page.getByLabel("Name", { exact: true }).fill(`Wide ${uid()}`);
    await form.pick();
    await expect(form.create).toBeEnabled();

    await form.width.fill("wide");
    await expect(page.getByText("Enter a whole number of beads.")).toBeVisible();
    await expect(form.create).toBeDisabled();

    await form.width.fill("500");
    await expect(page.getByText(/A design can have at most 150 columns, so the size is 150 × \d+\./)).toBeVisible();
    await expect(form.create).toBeEnabled();
    await form.create.click();

    const { file } = await savedDesign(page);
    expect(file).toMatchObject({ cols: 150 });
  });

  // Spec #137, ticket #143 (story 6, D10): the width a photo is turned into is a multiple of the Drop count, so a peyote
  // design made from it has whole Stitch groups. The rounding is proved in beading-photo-size.test.ts; this is the page.
  for (const [drop, typed, cols] of [
    [2, "41", 42],
    [3, "40", 39],
  ] as const) {
    test(`decision D10: a ${drop}-drop peyote Design from a photo is ${cols} wide for a typed width of ${typed}`, async ({ page }) => {
      await signUp(page);
      await seedBeads(page);
      const form = await openNewDesign(page);
      await page.getByLabel("Name", { exact: true }).fill(`Drop ${drop} photo ${uid()}`);
      await page.getByRole("radio", { name: /Peyote stitch/ }).click();
      await page
        .getByRole("radiogroup", { name: "Drop count" })
        .getByRole("radio", { name: String(drop) })
        .click();
      // The seeded beads are round 11/0; peyote starts on the Delica.
      await page.getByRole("combobox", { name: "Beads", exact: true }).click();
      await page.getByRole("option", { name: "Round 11/0" }).click();
      await form.pick();
      await expect(form.preview).toBeVisible();

      await form.width.fill(typed);
      await expect(form.width).toHaveValue(typed);
      await expect(page.getByText(new RegExp(`^${cols} × \\d+ beads`)).first()).toBeVisible();
      await expect(form.create).toBeEnabled();
      await form.create.click();

      const { file, rows } = await savedDesign(page);
      expect(file).toMatchObject({ stitch: "peyote", drop, cols });
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.length === cols)).toBe(true);
    });
  }

  test("decision 1: stringing does not offer it", async ({ page }) => {
    await signUp(page);
    const form = await openNewDesign(page);

    await page.getByRole("radio", { name: /^Stringing/ }).click();

    await expect(form.fromPhoto).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Choose photo" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "By wrist size" })).toBeVisible();
  });

  test("decision 2: with no candidate Bead it says why and Create stays off; an empty grid can still be made", async ({ page }) => {
    await signUp(page);
    const form = await openNewDesign(page);
    await page.getByLabel("Name", { exact: true }).fill(`No beads ${uid()}`);
    await form.pick();

    await expect(page.getByText("None of your beads of this size and shape has a colour.")).toBeVisible();
    await expect(form.create).toBeDisabled();

    await page.getByRole("radio", { name: "Empty grid" }).click();
    await expect(form.create).toBeEnabled();
    await form.create.click();
    const { rows } = await savedDesign(page);
    for (const row of rows) expect(row).toMatch(/^\.+$/);
  });
});

test.describe("photo to pattern on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a dialog is measured smaller while it still zooms in.
  const tall = (target: Locator) =>
    expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);

  test("the wizard's fields, toggles and rows are at least 44 px high", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const form = await openNewDesign(page);
    await form.pick();
    await expect(form.preview).toBeVisible();
    expect(await page.evaluate("matchMedia('(pointer: coarse)').matches")).toBe(true);
    const within = (slot: string, has: Locator) => page.locator(`[data-slot="${slot}"]`).filter({ has });

    for (const name of ["Simple", "16:9", "In stock only"]) await tall(page.getByRole("radio", { name }));
    await tall(form.width);
    await tall(within("input-group", page.getByLabel("Palette limit")));
    await tall(within("field", page.getByRole("checkbox")));

    const id = await seedDesign(page, "0".repeat(COLS * ROWS));
    await openWizard(page, id);
    await tall(within("field", page.getByRole("radio", { name: "Fill empty cells" })));
  });
});

// Ticket #68: Photo to pattern and the Reference image together.

const picture = (page: Page) => page.locator("[data-reference-image]");
const keepOffer = (page: Page) => page.getByRole("region", { name: "Keep the photo" });
/** The stored picture's own size. As a string: the e2e types have no DOM. */
const pictureSize = (page: Page) =>
  page.evaluate<number[]>(`(() => {
    const img = document.querySelector("[data-reference-image]");
    return [img.naturalWidth, img.naturalHeight];
  })()`);

/** A Design just made from the photo, open in the editor. `frame` frames the photo before Create. */
async function createFromPhoto(page: Page, frame?: () => Promise<void>) {
  await signUp(page);
  await seedBeads(page);
  const form = await openNewDesign(page);
  await page.getByLabel("Name", { exact: true }).fill(`Keep ${uid()}`);
  await form.pick();
  await expect(form.create).toBeEnabled();
  await frame?.();
  await expect(form.create).toBeEnabled();
  await form.create.click();
  await expect(page.getByRole("button", { name: "More actions" })).toBeVisible();
}

test.describe("keeping the photo of a new design", () => {
  test("decision 9: it is offered after creating, off by default; yes stores the photo as framed", async ({ page }) => {
    await createFromPhoto(page, () => page.getByRole("radio", { name: "16:9" }).click());
    await expect(keepOffer(page)).toContainText("Keep the photo as reference image?");
    await expect(picture(page)).toHaveCount(0);

    await keepOffer(page).getByRole("button", { name: "Keep photo" }).click();

    await expect(picture(page)).toBeVisible();
    await expect(keepOffer(page)).toHaveCount(0);
    // The square photo as it was beaded: cropped to 16:9.
    await expect.poll(() => pictureSize(page)).toEqual([64, 36]);

    await page.reload({ waitUntil: "networkidle" });
    await expect(picture(page)).toBeVisible();
    await expect(keepOffer(page)).toHaveCount(0);
  });

  test("decision 9: Don't keep, and leaving the question unanswered, send no photo", async ({ page }) => {
    const uploads: string[] = [];
    // The route only: the dev server also loads modules with "reference-image" in their names.
    page.on("request", (request) => /\/designs\/[^/]+\/reference-image$/.test(request.url()) && uploads.push(request.url()));
    await createFromPhoto(page);

    // Unanswered, then the page loads again: the photo was only in this page's memory.
    await expect(keepOffer(page)).toBeVisible();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible();
    await expect(keepOffer(page)).toHaveCount(0);

    await page.goto("/designs/new", { waitUntil: "networkidle" });
    await page.getByRole("radio", { name: "Start from a photo" }).click();
    await page.getByLabel("Name", { exact: true }).fill(`Declined ${uid()}`);
    await page.locator("input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: photo() });
    await page.getByRole("button", { name: "Create design" }).click();
    await keepOffer(page).getByRole("button", { name: "Don't keep" }).click();

    await expect(keepOffer(page)).toHaveCount(0);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible();
    await expect(picture(page)).toHaveCount(0);
    expect(uploads).toEqual([]);
  });

  test("decision 9: when the upload fails the Design stays, she is told, and can try again", async ({ page }) => {
    await createFromPhoto(page);
    const url = page.url();
    await page.route("**/reference-image", (route) => route.fulfill({ status: 500, body: "no" }), { times: 1 });

    await keepOffer(page).getByRole("button", { name: "Keep photo" }).click();

    await expect(page.getByText("The reference image could not be saved. Try again.")).toBeVisible();
    await expect(picture(page)).toHaveCount(0);
    expect(page.url()).toBe(url);
    expect((await savedDesign(page)).rows[0]).toMatch(/r+b+/);

    await keepOffer(page).getByRole("button", { name: "Keep photo" }).click();
    await expect(picture(page)).toBeVisible();
  });
});

/** Adds the photo as the design's Reference image, through the editor's menu. */
async function addReference(page: Page, id: string) {
  await openEditor(page, id);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Add reference image" }).click();
  await (await chooser).setFiles({ name: "photo.png", mimeType: "image/png", buffer: photo() });
  await expect(picture(page)).toBeVisible();
}

const useReference = (dialog: Locator) => dialog.getByRole("button", { name: "Use reference image" });

test.describe("the Reference image as the wizard's photo", () => {
  test("decision 9: it gives the same pattern as picking that photo by hand, wherever the picture lies", async ({ page }) => {
    // Three editor loads and two wizard runs, about three tests' work: 12 s alone, over 30 s beside the rest of the suite.
    test.slow();
    await signUp(page);
    await seedBeads(page);
    const id = await seedDesign(page, "0".repeat(COLS * ROWS));
    const byHandWizard = await openWizard(page, id);
    await expect(useReference(byHandWizard.dialog)).toHaveCount(0);
    await byHandWizard.pick();
    await expect(byHandWizard.dialog.getByText("2 colours")).toBeVisible();
    await byHandWizard.accept.click();
    await expect.poll(async () => (await savedRows(page, id))[0], SAVED).toMatch(/r+b+/);
    const byHand = await savedRows(page, id);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => savedRows(page, id), SAVED).toEqual(Array(ROWS).fill("g".repeat(COLS)));

    await addReference(page, id);
    const placed = await page.request.post(`/designs/${id}/reference-image/placement`, {
      data: { x: 500, y: -300, scale: 7, opacity: 0, locked: true },
    });
    expect(placed.status(), "move the picture away").toBe(200);
    const wizard = await openWizard(page, id);
    await useReference(wizard.dialog).click();
    await expect(wizard.accept).toBeEnabled();
    await wizard.accept.click();

    await expect.poll(() => savedRows(page, id), SAVED).toEqual(byHand);
  });

  test("decision 9: a Reference image that cannot be loaded says so, and a photo can still be picked", async ({ page }) => {
    await signUp(page);
    await seedBeads(page);
    const id = await seedDesign(page, "0".repeat(COLS * ROWS));
    await addReference(page, id);
    const wizard = await openWizard(page, id);
    await page.route("**/images/**", (route) => route.fulfill({ status: 404, body: "gone" }));

    await useReference(wizard.dialog).click();

    await expect(wizard.dialog.getByText("Couldn't load the reference image. Try again.")).toBeVisible();
    await expect(wizard.accept).toBeDisabled();
    await wizard.pick();
    await expect(wizard.accept).toBeEnabled();
    await expect(wizard.dialog.getByText("Couldn't load the reference image. Try again.")).toHaveCount(0);
  });
});
