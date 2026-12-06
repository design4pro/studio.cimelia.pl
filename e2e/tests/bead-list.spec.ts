import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// The bead list of Bead Mode (ticket #33): per colour the count, ≈ grams, stock, Shortfall and the reason a colour is
// not subtracted. From `lg` it is in the side column; below `lg` it opens from a button in a sheet.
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
 * A 20 × 20 loom with two colours: a catalog bead (100 beads per gram, linked to 1 g of stock in packs of 10 g) used for
 * 300 beads, so it needs 3 g and is 2 g short; and a custom red used for 100 beads, which has no stock item.
 */
async function seedDesign(page: Page): Promise<{ id: string; bead: string }> {
  const tag = uid();
  const itemId = await createdId(page, "/items/new", {
    intent: "create",
    name: `Stock ${tag}`,
    unit: "g",
    quantity: "1",
    packageSize: "10",
  });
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
    name: `List ${tag}`,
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
