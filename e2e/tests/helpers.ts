import { expect, type Page } from "@playwright/test";

export const PASSWORD = "e2e-password-123";

/** A unique suffix so tests that share one database never collide. */
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export type TestUser = { name: string; email: string; password: string };

export function newUser(): TestUser {
  const id = uid();
  return { name: `E2E ${id}`, email: `e2e-${id}@example.test`, password: PASSWORD };
}

/** Sign up through the UI; the session cookie stays in the page's context. Ends on the inventory page. */
export async function signUp(page: Page, user: TestUser = newUser()): Promise<TestUser> {
  // The dev server may reload the page once while it optimises dependencies, which drops typed input.
  // Retry the whole fill-and-submit step instead of relying on a single attempt.
  await expect(async () => {
    await page.goto("/signup", { waitUntil: "networkidle" });
    await page.getByLabel("Name", { exact: true }).fill(user.name);
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL("/", { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
  return user;
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Pick an option in a Radix select by its label. */
export async function choose(page: Page, label: string, option: string | RegExp) {
  await page.waitForLoadState("networkidle");
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole("option", { name: option }).click();
}

/** The list row (category or location) that holds the named link and its Delete button; the innermost such element. */
export function rowOf(page: Page, name: string) {
  return page
    .locator("div")
    .filter({ has: page.getByRole("link", { name, exact: true }) })
    .filter({ has: page.getByRole("button", { name: "Delete" }) })
    .last();
}
