import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// The shopping list (spec #26, ticket #36): add a design's Shortfalls from the bead list of Bead Mode, then on the list
// page tick a row bought, change its amount and remove it. Everything is made through the app's own routes with the
// signed-in session (the designer and catalog are not the subject).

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
 * 300 beads, so it needs 3 g and is 2 g short; and a custom red used for 100 beads, which has no catalog bead.
 */
async function seedDesign(page: Page): Promise<{ id: string; name: string; bead: string; itemId: string }> {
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

  const name = `Cuff ${tag}`;
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name,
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
  return { id, name, bead, itemId };
}

const viewports = [
  { name: "tablet landscape", width: 1024, height: 768, sheet: false },
  { name: "tablet portrait", width: 768, height: 1024, sheet: true },
  { name: "phone 375", width: 375, height: 700, sheet: true },
] as const;

for (const vp of viewports) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("add Shortfalls, tick bought, change the amount, remove", async ({ page }) => {
      await signUp(page);
      const { id, name, bead } = await seedDesign(page);

      // Bead Mode: the first open asks for the start corner.
      const setup = page.getByRole("dialog");
      // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
      await expect(async () => {
        await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
        await expect(setup.getByText("Where do you start?")).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      await setup.getByRole("button", { name: "Start beading" }).click();
      await expect(setup).toBeHidden();

      // From `lg` the list is in the side column; below it opens from a button in a sheet.
      let list = page.getByRole("region", { name: "Bead list" });
      if (vp.sheet) {
        await page.getByRole("button", { name: /Bead list/ }).click();
        list = page.getByRole("dialog", { name: "Bead list" });
      }
      await list.getByRole("button", { name: "Add Shortfalls to shopping list" }).click();

      // One catalog bead went on the list; the custom colour did not, and says why.
      const answer = list.getByRole("status");
      await expect(answer).toContainText("Added 1 bead to the shopping list.");
      await expect(answer).toContainText("Not added");
      await expect(answer).toContainText("Red");
      await expect(answer).toContainText("a custom colour has no catalog bead to buy.");
      await answer.getByRole("link", { name: "Open the list" }).click();

      // The list page: the row with its amount, packs hint and source design.
      await expect(page).toHaveURL(/\/shopping-list$/);
      await expect(page.getByRole("heading", { name: "Shopping list" })).toBeVisible();
      const open = page.getByRole("region", { name: "To buy" });
      const row = open.getByRole("listitem").filter({ hasText: bead });
      await expect(row.getByRole("textbox", { name: `Amount of ${bead} to buy` })).toHaveValue("2");
      await expect(row).toContainText("≈ 1 pack");
      await expect(row).toContainText(`For ${name}`);
      await expect(page.getByRole("region", { name: "Bought" })).toHaveCount(0);

      // Tick it bought: it moves to the Bought section, and stays there after a reload.
      await row.getByRole("checkbox", { name: `Bought: ${bead}` }).click();
      const bought = page.getByRole("region", { name: "Bought" });
      await expect(bought.getByRole("listitem").filter({ hasText: bead })).toBeVisible();
      await page.reload({ waitUntil: "networkidle" });
      await expect(bought.getByRole("listitem").filter({ hasText: bead })).toBeVisible();
      await expect(bought.getByRole("checkbox", { name: `Bought: ${bead}` })).toBeChecked();

      // Change the amount: Enter sends it, and so does leaving the field.
      const field = bought.getByRole("textbox", { name: `Amount of ${bead} to buy` });
      /** Runs `send` and waits for the page's action to answer, so a reload never cuts the save short. */
      const saved = async (send: () => Promise<void>) => {
        const answer = page.waitForResponse(
          (r) => new URL(r.url()).pathname.startsWith("/shopping-list") && r.request().method() === "POST",
        );
        await send();
        return answer;
      };
      await field.fill("3.5");
      expect((await saved(() => field.press("Enter"))).status()).toBe(200);
      await page.reload({ waitUntil: "networkidle" });
      await expect(field).toHaveValue("3.5");
      await field.fill("4");
      expect((await saved(() => field.press("Tab"))).status()).toBe(200);
      await page.reload({ waitUntil: "networkidle" });
      await expect(field).toHaveValue("4");
      // 4 g in packs of 10 g is still one pack.
      await expect(bought.getByRole("listitem")).toContainText("≈ 1 pack");

      // A refused amount keeps the old one and says so.
      await field.fill("0");
      expect((await saved(() => field.press("Enter"))).status()).toBe(400);
      await expect(page.getByText("Couldn't save this amount.")).toBeVisible();
      await page.reload({ waitUntil: "networkidle" });
      await expect(field).toHaveValue("4");

      // No sideways scroll, also with the list on screen. A string expression: the e2e project's tsconfig has no DOM types.
      const overflow = await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth");
      expect(overflow).toBeLessThanOrEqual(0);

      // Remove: asks first, then the list is empty.
      await bought.getByRole("button", { name: `Remove ${bead}` }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: `Remove ${bead}` })
        .click();
      await expect(page.getByText("Nothing to buy")).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: bead })).toHaveCount(0);
    });
  });
}

test("the shopping list is in the navigation, and adding again adds to the open amount", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seedDesign(page);
  const add = async () => {
    const res = await page.request.post(`/designs/${id}/shopping`, { data: {} });
    expect(res.status()).toBe(200);
    return (await res.json()) as { added: { quantity: number }[] };
  };
  expect((await add()).added[0].quantity).toBe(2);
  expect((await add()).added[0].quantity).toBe(2);

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Shopping list" }).first().click();
  await expect(page).toHaveURL(/\/shopping-list$/);
  // 2 g short, added twice: 4 g to buy.
  const row = page.getByRole("listitem").filter({ hasText: bead });
  await expect(row.getByRole("textbox", { name: `Amount of ${bead} to buy` })).toHaveValue("4");
});

// Ticket #37: a bought row is added to stock from the list. The item is 1 g in stock and the design is 2 g short, so
// adding the row makes it 3 g; the row leaves the list and the item's history shows the purchase.
for (const vp of [
  { name: "tablet landscape", width: 1024, height: 768 },
  { name: "phone 375", width: 375, height: 700 },
] as const) {
  test.describe(`add bought to stock, ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("tick, add to stock: the item's stock rises and the row is gone", async ({ page }) => {
      await signUp(page);
      const { id, bead, itemId } = await seedDesign(page);
      expect((await page.request.post(`/designs/${id}/shopping`, { data: {} })).status()).toBe(200);

      await page.goto("/shopping-list", { waitUntil: "networkidle" });
      const row = page.getByRole("listitem").filter({ hasText: bead });
      const add = row.getByRole("button", { name: `Add to stock: ${bead}` });
      // A row that is not ticked bought has no such button.
      await expect(add).toHaveCount(0);
      await row.getByRole("checkbox", { name: `Bought: ${bead}` }).click();
      await expect(add).toBeVisible();

      await add.click();

      // The answer says where it went and the row is gone from the list.
      await expect(page.getByText("In stock now: 3 g.")).toBeVisible();
      await expect(page.getByText("Nothing to buy")).toBeVisible();
      await expect(page.getByRole("listitem").filter({ hasText: bead })).toHaveCount(0);

      // The item's stock rose by the bought amount, with a purchase in its history.
      await page.goto(`/items/${itemId}`, { waitUntil: "networkidle" });
      const history = page.getByRole("table");
      await expect(history.getByRole("cell", { name: /^3\s*g$/ })).toBeVisible();
      await expect(history.getByRole("cell", { name: /^\+?2\s*g$/ })).toBeVisible();

      // No sideways scroll on the list with the new button. A string expression: the e2e project's tsconfig has no DOM types.
      await page.goto("/shopping-list", { waitUntil: "networkidle" });
      expect(await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth")).toBeLessThanOrEqual(0);
    });
  });
}

test("add to stock is refused when the item is counted in another unit, and the row stays", async ({ page }) => {
  await signUp(page);
  const { id, bead, itemId } = await seedDesign(page);
  expect((await page.request.post(`/designs/${id}/shopping`, { data: {} })).status()).toBe(200);
  // The row is in grams; the stock item becomes a pieces item.
  const changed = await page.request.post(`/items/${itemId}`, { form: { intent: "update", name: "Stock", unit: "pcs", quantity: "1" } });
  expect(changed.status(), "change the unit").toBeLessThan(400);

  await page.goto("/shopping-list", { waitUntil: "networkidle" });
  const row = page.getByRole("listitem").filter({ hasText: bead });
  // Let the tick's save and the list's reload finish before the next click, so the click is not lost in the re-render.
  const ticked = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith("/shopping-list") && r.request().method() === "POST");
  await row.getByRole("checkbox", { name: `Bought: ${bead}` }).click();
  expect((await ticked).status()).toBe(200);
  await expect(row.getByRole("checkbox", { name: `Bought: ${bead}` })).toBeChecked();
  await page.waitForLoadState("networkidle");
  await row.getByRole("button", { name: `Add to stock: ${bead}` }).click();

  await expect(page.getByText("counted in different units")).toBeVisible();
  await expect(row).toBeVisible();
});
