// Replace (a colour), spec #75, ticket #78: the palette row menu, the bead picker in replace mode, one Undo, and
// the saved design after a reload.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { seedBeadWithStock, seedLoomDesign, signUp, uid } from "./helpers";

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

/**
 * Two Beads with 20 g and 7 g in stock, and a 20 × 20 loom with the first Bead (A, 300 cells) and a Custom colour
 * "Red" (B, 100 cells).
 */
async function seed(page: Page) {
  await signUp(page);
  const first = await seedBeadWithStock(page, `a${uid()}`, { quantity: "20" });
  const second = await seedBeadWithStock(page, `b${uid()}`, { quantity: "7" });
  const id = await seedLoomDesign(page, `Replace ${uid()}`, first.beadId);
  return { id, first: first.bead, second: second.bead, grid: "0".repeat(300) + "1".repeat(100) };
}

async function openEditor(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** Opens a row's "⋯" menu and picks Replace…, giving the bead picker in replace mode. */
async function openReplace(page: Page, name: string) {
  await page.getByRole("button", { name: `Options for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Replace…" }).click();
  const dialog = page.getByRole("dialog", { name: `Replace ${name}` });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The Palette's rows (each is a radio), in order. */
const rows = (page: Page) => page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");

test("stories 1, 2, 3, 6, 8 and 10: Replace puts a Bead from the picker in the entry, and one Undo restores everything", async ({
  page,
}) => {
  const { id, first, second, grid } = await seed(page);
  await openEditor(page, id);
  const dialog = await openReplace(page, "Red");
  await expect(dialog.getByRole("button", { name: first })).toContainText("In palette");
  await dialog.getByRole("button", { name: second }).click();
  await expect(dialog).toBeHidden();

  // The row shows the new Bead at once, and its preview its stock (issue #240 moved the stock out of the row).
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText(second);
  await rows(page).nth(1).hover();
  await expect(page.getByRole("dialog", { name: second, exact: true })).toContainText("7 g");
  await expect.poll(() => saved(page, id), SAVED).toEqual({ palette: [`A ${first}`, `B ${second}`], grid });

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows(page).nth(1)).toContainText("Red");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect.poll(() => saved(page, id), SAVED).toEqual({ palette: [`A ${first}`, "B Red"], grid });
});

test("stories 4, 9 and 45: a Bead already in the Palette takes the cells, and the design reopens the same after a reload", async ({
  page,
}) => {
  const { id, first } = await seed(page);
  await openEditor(page, id);
  // The entry's own Bead cannot be picked.
  const own = await openReplace(page, first);
  await expect(own.getByRole("button", { name: first })).toBeDisabled();
  await own.getByRole("button", { name: "Cancel" }).click();
  await expect(own).toBeHidden();

  const dialog = await openReplace(page, "Red");
  await dialog.getByRole("button", { name: first }).click();
  await expect(dialog).toBeHidden();
  await expect(rows(page)).toHaveCount(1);
  const merged = { palette: [`A ${first}`], grid: "0".repeat(400) };
  await expect.poll(() => saved(page, id), SAVED).toEqual(merged);

  await openEditor(page, id);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText(first);
  await expect(rows(page).first()).toContainText("400");
  expect(await saved(page, id)).toEqual(merged);
});

test.describe("replace on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a menu or dialog is measured smaller while it still zooms in.
  const tall = (target: Locator) =>
    expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);

  test("story 43: the row menu, its item and the picker's controls are at least 44 px high", async ({ page }) => {
    const { id, second } = await seed(page);
    await openEditor(page, id);
    await page.getByRole("button", { name: "Palette" }).click();
    const options = page.getByRole("button", { name: "Options for Red" });
    await tall(options);
    await options.click();
    const item = page.getByRole("menuitem", { name: "Replace…" });
    await tall(item);
    await item.click();
    const dialog = page.getByRole("dialog", { name: "Replace Red" });
    await tall(dialog.getByRole("button", { name: second }));
    await tall(dialog.getByRole("button", { name: "Cancel" }));
  });
});
