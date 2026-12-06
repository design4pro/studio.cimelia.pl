import { expect, type Page, test } from "@playwright/test";
import { seedBeadWithStock, seedLoomDesign, signUp, uid } from "./helpers";

// The design delete dialog warns when the design has a Deduction (ticket #35, ADR 0001): deleting drops the Undo and the
// stock movements stay. A design without a Deduction gets the plain dialog (the near miss). Both dialogs are covered:
// the card menu on /designs and the "More actions" menu in the designer. Each test only opens the dialog and cancels.

const WARNING = /Deleting it also removes the subtraction/;

/** Two loom designs of one user, both needing 3 g of a 5 g stock item; only the first is subtracted. */
async function seedTwoDesigns(page: Page): Promise<{ deducted: { id: string; name: string }; plain: { id: string; name: string } }> {
  const tag = uid();
  const { beadId } = await seedBeadWithStock(page, tag, { quantity: "5" });
  const make = async (name: string) => ({ id: await seedLoomDesign(page, name, beadId), name });
  const deducted = await make(`Subtracted ${tag}`);
  const plain = await make(`Untouched ${tag}`);
  const done = await page.request.post(`/designs/${deducted.id}/deduction`, { data: {} });
  expect(done.status(), "subtract").toBe(200);
  return { deducted, plain };
}

test.describe("delete dialog on /designs", () => {
  test("warns for a design with a Deduction, and not for one without", async ({ page }) => {
    await signUp(page);
    const { deducted, plain } = await seedTwoDesigns(page);
    await expect(async () => {
      await page.goto("/designs", { waitUntil: "networkidle" });
      await expect(page.getByRole("link", { name: deducted.name })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    const dialog = page.getByRole("alertdialog");

    await page.getByRole("button", { name: `Design actions: ${deducted.name}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(dialog.getByRole("heading", { name: "Delete this design?" })).toBeVisible();
    await expect(dialog.getByText(WARNING)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    // Near miss: the other design, same user, same stock, no Deduction.
    await page.getByRole("button", { name: `Design actions: ${plain.name}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(dialog.getByRole("heading", { name: "Delete this design?" })).toBeVisible();
    await expect(dialog.getByText("will be deleted for good")).toBeVisible();
    await expect(dialog.getByText(WARNING)).toHaveCount(0);
  });
});

test.describe("delete dialog in the designer", () => {
  test("warns for a design with a Deduction, and not for one without", async ({ page }) => {
    await signUp(page);
    const { deducted, plain } = await seedTwoDesigns(page);
    const dialog = page.getByRole("alertdialog");

    for (const [design, warned] of [
      [deducted, true],
      [plain, false],
    ] as const) {
      await expect(async () => {
        await page.goto(`/designs/${design.id}`, { waitUntil: "networkidle" });
        await expect(page.getByRole("button", { name: "More actions" })).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      await page.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await expect(dialog.getByRole("heading", { name: "Delete this design?" })).toBeVisible();
      await expect(dialog.getByText("will be deleted for good")).toBeVisible();
      await expect(dialog.getByText(WARNING)).toHaveCount(warned ? 1 : 0);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
    }
  });
});
