// Colourways in the editor (spec #105, ticket #109): the menu at the top of the Palette tab, add and name, switch,
// rename, delete with its Undo, and what the saved design holds after a reload. The rules themselves are proved in
// test/designer-colorways.test.ts. The stories are those of spec #105.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { seedBeadWithStock, seedLoomDesign, signUp, uid } from "./helpers";

async function openEditor(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** A signed-in user with a Bead (7 g in stock) and a 20 × 20 loom: entry A another Bead (300 cells), B a custom "Red". */
async function seed(page: Page) {
  await signUp(page);
  const first = await seedBeadWithStock(page, `a${uid()}`, { quantity: "20" });
  const second = await seedBeadWithStock(page, `b${uid()}`, { quantity: "7" });
  // Not "Colourway…": the editor's name button would match the menu's trigger below.
  const id = await seedLoomDesign(page, `Band ${uid()}`, first.beadId);
  return { id, first, second };
}

/** Saves the seeded design with `current` as the Current colourway's name and a Colourway per name in `others`. */
async function seedColourways(page: Page, id: string, beadId: string, current: string, others: (string | null)[]) {
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const entries = [
    { kind: "bead", beadId },
    { kind: "custom", hex: "#c0392b", label: "Red" },
  ];
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: {
      revision,
      cols: 20,
      rows: 20,
      grid: "0".repeat(300) + "1".repeat(100),
      mask: null,
      palette: entries.map((p, i) => ({ ...p, symbol: "AB"[i] })),
      colorwayName: current,
      colorways: others.map((name) => ({ name, palette: entries })),
    },
  });
  expect(saved.status(), "save colourways").toBe(200);
}

const trigger = (page: Page) => page.getByRole("button", { name: /^Colourway/ });
const rows = (page: Page) => page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");
const choices = (page: Page) => page.getByRole("menuitemradio");

async function openMenu(page: Page) {
  // The menu just used hands focus back as it leaves; one opened before that would be closed by it.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await trigger(page).click();
}

/** Opens the Colourway menu and picks the item whose name starts with `item`. */
async function pick(page: Page, item: string, role: "menuitem" | "menuitemradio" = "menuitem") {
  await openMenu(page);
  await page.getByRole(role, { name: new RegExp(`^${item}`) }).click();
}

/** The editor saves a moment after an edit; a reload before that would ask to leave. */
const saved = (page: Page) => expect(page.getByTitle("Saved", { exact: true })).toBeVisible({ timeout: 20_000 });

const toast = (page: Page) => page.locator("[data-sonner-toast]").filter({ hasText: "Deleted the colourway" });

test("spec #105 save cap: a save refused as too large shows the save error and is not sent again", async ({ page }) => {
  const { id } = await seed(page);
  await openEditor(page, id);
  const save = `**/designs/${id}/save`;
  let sent = 0;
  await page.route(save, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent++;
    await route.fulfill({ status: 413, json: { error: "too_large" } });
  });
  const add = async (name: string) => {
    await pick(page, "New colourway");
    const dialog = page.getByRole("dialog", { name: "New colourway" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Add colourway" }).click();
  };

  await add("Blue");
  await expect(page.getByTitle("Design is too large to save", { exact: true })).toBeVisible({ timeout: 20_000 });
  // Nothing to wait for: this is past both the debounce (1.5 s) and the first retry delay (5 s).
  await page.waitForTimeout(8_000);
  expect(sent).toBe(1);

  // The next change is a new body, and it is sent.
  await page.unroute(save);
  await add("Earth");
  await saved(page);
});

test("stories 1, 3, 5, 6, 7, 14 and 15: add a second Colourway, recolour it, switch, and see both after a reload", async ({ page }) => {
  const { id, second } = await seed(page);
  await openEditor(page, id);
  await expect(trigger(page)).toHaveText("ColourwayOriginal");

  await pick(page, "New colourway");
  const dialog = page.getByRole("dialog", { name: "New colourway" });
  await dialog.getByLabel("Name").fill("Blue");
  await dialog.getByRole("button", { name: "Add colourway" }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger(page)).toHaveText("ColourwayBlue");
  await expect(trigger(page)).toBeFocused();

  await page.getByRole("button", { name: "Options for Red" }).click();
  await page.getByRole("menuitem", { name: "Replace…" }).click();
  await page.getByRole("dialog", { name: "Replace Red" }).getByRole("button", { name: second.bead }).click();
  await expect(rows(page).nth(1)).toContainText(second.bead);
  // The stock is in the row's preview (issue #240 moved it out of the row).
  await rows(page).nth(1).hover();
  await expect(page.getByRole("dialog", { name: second.bead, exact: true })).toContainText("7 g");

  await pick(page, "Original", "menuitemradio");
  await expect(trigger(page)).toHaveText("ColourwayOriginal");
  await expect(rows(page).nth(1)).toContainText("Red");
  await page.mouse.move(5, 5);
  await rows(page).nth(1).hover();
  await expect(page.getByRole("dialog", { name: "Red", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Red", exact: true })).not.toContainText("7 g");

  await saved(page);
  await openEditor(page, id);
  await expect(trigger(page)).toHaveText("ColourwayOriginal");
  await expect(rows(page).nth(1)).toContainText("Red");
  await trigger(page).click();
  await expect(choices(page)).toHaveText(["Original", "Blue"]);
  await expect(page.getByRole("menuitemradio", { name: "Original" })).toBeChecked();
  await page.getByRole("menuitemradio", { name: "Blue" }).click();
  await expect(rows(page).nth(1)).toContainText(second.bead);
});

test("stories 4, 8, 9, 10 and 11: rename refuses a taken name; a delete asks nothing and its Undo brings it back", async ({ page }) => {
  const { id, first } = await seed(page);
  await seedColourways(page, id, first.beadId, "Sea", ["Earth", null]);
  await openEditor(page, id);

  await pick(page, "Rename");
  const dialog = page.getByRole("dialog", { name: "Rename Sea" });
  await dialog.getByLabel("Name").fill("EARTH");
  await expect(dialog.getByText("Another colourway is already called “Earth”. Use a different name.")).toBeVisible();
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill("Pond");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(trigger(page)).toHaveText("ColourwayPond");

  await pick(page, "Delete colourway");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  // The unnamed one is first in list order.
  await expect(trigger(page)).toHaveText("ColourwayOriginal");
  await expect(toast(page)).toContainText("Deleted the colourway Pond.");
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(trigger(page)).toHaveText("ColourwayPond");
  await expect(toast(page)).toHaveCount(0);

  // The toast's Undo is for the delete only: after the next change it is gone.
  await pick(page, "Delete colourway");
  await expect(toast(page)).toBeVisible();
  await pick(page, "Earth", "menuitemradio");
  await expect(toast(page)).toHaveCount(0);

  await pick(page, "Delete colourway");
  await expect(trigger(page)).toHaveText("ColourwayOriginal");
  await openMenu(page);
  await expect(choices(page)).toHaveText(["Original"]);
  await expect(page.getByRole("menuitem", { name: /^Delete colourway/ })).toBeDisabled();
  await expect(page.getByText("A design always keeps one colourway.")).toBeVisible();
  await page.keyboard.press("Escape");

  await saved(page);
  await openEditor(page, id);
  await trigger(page).click();
  await expect(choices(page)).toHaveText(["Original"]);
});

test("stories 17, 22 and 23: an entry added in one Colourway is in the other, and a Replace changes one only", async ({ page }) => {
  const { id, first } = await seed(page);
  await seedColourways(page, id, first.beadId, "Sea", ["Earth"]);
  await openEditor(page, id);

  await page.getByRole("button", { name: "Custom colour" }).click();
  const custom = page.getByRole("dialog", { name: "Custom colour" });
  await custom.getByLabel("Name").fill("Plum");
  await custom.getByRole("button", { name: "Add colour" }).click();
  await expect(rows(page)).toContainText([first.bead, "Red", "Plum"]);

  // Entry B takes the Bead of entry A: with two Colourways they stay two entries.
  await page.getByRole("button", { name: "Options for Red, symbol B", exact: true }).click();
  await page.getByRole("menuitem", { name: "Replace…" }).click();
  const replace = page.getByRole("dialog", { name: "Replace Red" });
  await expect(replace).toContainText("Only the current colourway changes, and no colours join.");
  await replace.getByRole("button", { name: first.bead }).click();
  await expect(rows(page)).toContainText([first.bead, first.bead, "Plum"]);

  // One Bead in two entries: the symbol tells their controls apart.
  for (const control of [`Options for ${first.bead}`, `Remove ${first.bead}`, `Move ${first.bead}`]) {
    for (const symbol of ["A", "B"]) {
      await expect(page.getByRole("button", { name: `${control}, symbol ${symbol}`, exact: true })).toBeVisible();
    }
  }

  await pick(page, "Earth", "menuitemradio");
  await expect(rows(page)).toContainText([first.bead, "Red", "Plum"]);

  await saved(page);
  await openEditor(page, id);
  await expect(rows(page)).toContainText([first.bead, "Red", "Plum"]);
  await pick(page, "Sea", "menuitemradio");
  await expect(rows(page)).toContainText([first.bead, first.bead, "Plum"]);
});

test.describe("Colourways on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a menu or dialog is measured smaller while it still zooms in.
  const tall = (target: Locator) =>
    expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);

  test("story 48: every new control is at least 44 px, and the toast's Undo works over the open sheet", async ({ page }) => {
    const { id, first } = await seed(page);
    await seedColourways(page, id, first.beadId, "Sea", ["Earth"]);
    await openEditor(page, id);
    await page.getByRole("button", { name: "Palette" }).click();

    await tall(trigger(page));
    await trigger(page).click();
    for (const item of await choices(page).all()) await tall(item);
    for (const name of [/^New colourway/, /^Rename/, /^Delete colourway/]) await tall(page.getByRole("menuitem", { name }));
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    const dialog = page.getByRole("dialog", { name: "Rename Sea" });
    await tall(dialog.getByLabel("Name"));
    await tall(dialog.getByRole("button", { name: "Rename" }));
    await tall(dialog.getByRole("button", { name: "Cancel" }));
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    await pick(page, "Delete colourway");
    await expect(trigger(page)).toHaveText("ColourwayEarth");
    // By its text: the open sheet hides the rest of the page from the accessibility tree.
    const undo = toast(page).locator("button", { hasText: "Undo" });
    await tall(undo);
    await undo.tap();
    await expect(trigger(page)).toHaveText("ColourwaySea");
  });

  test("story 13: at ten Colourways Add is disabled, with the reason on screen", async ({ page }) => {
    const { id, first } = await seed(page);
    await seedColourways(page, id, first.beadId, "1", ["2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    await openEditor(page, id);
    await page.getByRole("button", { name: "Palette" }).click();
    await trigger(page).click();
    await expect(choices(page)).toHaveCount(10);
    await expect(page.getByRole("menuitem", { name: /^New colourway/ })).toBeDisabled();
    await expect(page.getByText("A design can have up to 10 colourways. Delete one to add another.")).toBeVisible();
  });
});
