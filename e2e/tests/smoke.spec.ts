import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test("a new user signs up and lands on the inventory page", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
});
