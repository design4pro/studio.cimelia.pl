import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Loom Warps on the Design thumbnail (spec #153, ticket #154): in the settings dialog of a loom Design, turn Warps on and
// pick a Warp colour; after a reload the design card's SVG has the `data-warp` markers. The count, the colour and the
// drawing order are proved in test/design-warps.test.ts; this checks what only a browser shows: the dialog's controls
// and their field names, and the saved settings coming back. The Cone ending (ticket #155) extends this test.

/** The design card on /designs that holds the named design's link. */
const cardOf = (page: Page, name: string) =>
  page.locator("[data-slot=card]").filter({ has: page.getByRole("link", { name, exact: true }) });

/** Open /designs and wait for the card (the dev server may reload once while it optimises dependencies). */
async function openList(page: Page, name: string) {
  await expect(async () => {
    await page.goto("/designs", { waitUntil: "networkidle" });
    await expect(cardOf(page, name)).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

test("turn Warps on in a loom Design's settings, save, reload: the card draws column count + 1 Warps in the Warp colour", async ({
  page,
}) => {
  await signUp(page);
  const name = `Warps ${uid()}`;
  const id = await createdId(page, "/designs/new", { intent: "create", name, stitch: "loom", bead: "round-11", cols: "4", rows: "6" });

  await openList(page, name);
  await expect(cardOf(page, name).locator("[data-warp]"), "off by default").toHaveCount(0);

  // The editor: the design's name in the top bar opens the settings dialog.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("button", { name: new RegExp(name) }).click();
  const dialog = page.getByRole("dialog", { name: "Design settings" });
  await expect(dialog.getByRole("checkbox", { name: "Show warps" })).not.toBeChecked();
  // The colour's swatch (a colour picker) has the same name as its text field, so the field is found by its id.
  await expect(dialog.locator("#settings-warp-hex")).toHaveValue("");

  await dialog.getByRole("checkbox", { name: "Show warps" }).click();
  await dialog.locator("#settings-warp-hex").fill("#c0392b");
  const saved = page.waitForResponse((r) => r.url().includes(`/designs/${id}`) && r.request().method() === "POST");
  await dialog.getByRole("button", { name: "Save" }).click();
  expect((await saved).status()).toBe(200);

  await openList(page, name);
  const warps = cardOf(page, name).locator("svg [data-warp]");
  await expect(warps).toHaveCount(5); // 4 columns + 1
  await expect(cardOf(page, name).locator('svg [data-warp="edge"]')).toHaveCount(2);
  await expect(cardOf(page, name).locator('svg [data-warp="inner"]')).toHaveCount(3);
  await expect(warps.first()).toHaveAttribute("stroke", "#c0392b");

  // The dialog opens with what was saved.
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: new RegExp(name) }).click();
  const again = page.getByRole("dialog", { name: "Design settings" });
  await expect(again.getByRole("checkbox", { name: "Show warps" })).toBeChecked();
  await expect(again.locator("#settings-warp-hex")).toHaveValue("#c0392b");
});
