import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Remove unused (spec #75, ticket #81): the palette tools menu says how many colours it will remove, removes them
// in one undo step, and the saved design reopens the same. The remap rules are proved in the reducer tests.

/** A 4 x 2 loom with three custom colours, of which only Green is on the grid. */
async function seedDesign(page: Page): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Unused ${uid()}`,
    stitch: "loom",
    bead: "round-11",
    cols: "4",
    rows: "2",
    wristCm: "16",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#27ae60", label: "Green", symbol: "B" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "C" },
  ];
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 4, rows: 2, grid: "11......", mask: null, palette },
  });
  expect(saved.status(), "save palette").toBe(200);
  return id;
}

const colours = (page: Page) => page.getByRole("radiogroup", { name: "Palette", exact: true }).getByRole("radio");
const toolsMenu = (page: Page) => page.getByRole("button", { name: "Palette tools" });
const removeUnused = (page: Page) => page.getByRole("menuitem", { name: /Remove unused/ });

test("user stories 38-40: Remove unused says how many it will remove, removes them, and one Undo brings them back", async ({ page }) => {
  await signUp(page);
  const id = await seedDesign(page);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
  await expect(colours(page)).toHaveCount(3);

  await toolsMenu(page).click();
  await expect(removeUnused(page)).toContainText("2 colours are not on the grid.");
  await removeUnused(page).click();
  const confirm = page.getByRole("alertdialog", { name: "Remove 2 unused colours?" });
  await expect(confirm).toContainText("You can undo this.");
  await confirm.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(colours(page)).toHaveCount(1);
  await expect(colours(page)).toContainText("Green");

  await toolsMenu(page).click();
  await expect(removeUnused(page)).toContainText("Every colour is on the grid.");
  await expect(removeUnused(page)).toBeDisabled();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(colours(page)).toHaveCount(3);
  const saved = page.waitForResponse((r) => r.url().includes(`/designs/${id}/save`) && r.request().method() === "POST" && r.ok());
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(colours(page)).toHaveCount(1);
  await saved;
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload({ waitUntil: "networkidle" });
  await expect(colours(page)).toHaveCount(1);
  await expect(colours(page)).toContainText("Green");
});

test.describe("remove unused on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a dialog is measured smaller while it still zooms in.
  const tall = (target: Locator) =>
    expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);

  test("user story 43: the menu item and the dialog's buttons are at least 44 px high", async ({ page }) => {
    await signUp(page);
    const id = await seedDesign(page);
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Palette: Red" }).tap();

    await toolsMenu(page).tap();
    await tall(removeUnused(page));
    await removeUnused(page).tap();
    const confirm = page.getByRole("alertdialog");
    await tall(confirm.getByRole("button", { name: "Cancel" }));
    await tall(confirm.getByRole("button", { name: "Remove", exact: true }));
    await confirm.getByRole("button", { name: "Remove", exact: true }).tap();
    await expect(colours(page)).toHaveCount(1);
  });
});
