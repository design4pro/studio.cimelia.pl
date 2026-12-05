import { expect, test } from "@playwright/test";
import { newUser, signOut, signUp } from "./helpers";

test("unauthenticated access to the inventory redirects to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  await page.goto("/low-stock");
  await expect(page).toHaveURL(/\/login/);
});

test("a user signs out and signs back in with the same account", async ({ page }) => {
  const user = await signUp(page);

  await signOut(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
});

test("a wrong password is rejected and the user stays on the login page", async ({ page }) => {
  const user = await signUp(page);
  await signOut(page);

  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("not-the-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("signing up twice with the same email shows an error", async ({ browser, page }) => {
  const user = newUser();
  await signUp(page, user);

  const other = await browser.newContext();
  const page2 = await other.newPage();
  await page2.goto("/signup");
  await page2.getByLabel("Name", { exact: true }).fill(user.name);
  await page2.getByLabel("Email").fill(user.email);
  await page2.getByLabel("Password").fill(user.password);
  await page2.getByRole("button", { name: "Create account" }).click();
  await expect(page2.getByText("An account with this email already exists.")).toBeVisible();
  await other.close();
});
