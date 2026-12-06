import { expect, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

test("add a bead to the catalog by hand, find it and open it", async ({ page }) => {
  await signUp(page);
  const id = uid();
  const name = `Bead ${id}`;

  await page.goto("/catalog");
  await expect(page.getByText("Your catalog is empty")).toBeVisible();

  await page.goto("/catalog/new?tab=manual");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Manufacturer code").fill(`TR-${id}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/catalog\/(?!new)[^/?]+/);

  await page.goto("/catalog");
  await page.getByPlaceholder("Search name, code, color…").fill(id);
  await page.getByRole("link", { name }).first().click();
  await expect(page).toHaveURL(/\/catalog\/(?!new)[^/?]+/);
  await expect(page.getByText(name).first()).toBeVisible();
});
