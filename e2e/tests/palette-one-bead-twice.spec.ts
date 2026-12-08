// One Bead in two Palette entries (spec #105, ticket #106): the editor lists both, compares the stock with the need of
// both, and keeps both through an edit. What the numbers are is proved in test/beading-stats.test.ts.
import { expect, type Page, test } from "@playwright/test";
import { createdId, seedBeadWithStock, signUp, uid } from "./helpers";

/** A 20 × 20 loom with the Bead `beadId` in entries A and B, 200 cells (2 g) each. */
async function seedDesign(page: Page, name: string, beadId: string): Promise<string> {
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
  const palette = ["A", "B"].map((symbol) => ({ kind: "bead", beadId, symbol }));
  const grid = "0".repeat(200) + "1".repeat(200);
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 20, rows: 20, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

/** The symbols of the saved Palette, in its order. */
async function savedSymbols(page: Page, id: string) {
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as { palette: { symbol: string }[] };
  return file.palette.map((p) => p.symbol);
}

test("spec #105: the editor shows one Bead in two Palette entries, short for both, and an edit keeps both", async ({ page }) => {
  const duplicateKeys: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("same key")) duplicateKeys.push(message.text());
  });

  await signUp(page);
  const tag = uid();
  // 3 g covers one entry's 2 g, not the 4 g of both.
  const { beadId, bead } = await seedBeadWithStock(page, tag, { quantity: "3" });
  const id = await seedDesign(page, `Twice ${tag}`, beadId);

  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  const rows = page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) await expect(row).toContainText("Short");

  // The colour picker of the gradient lists both entries.
  await page.getByRole("radio", { name: "Gradient" }).click();
  await page.getByRole("button", { name: /^Second colour/ }).click();
  await expect(page.getByRole("radiogroup", { name: "Second colour" }).getByRole("radio")).toHaveCount(2);
  await page.keyboard.press("Escape");

  await page
    .getByRole("button", { name: `Options for ${bead}` })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect.poll(() => savedSymbols(page, id), { timeout: 20_000 }).toEqual(["B", "A"]);

  expect(duplicateKeys).toEqual([]);
});
