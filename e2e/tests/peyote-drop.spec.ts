import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// 2- and 3-drop peyote (spec #137, ticket #141): the Drop count is chosen on /designs/new (peyote only), the design is
// drawn in groups, painted, saved and read back. The geometry, the rules and the sizes are proved in the unit and D1
// tests; this checks what only a browser shows: the choice on the form (its size and when it is there), a design made
// through it, and that a painted bead is still where it was painted after a reload.

/** Open /designs/new and wait for the form to work (the dev server may reload once while it optimises dependencies). */
async function openNew(page: Page) {
  await expect(async () => {
    await page.goto("/designs/new", { waitUntil: "networkidle" });
    await expect(page.getByLabel("Name", { exact: true })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** The text of the Word chart dialog, which is the grid read bead by bead from the Start corner. */
async function wordChartText(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Word chart" }).click();
  const chart = page.getByRole("dialog").locator("pre");
  await expect(chart).toBeVisible();
  const text = (await chart.textContent()) ?? "";
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return text;
}

test("the Drop count choice is there for peyote and brick only, starts at 1 and is at least 44 px high", async ({ page }) => {
  await signUp(page);
  await openNew(page);

  const choice = page.getByRole("radiogroup", { name: "Drop count" });
  await expect(choice, "loom has no Drop count").toHaveCount(0);

  // Brick has it since #142 (brick-drop.spec.ts checks its own hint and size).
  await page.getByRole("radio", { name: /Brick stitch/ }).click();
  await expect(choice, "brick has a Drop count").toBeVisible();

  await page.getByRole("radio", { name: /Peyote stitch/ }).click();
  await expect(choice).toBeVisible();
  await expect(choice.getByRole("radio", { name: "1" })).toBeChecked();
  for (const drop of ["1", "2", "3"]) {
    const box = (await choice.getByRole("radio", { name: drop }).boundingBox())!;
    expect(box.height, `the ${drop} choice is at least 44 px high`).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole("radio", { name: /Loom/ }).click();
  await expect(choice, "the choice leaves with the stitch").toHaveCount(0);
});

test("a 2-drop peyote design is created, painted, reloaded and the bead is where it was painted", async ({ page }) => {
  await signUp(page);
  await openNew(page);

  await page.getByLabel("Name", { exact: true }).fill(`Drop ${uid()}`);
  await page.getByRole("radio", { name: /Peyote stitch/ }).click();
  await page.getByRole("radiogroup", { name: "Drop count" }).getByRole("radio", { name: "2" }).click();
  // By bead count: 7 columns is not a whole number of 2-bead groups, so the design is made 8 wide.
  await page.getByRole("tab", { name: "By bead count" }).click();
  await page.getByLabel("Columns", { exact: true }).fill("7");
  await page.getByLabel("Peyote rows", { exact: true }).fill("8");
  await expect(page.getByText("8 × 8 beads").first()).toBeVisible();
  await page.getByRole("button", { name: "Create design" }).click();
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop() ?? "";

  // The new design has no colour yet: give it one through the app's own save route, then open it again.
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 8, rows: 4, grid: ".".repeat(32), mask: null, palette },
  });
  expect(saved.status(), "save palette").toBe(200);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });

  const canvas = page.getByRole("img", { name: /Bead grid/ });
  await expect(canvas).toBeVisible();
  const empty = await wordChartText(page);

  // One click with the Pencil paints a cell; wait for the autosave to reach the server before the reload.
  const box = (await canvas.boundingBox())!;
  const autosaved = page.waitForResponse((r) => r.url().endsWith(`/designs/${id}/save`) && r.request().method() === "POST");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(canvas, "the click painted a cell").toHaveAccessibleDescription(/^1 bead /);
  expect((await autosaved).status()).toBe(200);
  const painted = await wordChartText(page);
  expect(painted, "painting changes the chart").not.toBe(empty);

  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("img", { name: /Bead grid/ })).toHaveAccessibleDescription(/^1 bead /);
  expect(await wordChartText(page), "the same bead, in the same place").toBe(painted);

  // The Drop count is part of the design: the resize dialog moves the left edge by 2 groups and the right by one.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Resize grid" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Left" }).click();
  await expect(dialog.getByText(/steps of 4/)).toBeVisible();
  await dialog.getByRole("radio", { name: "Right" }).click();
  await expect(dialog.getByText(/steps of 2/)).toBeVisible();
});

// Ticket #143 (story 8): the Drop count is read off the design card, the editor and the Print page cover. The text
// itself is proved in designer-drop-label.test.ts; this is where it is wired.
test("decision 8: a 2-drop design says so on its card, in the editor and on the Print page cover; a 1-drop one does not", async ({
  page,
}) => {
  await signUp(page);
  const make = async (name: string, drop: string) => {
    await openNew(page);
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("radio", { name: /Peyote stitch/ }).click();
    await page.getByRole("radiogroup", { name: "Drop count" }).getByRole("radio", { name: drop }).click();
    await page.getByRole("tab", { name: "By bead count" }).click();
    await page.getByLabel("Columns", { exact: true }).fill("8");
    await page.getByLabel("Peyote rows", { exact: true }).fill("8");
    await page.getByRole("button", { name: "Create design" }).click();
    await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
    return page.url().split("/").pop() ?? "";
  };
  const two = `Two ${uid()}`;
  const one = `One ${uid()}`;
  const twoId = await make(two, "2");
  await expect(page.getByText(/Peyote stitch, 2-drop/).first(), "the editor header").toBeVisible();
  const oneId = await make(one, "1");
  await expect(page.getByText(/Peyote stitch ·/).first()).toBeVisible();
  await expect(page.getByText(/-drop/)).toHaveCount(0);

  await page.goto("/designs", { waitUntil: "networkidle" });
  const cardOf = (name: string) => page.locator("[data-slot=card]").filter({ hasText: name });
  await expect(cardOf(two)).toContainText("Peyote stitch, 2-drop");
  await expect(cardOf(one)).toContainText("Peyote stitch");
  await expect(cardOf(one)).not.toContainText("-drop");

  await page.goto(`/designs/${twoId}/print`, { waitUntil: "networkidle" });
  await expect(page.locator("[data-slot=print-sheet]")).toContainText("Peyote stitch, 2-drop");
  await page.goto(`/designs/${oneId}/print`, { waitUntil: "networkidle" });
  await expect(page.locator("[data-slot=print-sheet]")).not.toContainText("-drop");
});
