// Similar colours, spec #75, ticket #82: the palette row menu, the Bead source's list by ΔE band, the In stock toggle,
// and the pick that Replaces.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, seedLoomDesign, signUp, uid } from "./helpers";

/** The editor saves a moment after an edit. */
const SAVED = { timeout: 20_000 };

/** The saved design: "symbol label" per Palette entry, and the grid's characters. */
async function saved(page: Page, id: string) {
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as {
    grid: string;
    palette: { symbol: string; label: string }[];
  };
  return { palette: file.palette.map((p) => `${p.symbol} ${p.label}`), grid: file.grid };
}

/** A TOHO 11/0 catalog bead of one colour ("" for none), linked to 5 g of stock when `stocked`. */
async function seedBead(page: Page, name: string, colorHex: string, stocked = false) {
  const code = `TR-${name.replaceAll(" ", "-")}`;
  const beadId = await createdId(page, "/catalog/new", {
    intent: "create",
    name,
    brand: "TOHO",
    manufacturerCode: code,
    sizeLabel: "11/0",
    beadsPerGram: "100",
    unit: "g",
    colorHex,
  });
  if (stocked) {
    const itemId = await createdId(page, "/items/new", { intent: "create", name: `Stock ${name}`, unit: "g", quantity: "5" });
    const linked = await page.request.post(`/catalog/${beadId}`, { form: { intent: "linkItem", itemId } });
    expect(linked.status(), "link item").toBeLessThan(400);
  }
  return { beadId, name, code };
}

/**
 * A 20 × 20 loom: the Bead "Brick" (A, 300 cells) and the Custom colour "Red" #c0392b (B, 100 cells). Also in the
 * catalog: "Twin" (Red's very colour, not in stock), "Warm" (close to Red, in stock) and "Green" (far, in stock).
 * ΔE from Red: Twin 0, Brick 1.9, Warm 4.8, Green 61.
 */
async function seed(page: Page) {
  await signUp(page);
  const tag = uid();
  const brick = await seedBead(page, `Brick ${tag}`, "#b93426");
  const twin = await seedBead(page, `Twin ${tag}`, "#c0392b");
  const warm = await seedBead(page, `Warm ${tag}`, "#c94a30", true);
  const green = await seedBead(page, `Green ${tag}`, "#1e8449", true);
  const id = await seedLoomDesign(page, `Similar ${tag}`, brick.beadId);
  return { id, brick, twin, warm, green, grid: "0".repeat(300) + "1".repeat(100) };
}

async function openEditor(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

const menuItem = (page: Page) => page.getByRole("menuitem", { name: "Similar colours…" });

/** Opens a row's "⋯" menu and picks Similar colours…. */
async function openSimilar(page: Page, name: string) {
  await page.getByRole("button", { name: `Options for ${name}` }).click();
  await menuItem(page).click();
  const dialog = page.getByRole("dialog", { name: `Similar to ${name}` });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** A Bead row's text holds more than the name. */
const has = (bead: { name: string }) => new RegExp(bead.name);

/** The band headings and the Bead rows, top to bottom. */
const listed = (dialog: Locator) => dialog.locator("h3, li button");

/** The dialog's own Close button, not the corner ×. */
const closeButton = (dialog: Locator) => dialog.locator('[data-slot="dialog-footer"]').getByRole("button", { name: "Close" });

/** The Palette's rows (each is a radio), in order. */
const rows = (page: Page) => page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");

test("stories 11 to 15, 17, 18 and 20: Similar colours of a Custom colour, In stock only, and a pick that Replaces", async ({ page }) => {
  const { id, brick, twin, warm, green, grid } = await seed(page);
  await openEditor(page, id);
  const dialog = await openSimilar(page, "Red");

  await expect(listed(dialog)).toHaveText(["Near-identical", has(twin), "Very close", has(brick), "Close", has(warm)]);
  await expect(dialog.getByRole("button", { name: twin.name })).toContainText(twin.code);
  await expect(dialog.getByRole("button", { name: twin.name })).toContainText("ΔE 0.0");
  await expect(dialog.getByRole("button", { name: brick.name })).toContainText("In palette");
  await expect(dialog.getByRole("button", { name: twin.name })).not.toContainText("In palette");
  await expect(dialog.getByText(green.name)).toHaveCount(0);

  await dialog.getByRole("checkbox", { name: "In stock only" }).click();
  await expect(listed(dialog)).toHaveText(["Close", has(warm)]);

  await dialog.getByRole("button", { name: warm.name }).click();
  await expect(dialog).toBeHidden();
  await expect(rows(page).nth(1)).toContainText(warm.name);
  // The stock is in the row's preview (issue #240 moved it out of the row).
  await rows(page).nth(1).hover();
  await expect(page.getByRole("dialog", { name: warm.name, exact: true })).toContainText("5 g");
  await expect.poll(() => saved(page, id), SAVED).toEqual({ palette: [`A ${brick.name}`, `B ${warm.name}`], grid });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows(page).nth(1)).toContainText("Red");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("stories 16 and 19: a Bead's own list leaves it out, and says when nothing lies within ΔE 10", async ({ page }) => {
  const { id, brick, twin, warm } = await seed(page);
  await openEditor(page, id);
  const dialog = await openSimilar(page, brick.name);

  await expect(listed(dialog)).toHaveText(["Very close", has(twin), "Similar", has(warm)]);

  // "Warm" is the only stocked Bead near Brick; take it out of stock to see the empty state with the filter on.
  await closeButton(dialog).click();
  await expect(dialog).toBeHidden();
  const archived = await page.request.post(`/catalog/${warm.beadId}`, { form: { intent: "archive" } });
  expect(archived.status(), "archive bead").toBeLessThan(400);

  const again = await openSimilar(page, brick.name);
  await again.getByRole("checkbox", { name: "In stock only" }).click();
  await expect(again.getByText("No bead within ΔE 10")).toBeVisible();
  await expect(listed(again)).toHaveCount(0);
  await again.getByRole("checkbox", { name: "In stock only" }).click();
  await expect(listed(again)).toHaveText(["Very close", has(twin)]);
});

test("story 21: a Bead with no colour has Similar colours disabled, with the reason", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  const plain = await seedBead(page, `Plain ${tag}`, "");
  const id = await seedLoomDesign(page, `No colour ${tag}`, plain.beadId);
  await openEditor(page, id);

  await page.getByRole("button", { name: `Options for ${plain.name}` }).click();
  await expect(menuItem(page)).toBeDisabled();
  await expect(menuItem(page)).toContainText("This bead has no colour in your catalog.");
});

test.describe("similar colours on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a menu or dialog is measured smaller while it still zooms in.
  const tall = (target: Locator) =>
    expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);

  test("story 43: the menu item, the toggle's row, a Bead row and Close are at least 44 px high", async ({ page }) => {
    const { id, twin } = await seed(page);
    await openEditor(page, id);
    await page.getByRole("button", { name: "Palette" }).click();
    await page.getByRole("button", { name: "Options for Red" }).click();
    await tall(menuItem(page));
    await menuItem(page).click();
    const dialog = page.getByRole("dialog", { name: "Similar to Red" });
    await tall(dialog.getByRole("button", { name: twin.name }));
    await tall(dialog.locator("label", { hasText: "In stock only" }));
    await tall(closeButton(dialog));
  });
});
