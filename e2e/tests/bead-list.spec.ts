import { expect, type Page, test } from "@playwright/test";
import { seedBeadWithStock, seedLoomDesign, signUp, uid } from "./helpers";

// The bead list of Bead Mode (ticket #33): per colour the count, ≈ grams, stock, Shortfall and the reason a colour is
// not subtracted. From `lg` it is in the side column; below `lg` it opens from a button in a sheet.
// Everything is made through the app's own routes with the signed-in session (the designer and catalog are not the subject).

/**
 * A 20 × 20 loom with two colours: a catalog bead (100 beads per gram, linked to 1 g of stock in packs of 10 g) used for
 * 300 beads, so it needs 3 g and is 2 g short; and a custom red used for 100 beads, which has no stock item.
 */
async function seedDesign(page: Page): Promise<{ id: string; bead: string }> {
  const tag = uid();
  const { beadId, bead } = await seedBeadWithStock(page, tag, { quantity: "1", packageSize: "10" });
  return { id: await seedLoomDesign(page, `List ${tag}`, beadId), bead };
}

const viewports = [
  { name: "tablet landscape", width: 1024, height: 768, sheet: false },
  { name: "tablet portrait", width: 768, height: 1024, sheet: true },
  { name: "phone 375", width: 375, height: 700, sheet: true },
] as const;

for (const vp of viewports) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("the bead list shows counts, grams, stock, Shortfall and a skip reason", async ({ page }) => {
      await signUp(page);
      const { id, bead } = await seedDesign(page);
      const setup = page.getByRole("dialog");
      // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
      await expect(async () => {
        await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
        await expect(setup.getByText("Where do you start?")).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      await setup.getByRole("button", { name: "Start beading" }).click();
      await expect(setup).toBeHidden();

      // Below `lg` the list is behind a button that says how many colours are short; from `lg` it is already there.
      let list = page.getByRole("region", { name: "Bead list" });
      if (vp.sheet) {
        await expect(list).toBeHidden();
        const open = page.getByRole("button", { name: /Bead list/ });
        await expect(open).toContainText("1 short");
        await open.click();
        list = page.getByRole("dialog", { name: "Bead list" });
      }

      const blue = list.getByRole("listitem").filter({ hasText: bead });
      await expect(blue).toContainText("300 beads");
      await expect(blue).toContainText("≈ 3 g");
      await expect(blue).toContainText("In stock 1 g");
      await expect(blue).toContainText("Short 2 g");
      await expect(blue).toContainText("≈ 1 pack to buy");
      await expect(blue.getByText("Won't be subtracted")).toHaveCount(0);

      const red = list.getByRole("listitem").filter({ hasText: "Red" });
      await expect(red).toContainText("100 beads");
      await expect(red).toContainText("Won't be subtracted: no stock item is linked to this colour.");
      await expect(red.getByText(/^Short /)).toHaveCount(0);

      if (vp.sheet) {
        await page.keyboard.press("Escape");
        await expect(list).toBeHidden();
      }
      // A string expression: the e2e project's tsconfig has no DOM types.
      const overflow = await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth");
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}
