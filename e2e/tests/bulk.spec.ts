import { expect, type Page, test } from "@playwright/test";
import { createdId, seedBeadWithStock, signUp, uid } from "./helpers";

/** Two stock items of a new user, and the inventory page open on them. */
async function twoItems(page: Page) {
  await signUp(page);
  const id = uid();
  const [first, second] = [`Alpha ${id}`, `Beta ${id}`];
  for (const name of [first, second]) await createdId(page, "/items/new", { intent: "create", name, unit: "g" });
  await page.goto("/", { waitUntil: "networkidle" });
  const bar = page.getByRole("region", { name: "Bulk actions" });
  return {
    first,
    second,
    bar,
    selectAll: bar.getByRole("checkbox", { name: "Select all shown" }),
    archive: bar.getByRole("button", { name: "Archive", exact: true }),
    restore: bar.getByRole("button", { name: "Restore", exact: true }),
    // It follows the URL, so it is clicked and then awaited: `check()` expects it to flip at once.
    showArchived: page.getByRole("checkbox", { name: "Show archived" }),
    item: (name: string) => page.getByRole("link", { name }),
  };
}

test("decision 8 and 9: select all shown, archive, show archived, restore", async ({ page }) => {
  const { first, second, bar, selectAll, archive, restore, showArchived, item } = await twoItems(page);

  await expect(archive).toHaveCount(0);
  await selectAll.check();
  await expect(bar.getByText("2 selected")).toBeVisible();
  // Show archived is off, so there is nothing to restore.
  await expect(restore).toHaveCount(0);
  await archive.click();

  await expect(page.getByText("2 items archived")).toBeVisible();
  await expect(item(first)).toHaveCount(0);
  await expect(item(second)).toHaveCount(0);

  await showArchived.click();
  await expect(showArchived).toBeChecked();
  await expect(item(first)).toBeVisible();
  await expect(item(first).getByText("Archived", { exact: true })).toBeVisible();
  // The selection did not outlive the action.
  await expect(selectAll).not.toBeChecked();
  await expect(bar.getByText("selected")).toHaveCount(0);

  await selectAll.check();
  await restore.click();
  await expect(page.getByText("2 items restored")).toBeVisible();
  await expect(bar.getByText("selected")).toHaveCount(0);

  await showArchived.click();
  await expect(showArchived).not.toBeChecked();
  await expect(item(first)).toBeVisible();
  await expect(item(second)).toBeVisible();
});

test("decision 8: one Item picked in the table by keyboard; the result says what was skipped", async ({ page }) => {
  const { first, second, bar, selectAll, archive, showArchived, item } = await twoItems(page);
  await page.getByRole("radio", { name: "Table" }).click();

  const pick = page.getByRole("checkbox", { name: `Select ${first}` });
  await pick.focus();
  await page.keyboard.press("Space");
  await expect(bar.getByText("1 selected")).toBeVisible();
  await archive.click();
  await expect(page.getByText("1 item archived")).toBeVisible();
  await expect(item(first)).toHaveCount(0);
  await expect(item(second)).toBeVisible();

  await showArchived.click();
  await expect(showArchived).toBeChecked();
  await expect(item(first)).toBeVisible();
  await selectAll.check();
  await archive.click();
  await expect(page.getByText("Skipped, already archived: 1")).toBeVisible();
});

test("decision 8: top up one package, move to a Location and set a Category", async ({ page }) => {
  await signUp(page);
  const id = uid();
  const [packed, loose, drawer, seeds] = [`Alpha ${id}`, `Beta ${id}`, `Drawer ${id}`, `Seeds ${id}`];
  for (const [url, name] of [
    ["/locations", drawer],
    ["/categories", seeds],
  ]) {
    expect((await page.request.post(url, { form: { intent: "create", name } })).ok(), url).toBe(true);
  }
  await createdId(page, "/items/new", { intent: "create", name: packed, unit: "g", quantity: "2", packageSize: "5" });
  await createdId(page, "/items/new", { intent: "create", name: loose, unit: "g" });
  await page.goto("/?view=table", { waitUntil: "networkidle" });

  const bar = page.getByRole("region", { name: "Bulk actions" });
  const selectAll = bar.getByRole("checkbox", { name: "Select all shown" });
  const move = bar.getByRole("button", { name: "Move to location" });
  const categorise = bar.getByRole("button", { name: "Set category" });
  const row = (name: string) => page.getByRole("row").filter({ hasText: name });

  await selectAll.check();
  await bar.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Add one package" }).click();
  await expect(page.getByText("1 item topped up by one package")).toBeVisible();
  await expect(page.getByText("Skipped, no package size: 1")).toBeVisible();
  await expect(row(packed)).toContainText("7 g");
  await expect(bar.getByText("selected")).toHaveCount(0);

  // This menu is worked by keyboard.
  await selectAll.check();
  await move.press("Enter");
  await page.getByRole("menuitem", { name: drawer }).press("Enter");
  await expect(page.getByText("2 items moved")).toBeVisible();
  await expect(row(packed)).toContainText(drawer);
  await expect(row(loose)).toContainText(drawer);

  await selectAll.check();
  await categorise.click();
  await page.getByRole("menuitem", { name: seeds }).click();
  await expect(page.getByText("Category changed for 2 items")).toBeVisible();
  await expect(row(loose)).toContainText(seeds);

  await selectAll.check();
  await move.click();
  await page.getByRole("menuitem", { name: "No location" }).click();
  await expect(row(packed)).not.toContainText(drawer);
  await expect(row(packed)).toContainText(seeds);

  await selectAll.check();
  await categorise.click();
  await page.getByRole("menuitem", { name: "No category" }).click();
  await expect(row(packed)).not.toContainText(seeds);
});

test("decision 8: mark Swatch made on the Beads of the selected Items", async ({ page }) => {
  await signUp(page);
  const id = uid();
  const { beadId } = await seedBeadWithStock(page, id, { quantity: "2" });
  await createdId(page, "/items/new", { intent: "create", name: `Thread ${id}`, unit: "g" });
  await page.goto("/", { waitUntil: "networkidle" });

  const bar = page.getByRole("region", { name: "Bulk actions" });
  const selectAll = bar.getByRole("checkbox", { name: "Select all shown" });
  // "Mark swatch made" sits in the bar's "More actions" menu.
  const mark = async () => {
    await bar.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Mark swatch made" }).click();
  };

  await selectAll.check();
  await mark();
  await expect(page.getByText("Marked “Swatch made” on 1 bead")).toBeVisible();
  await expect(page.getByText("Skipped, no catalog bead: 1")).toBeVisible();
  await expect(bar.getByText("selected")).toHaveCount(0);

  await selectAll.check();
  await mark();
  await expect(page.getByText("Skipped, no catalog bead: 1 · Skipped, swatch already made: 1")).toBeVisible();

  await page.goto(`/catalog/${beadId}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("checkbox", { name: "Swatch made" })).toBeChecked();
});

test("decision 8: only shown Items stay selected when the filter narrows", async ({ page }) => {
  const { first, second, bar, selectAll, item } = await twoItems(page);
  await selectAll.check();
  await expect(bar.getByText("2 selected")).toBeVisible();

  const search = page.getByPlaceholder("Search name, code, color…");
  await search.fill(first);
  await expect(item(second)).toHaveCount(0);
  await expect(bar.getByText("1 selected")).toBeVisible();

  // What was filtered out does not come back selected.
  await search.fill("");
  await expect(item(second)).toBeVisible();
  await expect(bar.getByText("1 selected")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("decision 53: the Actions menu moves focus with its two levels", async ({ page }) => {
    const { bar, selectAll } = await twoItems(page);
    await selectAll.check();
    await bar.getByRole("button", { name: /^Actions/ }).press("Enter");

    for (const [label, none] of [
      ["Move to location", "No location"],
      ["Set category", "No category"],
    ]) {
      // One row of this name at a time: the one that opens the list, then the one that goes back.
      const row = page.getByRole("menuitem", { name: label });
      await row.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menuitem", { name: none })).toBeVisible();
      await expect(row).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("menuitem", { name: none })).toHaveCount(0);
      await expect(row).toBeFocused();
    }
  });
});
