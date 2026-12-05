import { expect, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

async function createItem(page: import("@playwright/test").Page, name: string, quantity: string, min: string) {
  await page.goto("/items/new", { waitUntil: "networkidle" });
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Quantity in stock").fill(quantity);
  await page.getByLabel("Low stock alert at").fill(min);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("adjusting stock changes the quantity and records history", async ({ page }) => {
  await signUp(page);
  const name = `Stock ${uid()}`;
  await createItem(page, name, "20", "5");

  await page.getByRole("button", { name: "Adjust stock" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Use" }).click();
  await dialog.getByLabel(/Amount/).fill("8");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // 20 - 8 = 12: the history row has a -8 delta cell and a 12 stock cell. Exact cell names, so the date cell never matches.
  const history = page.getByRole("table");
  await expect(history.getByRole("cell", { name: /^-8\s*g$/ })).toBeVisible();
  await expect(history.getByRole("cell", { name: /^12\s*g$/ })).toBeVisible();
});

test("using more than is in stock is rejected", async ({ page }) => {
  await signUp(page);
  await createItem(page, `Short ${uid()}`, "3", "1");

  await page.getByRole("button", { name: "Adjust stock" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Use" }).click();
  await dialog.getByLabel(/Amount/).fill("10");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("There isn't that much in stock.")).toBeVisible();
});

test("an item at or below its alert level appears on the low stock page", async ({ page }) => {
  await signUp(page);
  const low = `Low ${uid()}`;
  const fine = `Fine ${uid()}`;
  await createItem(page, low, "2", "5");
  await createItem(page, fine, "50", "5");

  await page.getByRole("link", { name: "Low stock" }).first().click();
  await expect(page).toHaveURL(/\/low-stock/);
  await expect(page.getByRole("link", { name: low })).toBeVisible();
  await expect(page.getByRole("link", { name: fine })).toHaveCount(0);
});
