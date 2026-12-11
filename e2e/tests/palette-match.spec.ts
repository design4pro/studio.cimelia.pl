// Match to beads, spec #75, ticket #83: the palette tools menu, a row per Custom colour, ticks, the In stock toggle,
// and one Undo for everything applied.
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

/** A TOHO 11/0 catalog bead of one colour, linked to 5 g of stock when `stocked`. */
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

const GRID = "0".repeat(200) + "1".repeat(100) + "2".repeat(100);

/**
 * A 20 × 20 loom: the Bead "Brick" (A) and the Custom colours "Red" #c0392b (B) and "Leaf" #1e8449 (C). Also in the
 * catalog: "Twin" (Red's very colour, not in stock), "Warm" (close to Red) and "Moss" (Leaf's very colour), both in
 * stock when `stocked`.
 */
async function seed(page: Page, stocked = true) {
  await signUp(page);
  const tag = uid();
  const brick = await seedBead(page, `Brick ${tag}`, "#b93426");
  const twin = await seedBead(page, `Twin ${tag}`, "#c0392b");
  const warm = await seedBead(page, `Warm ${tag}`, "#c94a30", stocked);
  const moss = await seedBead(page, `Moss ${tag}`, "#1e8449", stocked);
  const id = await seedLoomDesign(page, `Match ${tag}`, brick.beadId);
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "bead", beadId: brick.beadId, symbol: "A" },
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
    { kind: "custom", hex: "#1e8449", label: "Leaf", symbol: "C" },
  ];
  const result = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 20, rows: 20, grid: GRID, mask: null, palette },
  });
  expect(result.status(), "save grid").toBe(200);
  return { id, brick, twin, warm, moss };
}

async function openEditor(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

const menuItem = (page: Page) => page.getByRole("menuitem", { name: "Match to beads…" });

async function openMatch(page: Page) {
  await page.getByRole("button", { name: "Palette tools" }).click();
  await menuItem(page).click();
  const dialog = page.getByRole("dialog", { name: "Match to beads" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The dialog's rows, one checkbox per Custom colour. */
const matches = (dialog: Locator) => dialog.getByRole("listitem").getByRole("checkbox");
const apply = (dialog: Locator) => dialog.getByRole("button", { name: /^Apply/ });
/** The Palette's rows (each is a radio), in order. */
const rows = (page: Page) => page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");

test("stories 22, 23 and 25: a row per Custom colour, none ticked; the ticked one applies, and one Undo restores it", async ({ page }) => {
  const { id, brick, twin, moss } = await seed(page);
  await openEditor(page, id);
  const dialog = await openMatch(page);

  const items = dialog.getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Red");
  await expect(items.nth(0)).toContainText(twin.name);
  await expect(items.nth(0)).toContainText(twin.code);
  await expect(items.nth(0)).toContainText("ΔE 0.0");
  await expect(items.nth(1)).toContainText("Leaf");
  await expect(items.nth(1)).toContainText(moss.name);
  await expect(matches(dialog).nth(0)).not.toBeChecked();
  await expect(matches(dialog).nth(1)).not.toBeChecked();
  await expect(apply(dialog)).toBeDisabled();
  await expect(dialog.getByText("Tick the colours to change.")).toBeVisible();

  await items.nth(1).click();
  await expect(matches(dialog).nth(1)).toBeChecked();
  await expect(apply(dialog)).toHaveText("Apply (1)");
  await apply(dialog).click();
  await expect(dialog).toBeHidden();

  await expect(rows(page).nth(1)).toContainText("Red");
  await expect(rows(page).nth(2)).toContainText(moss.name);
  // The stock is in the row's preview (issue #240 moved it out of the row).
  await rows(page).nth(2).hover();
  await expect(page.getByRole("dialog", { name: moss.name, exact: true })).toContainText("5 g");
  await expect.poll(() => saved(page, id), SAVED).toEqual({ palette: [`A ${brick.name}`, "B Red", `C ${moss.name}`], grid: GRID });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows(page).nth(2)).toContainText("Leaf");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("stories 24, 26 and 27: In stock only changes the matches and drops a tick on a changed row; Tick all applies both", async ({
  page,
}) => {
  const { id, brick, warm, moss } = await seed(page);
  await openEditor(page, id);
  const dialog = await openMatch(page);
  const items = dialog.getByRole("listitem");

  await items.nth(0).click();
  await dialog.getByRole("checkbox", { name: "In stock only" }).click();
  // "Red" now matches another Bead: what was ticked is not what the row offers, so it is not ticked.
  await expect(items.nth(0)).toContainText(warm.name);
  await expect(matches(dialog).nth(0)).not.toBeChecked();

  const tickAll = dialog.getByRole("checkbox", { name: "Tick all" });
  await tickAll.click();
  await expect(apply(dialog)).toHaveText("Apply (2)");
  await tickAll.click();
  await expect(apply(dialog)).toBeDisabled();
  await tickAll.click();
  await apply(dialog).click();
  await expect(dialog).toBeHidden();

  await expect.poll(() => saved(page, id), SAVED).toEqual({ palette: [`A ${brick.name}`, `B ${warm.name}`, `C ${moss.name}`], grid: GRID });
});

test("story 28: with no Custom colour the menu item says so", async ({ page }) => {
  await signUp(page);
  const brick = await seedBead(page, `Brick ${uid()}`, "#b93426");
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `No custom ${uid()}`,
    stitch: "loom",
    bead: "round-11",
    cols: "20",
    rows: "20",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "bead", beadId: brick.beadId, symbol: "A" }];
  await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 20, rows: 20, grid: "0".repeat(400), mask: null, palette } });
  await openEditor(page, id);

  await page.getByRole("button", { name: "Palette tools" }).click();
  await expect(menuItem(page)).toBeDisabled();
  await expect(menuItem(page)).toContainText("There is no custom colour to match.");
});

test("story 27: In stock only with nothing in stock says so, and the toggle brings the rows back", async ({ page }) => {
  const { id } = await seed(page, false);
  await openEditor(page, id);
  const dialog = await openMatch(page);
  const inStock = dialog.getByRole("checkbox", { name: "In stock only" });

  await inStock.click();
  await expect(dialog.getByText("No bead to match with")).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveCount(0);
  await inStock.click();
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
});

test.describe("match to beads on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a menu or dialog is measured smaller while it still zooms in.
  const tall = (target: Locator) =>
    expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);

  test("story 43: the menu item, both toggles' rows, a match row, Cancel and Apply are at least 44 px high", async ({ page }) => {
    const { id } = await seed(page);
    await openEditor(page, id);
    await page.getByRole("button", { name: "Palette" }).click();
    await page.getByRole("button", { name: "Palette tools" }).click();
    await tall(menuItem(page));
    await menuItem(page).click();
    const dialog = page.getByRole("dialog", { name: "Match to beads" });
    await tall(dialog.getByRole("listitem").first().locator("label"));
    await tall(dialog.locator("label", { hasText: "In stock only" }));
    await tall(dialog.locator("label", { hasText: "Tick all" }));
    await tall(dialog.getByRole("button", { name: "Cancel" }));
    await tall(apply(dialog));
    // The page is never wider than the phone.
    const sizes = await dialog.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
  });
});
