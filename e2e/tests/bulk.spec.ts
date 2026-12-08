import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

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
