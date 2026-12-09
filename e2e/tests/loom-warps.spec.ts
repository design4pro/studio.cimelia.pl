import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Loom Warps on the Design thumbnail (spec #153, ticket #154): in the settings dialog of a loom Design, turn Warps on and
// pick a Warp colour; after a reload the design card's SVG has the `data-warp` markers. The count, the colour and the
// drawing order are proved in test/design-warps.test.ts; this checks what only a browser shows: the dialog's controls
// and their field names, and the saved settings coming back. The Cone ending (ticket #155) has its own test below.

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

test("choose Cone in a loom Design's settings, save, reload: the card draws a cone at both ends, with Warps on and off", async ({
  page,
}) => {
  await signUp(page);
  const name = `Cone ${uid()}`;
  const id = await createdId(page, "/designs/new", { intent: "create", name, stitch: "loom", bead: "round-11", cols: "4", rows: "6" });

  await openList(page, name);
  await expect(cardOf(page, name).locator("[data-ending]"), "Square by default").toHaveCount(0);

  const openSettings = async () => {
    await expect(async () => {
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("button", { name: new RegExp(name) }).click();
    return page.getByRole("dialog", { name: "Design settings" });
  };
  const save = async (dialog: Locator) => {
    const saved = page.waitForResponse((r) => r.url().includes(`/designs/${id}`) && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Save" }).click();
    expect((await saved).status()).toBe(200);
  };

  // Cone, Warps off: the Ending select posts a value even when nothing else changes.
  const dialog = await openSettings();
  const ending = dialog.getByRole("combobox", { name: "Ending" });
  await expect(ending).toHaveText("Square");
  await ending.click();
  await page.getByRole("option", { name: "Cone" }).click();
  await dialog.locator("#settings-warp-hex").fill("#c0392b");
  await save(dialog);

  await openList(page, name);
  const card = cardOf(page, name);
  await expect(card.locator("svg [data-ending=cone]")).toHaveCount(2);
  await expect(card.locator("svg [data-warp]"), "Warps stay off").toHaveCount(0);
  await expect(card.locator("svg [data-ending=cone] line").first()).toHaveAttribute("stroke", "#c0392b");

  // The dialog opens with Cone; Warps on keeps the cone and draws the Warps across the band.
  const again = await openSettings();
  await expect(again.getByRole("combobox", { name: "Ending" })).toHaveText("Cone");
  await again.getByRole("checkbox", { name: "Show warps" }).click();
  await save(again);

  await openList(page, name);
  await expect(cardOf(page, name).locator("svg [data-ending=cone]")).toHaveCount(2);
  await expect(cardOf(page, name).locator("svg [data-warp]")).toHaveCount(5);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  // Polled: a dialog is measured smaller while it still zooms in.
  const box = (target: Locator, side: "width" | "height") =>
    expect.poll(async () => (await target.boundingBox())?.[side], { message: `${side} of ${target}` }).toBeGreaterThanOrEqual(44);

  test("the three Warp controls have a 44 px hit area on touch, and the label's edge toggles Show warps", async ({ page }) => {
    await signUp(page);
    const name = `Warps touch ${uid()}`;
    const id = await createdId(page, "/designs/new", { intent: "create", name, stitch: "loom", bead: "round-11", cols: "4", rows: "6" });
    await expect(async () => {
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const dialog = page.getByRole("dialog", { name: "Design settings" });

    // The checkbox row, and the label that toggles the checkbox (the box itself stays 16 px; its hit area is a pseudo-element).
    const show = dialog.getByRole("checkbox", { name: "Show warps" });
    const label = dialog.locator("label[for=settings-warp-shown]");
    await box(label, "height");
    await box(dialog.locator("[data-slot=field]:has(#settings-warp-shown)"), "height");
    // The swatch (a label around the colour picker) and the hex field.
    const swatch = dialog.locator("label:has(input[type=color])");
    await box(swatch, "width");
    await box(swatch, "height");
    await box(dialog.locator("#settings-warp-hex"), "height");
    // The Ending select (ticket #155).
    await box(dialog.getByRole("combobox", { name: "Ending" }), "height");

    // The bottom right corner of the 44 px label, far from the 16 px box, still toggles it.
    await expect(show).not.toBeChecked();
    const l = (await label.boundingBox())!;
    await label.tap({ position: { x: l.width - 4, y: l.height - 4 } });
    await expect(show).toBeChecked();
  });
});

test("story 14: the settings dialog of a peyote Design has no loom section, and a loom's has it", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  const ids = {
    peyote: await createdId(page, "/designs/new", {
      intent: "create",
      name: `Peyote ${tag}`,
      stitch: "peyote",
      bead: "round-11",
      cols: "4",
      rows: "6",
    }),
    loom: await createdId(page, "/designs/new", {
      intent: "create",
      name: `Loom ${tag}`,
      stitch: "loom",
      bead: "round-11",
      cols: "4",
      rows: "6",
    }),
  };
  for (const [stitch, id] of Object.entries(ids)) {
    const name = `${stitch === "loom" ? "Loom" : "Peyote"} ${tag}`;
    await expect(async () => {
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      await expect(page.getByRole("button", { name: new RegExp(name) })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole("button", { name: new RegExp(name) }).click();
    const dialog = page.getByRole("dialog", { name: "Design settings" });
    await expect(dialog.getByRole("textbox", { name: "Name" })).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: "Show warps" }), stitch).toHaveCount(stitch === "loom" ? 1 : 0);
    await expect(dialog.locator("#settings-warp-hex"), stitch).toHaveCount(stitch === "loom" ? 1 : 0);
    await expect(dialog.getByRole("group", { name: "Warps and ending" }), stitch).toHaveCount(stitch === "loom" ? 1 : 0);
    await expect(dialog.getByRole("combobox", { name: "Ending" }), stitch).toHaveCount(stitch === "loom" ? 1 : 0);
  }
});
