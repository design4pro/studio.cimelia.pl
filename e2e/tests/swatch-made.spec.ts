import { expect, test } from "@playwright/test";
import { choose, createdId, signUp, uid } from "./helpers";

test("decision U2: tick Swatch made on a Bead, filter the catalog by it, and clear it", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  const tested = `Beaded ${tag}`;
  const untested = `Fresh ${tag}`;
  const testedId = await createdId(page, "/catalog/new", { intent: "create", name: tested, unit: "g" });
  await createdId(page, "/catalog/new", { intent: "create", name: untested, unit: "g" });

  const checkbox = page.getByRole("checkbox", { name: "Swatch made" });
  const marked = page.getByText(/^Marked /);
  const open = async () => {
    await page.goto(`/catalog/${testedId}`, { waitUntil: "networkidle" });
    await expect(checkbox).toBeVisible();
  };

  await open();
  await expect(checkbox).not.toBeChecked();
  await expect(marked).toHaveCount(0);
  await checkbox.click();
  // The date comes from the server, so it shows only once the save is stored.
  await expect(marked).toBeVisible();
  await open();
  await expect(checkbox).toBeChecked();
  await expect(marked).toBeVisible();

  const bead = (name: string) => page.getByRole("link", { name }).first();
  const filter = (option: RegExp) => choose(page, "Swatch made", option);
  await page.goto("/catalog");
  await filter(/^Swatch made$/);
  await expect(bead(untested)).toHaveCount(0);
  await expect(bead(tested)).toBeVisible();
  await filter(/^Swatch not made$/);
  await expect(bead(tested)).toHaveCount(0);
  await expect(bead(untested)).toBeVisible();
  await filter(/^Swatch made: any$/);
  await expect(bead(tested)).toBeVisible();
  await expect(bead(untested)).toBeVisible();

  await open();
  await checkbox.click();
  await expect(checkbox).not.toBeChecked();
  await expect(marked).toHaveCount(0);
  await open();
  await expect(checkbox).not.toBeChecked();
  await page.goto("/catalog?swatchMade=yes");
  await expect(page.getByText("No beads match these filters.")).toBeVisible();
});
