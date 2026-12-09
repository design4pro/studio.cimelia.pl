import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Start method in the word chart dialog (ticket #145, spec #137, claim D13): the editor's word chart offers peyote
// "Rows 1–2" or a starter strip, brick a ladder or a two-row start, beside "Start from"; today's start is the default.
// The method is not saved (Progress keeps it in #146). The design is made through the app's own routes.

type Stitch = "loom" | "peyote" | "brick";

/** A 6 × 4 design whose cells alternate Red (A) and Blue (B) by index, so a Line's runs show its pick-up order. */
async function seedDesign(page: Page, stitch: Stitch): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Start method ${uid()}`,
    stitch,
    bead: "round-11",
    cols: "6",
    rows: "4",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const grid = Array.from({ length: 24 }, (_, i) => String(i % 2)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 6, rows: 4, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

async function openDesign(page: Page, id: string) {
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible({ timeout: 5000 });
  }).toPass();
}

/** The word chart opens from the bar, or from the More menu on a narrow screen. */
async function openWordChart(page: Page): Promise<Locator> {
  const button = page.getByRole("button", { name: "Word chart", exact: true });
  if (await button.isVisible()) {
    await button.click();
  } else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Word chart" }).click();
  }
  const dialog = page.getByRole("dialog", { name: "Word chart" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The copied text, one string per line. */
const chartLines = async (dialog: Locator) => ((await dialog.locator("pre").textContent()) ?? "").split("\n");

test.describe("Start method in the word chart", () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
  });

  test("peyote: Rows 1–2 is selected first; the starter strip reads Row 1 and Row 2 as their own lines; Rows 1–2 brings the pair back", async ({
    page,
  }) => {
    await openDesign(page, await seedDesign(page, "peyote"));
    const dialog = await openWordChart(page);

    await expect(dialog.getByRole("radio", { name: "Rows 1–2" })).toBeChecked();
    await expect(dialog.getByText("You pick up rows 1 and 2 together, in one pass.")).toBeVisible();
    await expect.poll(() => chartLines(dialog)).toContain("Rows 1–2 (→): 1A, 1B, 1A, 1B, 1A, 1B");

    await dialog.getByRole("radio", { name: "Starter strip" }).click();
    await expect(dialog.getByRole("radio", { name: "Starter strip" })).toBeChecked();
    await expect(dialog.getByText("Row 1 is one line. Row 2 comes back the other way as its own line.")).toBeVisible();
    await expect.poll(() => chartLines(dialog)).toEqual(expect.arrayContaining(["Row 1 (→): 3B", "Row 2 (←): 3A"]));
    expect(await chartLines(dialog)).not.toContain("Rows 1–2 (→): 1A, 1B, 1A, 1B, 1A, 1B");

    await dialog.getByRole("radio", { name: "Rows 1–2" }).click();
    await expect.poll(() => chartLines(dialog)).toContain("Rows 1–2 (→): 1A, 1B, 1A, 1B, 1A, 1B");
  });

  test("the Start method choice sits with Start from: picking a corner keeps the method, and the starter strip follows the corner", async ({
    page,
  }) => {
    await openDesign(page, await seedDesign(page, "peyote"));
    const dialog = await openWordChart(page);

    await dialog.getByRole("radio", { name: "Starter strip" }).click();
    await dialog.getByRole("radio", { name: "Top right" }).click();
    await expect(dialog.getByRole("radio", { name: "Starter strip" })).toBeChecked();
    // Top right on 6 columns: Row 1 is the even columns from the right (row 0: A A A), Row 2 the odd ones going back.
    await expect.poll(() => chartLines(dialog)).toEqual(expect.arrayContaining(["Row 1 (←): 3A", "Row 2 (→): 3B"]));
  });

  test("brick: the ladder is selected first; the two-row start reads Rows 1–2 as one line", async ({ page }) => {
    await openDesign(page, await seedDesign(page, "brick"));
    const dialog = await openWordChart(page);

    await expect(dialog.getByRole("radio", { name: "Ladder" })).toBeChecked();
    await expect
      .poll(() => chartLines(dialog))
      .toEqual(expect.arrayContaining(["Row 1 (→): 1A, 1B, 1A, 1B, 1A, 1B", "Row 2 (←): 1B, 1A, 1B, 1A, 1B, 1A"]));

    await dialog.getByRole("radio", { name: "Two-row start" }).click();
    await expect(dialog.getByRole("radio", { name: "Two-row start" })).toBeChecked();
    // Grid rows 3 and 2, column by column: A A, B B, A A, B B, A A, B B.
    await expect
      .poll(() => chartLines(dialog))
      .toEqual(expect.arrayContaining(["Rows 1–2 (→): 2A, 2B, 2A, 2B, 2A, 2B", "Row 3 (←): 1B, 1A, 1B, 1A, 1B, 1A"]));
  });

  test("loom has no Start method to choose", async ({ page }) => {
    await openDesign(page, await seedDesign(page, "loom"));
    const dialog = await openWordChart(page);

    await expect(dialog.getByRole("radio", { name: "Top left" })).toBeVisible(); // Start from is there, the method is not
    await expect(dialog.getByText("Start method", { exact: true })).toHaveCount(0);
  });
});

test.describe("Start method in the word chart on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("the Start method choices are at least 44 px high", async ({ page }) => {
    await signUp(page);
    await openDesign(page, await seedDesign(page, "peyote"));
    const dialog = await openWordChart(page);

    for (const name of ["Rows 1–2", "Starter strip"]) {
      const choice = dialog.getByRole("radio", { name });
      await expect.poll(async () => (await choice.boundingBox())?.height, { message: name }).toBeGreaterThanOrEqual(44);
    }
  });
});
