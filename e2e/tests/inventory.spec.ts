import { expect, test } from "@playwright/test";
import { choose, rowOf, signUp, uid } from "./helpers";

test("create a category and a location, add an item, find it and open its detail page", async ({ page }) => {
  await signUp(page);
  const id = uid();
  const category = `Cat ${id}`;
  const location = `Box ${id}`;
  const itemName = `Toho 11/0 ${id}`;

  await page.goto("/categories");
  await page.getByLabel("Name", { exact: true }).fill(category);
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByRole("link", { name: category })).toBeVisible();

  await page.goto("/locations");
  await page.getByLabel("Name", { exact: true }).fill(location);
  await page.getByRole("button", { name: "Add location" }).click();
  await expect(page.getByRole("link", { name: location })).toBeVisible();

  await page.goto("/items/new", { waitUntil: "networkidle" });
  await page.getByLabel("Name", { exact: true }).fill(itemName);
  await choose(page, "Category", category);
  await choose(page, "Location", location);
  await page.getByLabel("Manufacturer code").fill(`TR-${id}`);
  await page.getByLabel("Quantity in stock").fill("25");
  await page.getByRole("button", { name: "Save" }).click();

  await expect(page).toHaveURL(/\/items\/[^/?]+/);
  await expect(page.getByRole("heading", { name: itemName })).toBeVisible();

  await page.goto("/");
  await page.getByPlaceholder("Search name, code, color…").fill(itemName);
  await expect(page.getByText(itemName).first()).toBeVisible();
  await page.getByRole("link", { name: itemName }).first().click();
  await expect(page).toHaveURL(/\/items\/[^/?]+/);
  await expect(page.getByRole("heading", { name: itemName })).toBeVisible();

  // The detail page does not list category or location; the filter links on the list pages show where the item went.
  await page.goto("/categories");
  await page.getByRole("link", { name: category }).click();
  await expect(page.getByRole("link", { name: itemName })).toBeVisible();
  await page.goto("/locations");
  await page.getByRole("link", { name: location }).click();
  await expect(page.getByRole("link", { name: itemName })).toBeVisible();
});

// APP BUG: the itemCount subquery in app/server/inventory/categories.ts:61 and app/server/inventory/locations.ts:14
// compares unqualified columns, so it counts 0 for every category and location. Remove test.fail once it is fixed.
for (const kind of ["category", "location"] as const) {
  test(`the ${kind} list counts the items filed under it`, async ({ page }) => {
    test.fail(true, `${kind} itemCount is always 0`);
    await signUp(page);
    const id = uid();
    const label = kind === "category" ? `Cat ${id}` : `Box ${id}`;

    await page.goto(kind === "category" ? "/categories" : "/locations");
    await page.getByLabel("Name", { exact: true }).fill(label);
    await page.getByRole("button", { name: kind === "category" ? "Add category" : "Add location" }).click();
    await expect(page.getByRole("link", { name: label })).toBeVisible();

    await page.goto("/items/new", { waitUntil: "networkidle" });
    await page.getByLabel("Name", { exact: true }).fill(`Counted ${id}`);
    await choose(page, kind === "category" ? "Category" : "Location", label);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("heading", { name: `Counted ${id}` })).toBeVisible();

    await page.goto(kind === "category" ? "/categories" : "/locations");
    await expect(rowOf(page, label).getByText("1 item", { exact: true })).toBeVisible({ timeout: 3_000 });
  });
}

test("a category can be deleted after confirmation", async ({ page }) => {
  await signUp(page);
  const category = `Gone ${uid()}`;

  await page.goto("/categories");
  await page.getByLabel("Name", { exact: true }).fill(category);
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByRole("link", { name: category })).toBeVisible();

  // New accounts start with default categories, so scope the delete button to this category's row.
  await rowOf(page, category).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("link", { name: category })).toHaveCount(0);
});

test("a user does not see another user's items", async ({ browser, page }) => {
  await signUp(page);
  const itemName = `Private ${uid()}`;
  await page.goto("/items/new", { waitUntil: "networkidle" });
  await page.getByLabel("Name", { exact: true }).fill(itemName);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: itemName })).toBeVisible();
  const itemUrl = page.url();

  const other = await browser.newContext();
  const page2 = await other.newPage();
  await signUp(page2);
  await expect(page2.getByText(itemName)).toHaveCount(0);
  const res = await page2.goto(itemUrl);
  expect(res?.status()).toBe(404);
  await other.close();
});
