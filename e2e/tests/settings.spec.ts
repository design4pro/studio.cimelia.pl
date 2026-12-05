import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("switching the language to Polish changes the UI and survives a reload", async ({ page }) => {
  const user = await signUp(page);

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText(`${user.name} · ${user.email}`)).toBeVisible();

  await page.getByRole("button", { name: "Language" }).first().click();
  await page.getByRole("menuitem", { name: "Polski" }).click();

  await expect(page.getByRole("heading", { name: "Ustawienia" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Kończy się" }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Ustawienia" })).toBeVisible();

  await page.getByRole("button", { name: "Język" }).first().click();
  await page.getByRole("menuitem", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});
