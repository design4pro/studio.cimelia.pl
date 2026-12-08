// Stock import, paste to preview (spec #76, ticket #85). What each row matches is proved on the service
// (test/stock-import.test.ts); here: the dialog, the request a real browser sends, and that a preview writes nothing.
import { expect, test } from "@playwright/test";
import { seedBeadWithStock, signUp } from "./helpers";

test("pasted codes show what the import would do, and nothing is written", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  const { itemId } = await seedBeadWithStock(page, tag, { quantity: "10" });

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Codes, one per line").fill(`tr-${tag}\nNOPE-1`);
  await dialog.getByLabel("Quantity for each code").fill("2,5");
  await dialog.getByRole("button", { name: "Preview" }).click();

  const results = dialog.getByRole("region", { name: "Preview of the import" });
  const matched = results.getByRole("row", { name: new RegExp(`tr-${tag}`) });
  await expect(matched).toContainText(`Stock ${tag}`);
  await expect(matched.getByRole("cell").nth(2)).toHaveText("10 g");
  await expect(matched.getByRole("cell").nth(3)).toHaveText("12.5 g");
  await expect(results.getByRole("row", { name: /NOPE-1/ })).toContainText("Not in your catalog");
  await expect(dialog.getByRole("status")).toContainText("1 unmatched row");

  await dialog.getByRole("radio", { name: "Set stock" }).click();
  await expect(matched.getByRole("cell").nth(3)).toHaveText("2.5 g");

  // Closing keeps what was typed.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Import stock" }).click();
  await expect(dialog.getByLabel("Codes, one per line")).toHaveValue(`tr-${tag}\nNOPE-1`);

  await page.goto(`/items/${itemId}`);
  await expect(page.getByText("10 g").first()).toBeVisible();
});

test("changing Add to Set while the preview is loading shows the Set preview", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  await seedBeadWithStock(page, tag, { quantity: "10" });
  // Holds the first request back until the second has been answered.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/stock-import", async (route) => {
    if (++requests === 1) await held;
    await route.continue();
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Codes, one per line").fill(`TR-${tag}`);
  await dialog.getByLabel("Quantity for each code").fill("2");
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("radio", { name: "Set stock" }).click();
  const late = page.waitForResponse((res) => res.request().postData()?.includes('"mode":"add"') ?? false);
  release();
  await late;

  const row = dialog.getByRole("row", { name: new RegExp(`TR-${tag}`) });
  await expect(row.getByRole("cell").nth(3)).toHaveText("2 g");
});

test("a chosen CSV file with a brand column is previewed on a small screen", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  await seedBeadWithStock(page, tag, { quantity: "10" });

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Or a CSV file").setInputFiles({
    name: "stock.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`code;quantity;brand\nTR-${tag};1,5;TOHO\n`),
  });
  await expect(dialog.getByLabel("Brand")).toBeDisabled();
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByRole("row", { name: new RegExp(`TR-${tag}`) })).toContainText("11.5 g");
});
