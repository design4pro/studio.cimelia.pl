import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// 2- and 3-drop brick (spec #137, ticket #142): the Drop count is chosen on /designs/new for brick too, the design is
// drawn in Stitch groups and resized in steps that keep the stagger. The geometry, the rules and the sizes are proved
// in the unit and D1 tests; this checks what only a browser shows: the choice on the form, the resize dialog's steps
// and hints, and that a painted bead keeps its row (the stagger) after a resize and a reload.

/** Open /designs/new and wait for the form to work (the dev server may reload once while it optimises dependencies). */
async function openNew(page: Page) {
  await expect(async () => {
    await page.goto("/designs/new", { waitUntil: "networkidle" });
    await expect(page.getByLabel("Name", { exact: true })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

async function openDesign(page: Page, id: string) {
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible({ timeout: 5000 });
  }).toPass();
}

/** The word chart opens from the bar, or from the More menu on a narrow screen; returns its text, one string per line. */
async function wordChartLines(page: Page): Promise<string[]> {
  const button = page.getByRole("button", { name: "Word chart", exact: true });
  if (await button.isVisible()) {
    await button.click();
  } else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Word chart" }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Word chart" });
  await expect(dialog).toBeVisible();
  const text = (await dialog.locator("pre").textContent()) ?? "";
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return text.split("\n");
}

async function openResize(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Resize grid" }).click();
  const dialog = page.getByRole("dialog", { name: "Resize grid" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Pick an edge, add or remove, and type the count; the dialog shows the new size or the reason it can't be done. */
async function setResize(dialog: Locator, edge: "Top" | "Bottom" | "Left" | "Right", change: "Add" | "Remove", count: string) {
  await dialog.getByRole("radio", { name: edge }).click();
  await dialog.getByRole("radio", { name: change }).click();
  const input = dialog.getByRole("textbox").first();
  await input.fill(count);
}

test("the Drop count choice shows for brick with its own hint, starts at 1 and is at least 44 px high", async ({ page }) => {
  await signUp(page);
  await openNew(page);

  const choice = page.getByRole("radiogroup", { name: "Drop count" });
  await page.getByRole("radio", { name: /Brick stitch/ }).click();
  await expect(choice).toBeVisible();
  await expect(choice.getByRole("radio", { name: "1" })).toBeChecked();
  await expect(page.getByText("1 is ordinary brick stitch.")).toBeVisible();
  for (const drop of ["1", "2", "3"]) {
    const box = (await choice.getByRole("radio", { name: drop }).boundingBox())!;
    expect(box.height, `the ${drop} choice is at least 44 px high`).toBeGreaterThanOrEqual(44);
  }
});

test("a 3-drop brick design is created with whole Stitch groups, resized in steps that keep the stagger, and the bead keeps its row", async ({
  page,
}) => {
  await signUp(page);
  await openNew(page);

  await page.getByLabel("Name", { exact: true }).fill(`Brick drop ${uid()}`);
  await page.getByRole("radio", { name: /Brick stitch/ }).click();
  await page.getByRole("radiogroup", { name: "Drop count" }).getByRole("radio", { name: "3" }).click();
  // By bead count: 10 columns is not a whole number of 3-bead groups, so the design is made 9 wide.
  await page.getByRole("tab", { name: "By bead count" }).click();
  await page.getByLabel("Columns", { exact: true }).fill("10");
  await page.getByLabel("Rows", { exact: true }).fill("4");
  await expect(page.getByText("9 × 4 beads").first()).toBeVisible();
  await page.getByRole("button", { name: "Create design" }).click();
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop() ?? "";

  // One red bead in grid row 1, column 1 (cell 10), given through the app's own save route.
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const grid = `${".".repeat(10)}0${".".repeat(25)}`;
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 9, rows: 4, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  await openDesign(page, id);

  // From the bottom-left corner, Row 1 is grid row 3, so the bead (grid row 1) is in Row 3, after one empty bead.
  expect(await wordChartLines(page)).toContain("Row 3 (→): 1_, 1A, 7_");

  // The left edge moves in steps of 3 (the Drop count), the top edge in pairs of rows.
  let dialog = await openResize(page);
  await setResize(dialog, "Left", "Add", "1");
  await expect(dialog.getByText(/in steps of 3/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Resize" })).toBeDisabled();
  await setResize(dialog, "Top", "Add", "1");
  await expect(dialog.getByText(/in pairs/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Resize" })).toBeDisabled();

  await setResize(dialog, "Top", "Add", "2");
  await expect(dialog.getByText("9 × 4")).toBeVisible();
  await expect(dialog.getByText("9 × 6")).toBeVisible();
  await dialog.getByRole("button", { name: "Resize" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Two rows on top (one row was refused above, as it would shift every row by half a Stitch group): the bead is still
  // in Row 3, counted from the bottom. The drawn stagger itself is proved by the geometry tests.
  expect(await wordChartLines(page)).toContain("Row 3 (→): 1_, 1A, 7_");

  dialog = await openResize(page);
  await setResize(dialog, "Left", "Add", "3");
  await expect(dialog.getByText("9 × 6")).toBeVisible();
  await expect(dialog.getByText("12 × 6")).toBeVisible();
  await dialog.getByRole("button", { name: "Resize" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Three more columns on the left: the same bead, three beads further from the left edge, in the same row.
  expect(await wordChartLines(page)).toContain("Row 3 (→): 4_, 1A, 7_");

  // The size and the bead are saved: reload and read the chart again.
  await expect(async () => {
    await page.reload({ waitUntil: "networkidle" });
    expect(await wordChartLines(page)).toContain("Row 3 (→): 4_, 1A, 7_");
  }).toPass({ timeout: 20_000 });
});

test("the resize dialog explains the step of a 2-drop brick: left and right 2, top in pairs of rows", async ({ page }) => {
  await signUp(page);
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Brick 2-drop ${uid()}`,
    stitch: "brick",
    bead: "cyl-11",
    drop: "2",
    cols: "6",
    rows: "4",
    wristCm: "16,5",
  });
  await openDesign(page, id);

  const dialog = await openResize(page);
  await dialog.getByRole("radio", { name: "Right" }).click();
  await expect(dialog.getByText(/in steps of 2/)).toBeVisible();
  await dialog.getByRole("radio", { name: "Left" }).click();
  await expect(dialog.getByText(/in steps of 2/)).toBeVisible();
  await dialog.getByRole("radio", { name: "Top" }).click();
  await expect(dialog.getByText("add or remove rows in pairs so the pattern doesn't shift by half a Stitch group.")).toBeVisible();
  await dialog.getByRole("radio", { name: "Bottom" }).click();
  await expect(dialog.getByText(/in steps of|in pairs/)).toHaveCount(0);
});
