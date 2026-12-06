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

/** The id a create route redirects to (`/items/:id`, `/catalog/:id`, `/designs/:id`). */
export async function createdId(page: Page, url: string, form: Record<string, string>): Promise<string> {
  const res = await page.request.post(url, { form, maxRedirects: 0 });
  const location = res.headers().location ?? "";
  expect(res.status(), `${url}: ${res.status()}`).toBeLessThan(400);
  const id = location.split("?")[0].split("/").pop() ?? "";
  expect(id, `${url} redirected to "${location}"`).not.toBe("");
  return id;
}

/**
 * A catalog bead (TOHO 11/0, 100 beads per gram, named `Blue <tag>`) linked to a new stock item in grams, made through
 * the app's own routes with the signed-in session. `packageSize` is the stock item's pack size in grams, when a test needs a packs hint.
 */
export async function seedBeadWithStock(
  page: Page,
  tag: string,
  stock: { quantity: string; packageSize?: string },
): Promise<{ itemId: string; beadId: string; bead: string }> {
  const itemId = await createdId(page, "/items/new", { intent: "create", name: `Stock ${tag}`, unit: "g", ...stock });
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
  return { itemId, beadId, bead };
}

/** A 20 × 20 loom named `name`: the catalog bead `beadId` in 300 cells and a custom red (no stock, no catalog bead) in 100. */
export async function seedLoomDesign(page: Page, name: string, beadId: string): Promise<string> {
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
  return id;
}
