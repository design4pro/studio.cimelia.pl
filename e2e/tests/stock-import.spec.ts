// Stock import, paste to preview to apply (spec #76, tickets #85 and #89). What each row matches and what apply writes
// are proved on the service (test/stock-import.test.ts, test/stock-import-apply.test.ts); here: the dialog, the requests
// a real browser sends, and that a preview writes nothing.
import { expect, test } from "@playwright/test";
import { createdId, seedBeadWithStock, signUp } from "./helpers";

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

test("decision 7: apply writes the previewed rows once, tells what it did, and the list shows it", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  const { itemId } = await seedBeadWithStock(page, tag, { quantity: "10" });
  await createdId(page, "/catalog/new", {
    intent: "create",
    name: `Fresh ${tag}`,
    brand: "TOHO",
    manufacturerCode: `NEW-${tag}`,
    unit: "g",
  });
  // Holds the apply back, to see the dialog while it runs.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let applies = 0;
  await page.route("**/stock-import", async (route) => {
    if (route.request().postData()?.includes('"intent":"apply"')) {
      applies++;
      await held;
    }
    await route.continue();
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Codes, one per line").fill(`TR-${tag}\nNEW-${tag}\nNOPE-1`);
  await dialog.getByLabel("Quantity for each code").fill("2,5");
  await dialog.getByRole("button", { name: "Preview" }).click();

  const apply = dialog.getByRole("button", { name: "Apply" });
  await apply.click();
  await expect(apply).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Back" })).toBeDisabled();
  await expect(dialog.getByRole("radio", { name: "Set stock" })).toBeDisabled();
  await apply.click({ force: true });
  release();

  // The spinner and the preview's counts are statuses too: this one is the summary's.
  const done = dialog.getByRole("status").filter({ hasText: "not applied" });
  await expect(done).toContainText("1 item changed");
  await expect(done).toContainText("1 item created");
  await expect(done).toContainText("1 row not applied");
  await expect(dialog.getByRole("region", { name: "Rows not applied" })).toContainText("NOPE-1");
  await expect(dialog.getByRole("region", { name: "Preview of the import" })).toHaveCount(0);
  await expect(apply).toHaveCount(0);
  expect(applies).toBe(1);

  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  // Without a reload: the stock list is read again.
  await expect(page.getByRole("link", { name: new RegExp(`Stock ${tag}`) })).toContainText("12.5 g");
  await expect(page.getByRole("link", { name: new RegExp(`Fresh ${tag}`) })).toContainText("2.5 g");
  // The list was used up, so it is not there to be applied again.
  await page.getByRole("button", { name: "Import stock" }).click();
  await expect(dialog.getByLabel("Codes, one per line")).toHaveValue("");

  await page.goto(`/items/${itemId}`);
  await expect(page.getByText("12.5 g").first()).toBeVisible();
});

test("decision 6: apply sends what was previewed, not what was typed while it loaded", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  const { itemId } = await seedBeadWithStock(page, tag, { quantity: "10" });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const bodies: string[] = [];
  await page.route("**/stock-import", async (route) => {
    bodies.push(route.request().postData() ?? "");
    if (bodies.length === 1) await held;
    await route.continue();
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Codes, one per line").fill(`TR-${tag}`);
  await dialog.getByLabel("Quantity for each code").fill("2");
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByLabel("Quantity for each code").fill("500");
  release();
  await dialog.getByRole("button", { name: "Apply" }).click();

  await expect(dialog.getByRole("status").filter({ hasText: "not applied" })).toContainText("1 item changed");
  expect(bodies[1]).toBe(bodies[0].replace('"intent":"preview"', '"intent":"apply"'));
  await page.goto(`/items/${itemId}`);
  await expect(page.getByText("12 g").first()).toBeVisible();
});

test("decision 11: a conflict says to preview again and keeps the list", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  await seedBeadWithStock(page, tag, { quantity: "10" });
  // The service's own conflict is proved on D1; here only what the dialog does with the answer.
  await page.route("**/stock-import", async (route) => {
    if (!route.request().postData()?.includes('"intent":"apply"')) return route.continue();
    await route.fulfill({ status: 409, json: { error: "conflict" } });
  });

  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Codes, one per line").fill(`TR-${tag}`);
  await dialog.getByLabel("Quantity for each code").fill("2");
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: "Apply" }).click();

  await expect(dialog.getByRole("alert")).toContainText("Preview again");
  await expect(dialog.getByRole("region", { name: "Preview of the import" })).toHaveCount(0);
  await expect(dialog.getByLabel("Codes, one per line")).toHaveValue(`TR-${tag}`);

  // Back from a preview stays on the list, and does not ask for the preview again.
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByLabel("Codes, one per line")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(dialog.getByRole("region", { name: "Preview of the import" })).toHaveCount(0);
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

test("decision 53: focus goes into the dialog, to each step's start, and back to the trigger", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  await seedBeadWithStock(page, tag, { quantity: "10" });
  await page.goto("/", { waitUntil: "networkidle" });

  const trigger = page.getByRole("button", { name: "Import stock" });
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  const codes = dialog.getByLabel("Codes, one per line");
  const results = dialog.getByRole("region", { name: "Preview of the import" });
  await trigger.press("Enter");
  await expect(dialog.getByRole("radio", { name: "Add to stock" })).toBeFocused();

  await codes.fill(`TR-${tag}`);
  await dialog.getByLabel("Quantity for each code").fill("2");
  await dialog.getByRole("button", { name: "Preview" }).press("Enter");
  await expect(results).toBeFocused();
  await dialog.getByRole("button", { name: "Back" }).press("Enter");
  await expect(codes).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await trigger.press("Enter");
  await dialog.getByRole("button", { name: "Preview" }).press("Enter");
  await expect(results).toBeFocused();
  await dialog.getByRole("button", { name: "Apply" }).press("Enter");
  const done = dialog.getByRole("button", { name: "Done" });
  await expect(done).toBeFocused();
  await done.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("decision 6: a row with no package size says so, in the preview and in the summary", async ({ page }) => {
  await signUp(page);
  const tag = `${Date.now()}`;
  await seedBeadWithStock(page, tag, { quantity: "10" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/", { waitUntil: "networkidle" });

  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });
  await dialog.getByLabel("Codes, one per line").fill(`TR-${tag}`);
  await dialog.getByRole("button", { name: "Preview" }).click();
  const reason = "No package size – enter a quantity";
  const results = dialog.getByRole("region", { name: "Preview of the import" });
  await expect(results.getByText(reason)).toBeVisible();
  // The long reason wraps: the table does not scroll sideways on a phone.
  expect(await results.locator("table").evaluate((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth)).toBe(0);

  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog.getByRole("region", { name: "Rows not applied" }).getByText(reason)).toBeVisible();
});

test("decision 6: a code or a brand that is too long is told in words, and nothing is sent", async ({ page }) => {
  await signUp(page);
  let requests = 0;
  await page.route("**/stock-import", async (route) => {
    requests++;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Import stock" }).click();
  const dialog = page.getByRole("dialog", { name: "Import stock" });

  await dialog.getByLabel("Codes, one per line").fill("c".repeat(65));
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByRole("alert")).toContainText("A code is longer than 64 characters");

  await dialog.getByLabel("Codes, one per line").fill("25C");
  await dialog.getByLabel("Brand").fill("b".repeat(201));
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByRole("alert")).toContainText("A brand is longer than 200 characters");
  expect(requests).toBe(0);
});
