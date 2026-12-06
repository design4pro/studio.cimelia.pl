import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// Subtract from stock and Undo, from Bead Mode's bead list (ticket #34, ADR 0001): Subtract → Undo → Subtract, each behind
// a confirm dialog. From `lg` the list is in the side column; below `lg` it opens in a sheet and the dialogs sit on it.
// Everything is made through the app's own routes with the signed-in session (the designer and catalog are not the subject).

/** The id a create route redirects to (`/items/:id`, `/catalog/:id`, `/designs/:id`). */
async function createdId(page: Page, url: string, form: Record<string, string>): Promise<string> {
  const res = await page.request.post(url, { form, maxRedirects: 0 });
  const location = res.headers().location ?? "";
  expect(res.status(), `${url}: ${res.status()}`).toBeLessThan(400);
  const id = location.split("?")[0].split("/").pop() ?? "";
  expect(id, `${url} redirected to "${location}"`).not.toBe("");
  return id;
}

/**
 * A 20 × 20 loom with one catalog bead (100 beads per gram, linked to 5 g of stock) used for 300 beads, so the design
 * needs 3 g, and a custom red used for 100 beads, which has no stock item and is skipped.
 */
async function seedDesign(page: Page): Promise<{ id: string; bead: string }> {
  const tag = uid();
  const itemId = await createdId(page, "/items/new", { intent: "create", name: `Stock ${tag}`, unit: "g", quantity: "5" });
  const bead = `Blue ${tag}`;
  const beadId = await createdId(page, "/catalog/new", {
    intent: "create",
    name: bead,
    brand: "TOHO",
    manufacturerCode: `TR-${tag}`,
    sizeLabel: "11/0",
    beadsPerGram: "100",
    unit: "g",
    colorHex: "#2980b9",
  });
  const linked = await page.request.post(`/catalog/${beadId}`, { form: { intent: "linkItem", itemId } });
  expect(linked.status(), "link item").toBeLessThan(400);

  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Deduct ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "20",
    rows: "20",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "bead", beadId, symbol: "A" },
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
  ];
  const grid = "0".repeat(300) + "1".repeat(100);
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 20, rows: 20, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return { id, bead };
}

const viewports = [
  { name: "tablet landscape", width: 1024, height: 768, sheet: false },
  { name: "phone 375", width: 375, height: 700, sheet: true },
] as const;

for (const vp of viewports) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("Subtract → Undo → Subtract changes the stock by the design's need each time, each behind a confirm", async ({ page }) => {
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

      let list = page.getByRole("region", { name: "Bead list" });
      if (vp.sheet) {
        await page.getByRole("button", { name: /Bead list/ }).click();
        list = page.getByRole("dialog", { name: "Bead list" });
      }
      // The one colour with a stock item; the Deduction summary below also names it, so match the stock line, not the row.
      const blue = list.getByText(/In stock/);
      const confirm = page.getByRole("alertdialog");
      const subtract = list.getByRole("button", { name: "Subtract from stock", exact: true });
      const undo = list.getByRole("button", { name: "Undo subtraction", exact: true });

      // Before: 5 g in stock, nothing subtracted.
      await expect(blue).toContainText("In stock 5 g");
      await expect(list.getByText(/^Subtracted on/)).toHaveCount(0);

      // Cancel leaves everything as it was.
      await subtract.click();
      await expect(confirm.getByRole("heading", { name: "Subtract from stock?" })).toBeVisible();
      await confirm.getByRole("button", { name: "Cancel" }).click();
      await expect(confirm).toBeHidden();
      await expect(blue).toContainText("In stock 5 g");

      // Subtract: 3 g go, the date and what was taken show, Undo is offered.
      await subtract.click();
      await confirm.getByRole("button", { name: "Subtract", exact: true }).click();
      await expect(list.getByText(/^Subtracted on/)).toBeVisible();
      await expect(blue).toContainText("In stock 2 g");
      await expect(list.getByText(`${bead}: −3 g`)).toBeVisible();
      await expect(subtract).toHaveCount(0);
      await expect(list.getByText("The design has changed since")).toHaveCount(0);

      // Undo: asks first, then gives the 3 g back and offers Subtract again.
      await undo.click();
      await expect(confirm.getByRole("heading", { name: "Undo the subtraction?" })).toBeVisible();
      await confirm.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(blue).toContainText("In stock 5 g");
      await expect(list.getByText(/^Subtracted on/)).toHaveCount(0);
      await expect(subtract).toBeVisible();

      // Subtract once more.
      await subtract.click();
      await confirm.getByRole("button", { name: "Subtract", exact: true }).click();
      await expect(blue).toContainText("In stock 2 g");
      await expect(list.getByText(/^Subtracted on/)).toBeVisible();

      // The sheet's list and the page must not scroll sideways.
      const overflow = await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth");
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}
