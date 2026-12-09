import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Start method kept in Progress (ticket #146, spec #137, ADR 0010): Bead Mode's setup dialog offers it beside the Start
// corner, it is saved with Progress and survives a reload, a later change warns and resets, and the Print page reads it.
// The design is made through the app's own routes with the signed-in session.

/** A peyote 6 × 4 whose cells alternate Red (A) and Blue (B): 8 chart rows, so 7 Lines as "Rows 1–2" and 8 as a starter strip. */
async function seedPeyote(page: Page): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Start method ${uid()}`,
    stitch: "peyote",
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

/** The tracker save the page sends after a change (1.5 s after the last step, at once on the first open's touch). */
const trackerSaved = (page: Page) =>
  page.waitForResponse((r) => r.url().includes("/tracker") && r.request().method() === "POST" && r.ok(), { timeout: 15_000 });

/** Open the work page; the first open shows the setup dialog. The dev server may reload once on a cold start. */
async function openWork(page: Page, id: string, { setup }: { setup: boolean }) {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
    if (setup) await expect(dialog.getByText("Where do you start?")).toBeVisible({ timeout: 3_000 });
    else await expect(page.getByText(/Line \d+ of \d+/).first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return dialog;
}

test("a starter strip chosen in Bead Mode is kept after a reload, and the Print page reads Row 1 and Row 2", async ({ page }) => {
  await signUp(page);
  const id = await seedPeyote(page);
  const setup = await openWork(page, id, { setup: true });

  // Today's start is selected first; the strip is a second choice beside the Start corner.
  await expect(setup.getByRole("radio", { name: "Rows 1–2" })).toBeChecked();
  await setup.getByRole("radio", { name: "Starter strip" }).click();
  await expect(setup.getByRole("radio", { name: "Starter strip" })).toBeChecked();
  await expect(setup.getByText("Row 1 is one line. Row 2 comes back the other way as its own line.")).toBeVisible();
  const saving = trackerSaved(page);
  await setup.getByRole("button", { name: "Start beading" }).click();
  await expect(setup).toBeHidden();
  // 4 rows of peyote are 8 chart rows: the strip reads them as 8 Lines, "Rows 1–2" as 7.
  await expect(page.getByText("Line 1 of 8").first()).toBeVisible();
  await saving;

  expect(((await (await page.request.get(`/designs/${id}/tracker`)).json()) as { progress: { method?: string } }).progress.method).toBe(
    "starter-strip",
  );

  // Reload: no setup dialog, still 8 Lines, and the dialog opened again has the strip chosen.
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Line 1 of 8").first()).toBeVisible();
  await page.getByRole("button", { name: /^Start corner/ }).click();
  await expect(page.getByRole("radio", { name: "Starter strip" })).toBeChecked();
  await page.keyboard.press("Escape");

  // The Print page reads the saved method: Row 1 and Row 2 are lines of their own, and there is no "Rows 1–2".
  await page.goto(`/designs/${id}/print`, { waitUntil: "networkidle" });
  const words = page.getByRole("region", { name: "Word chart" });
  await expect(words.getByRole("listitem")).toHaveCount(8);
  await expect(words.getByRole("listitem").nth(0)).toContainText("Row 1");
  await expect(words.getByRole("listitem").nth(1)).toContainText("Row 2");
  await expect(words.getByText("Rows 1–2")).toHaveCount(0);
});

test("changing the Start method later warns, resets the place and Done lines, and reads today's start again", async ({ page }) => {
  await signUp(page);
  const id = await seedPeyote(page);
  const setup = await openWork(page, id, { setup: true });
  await setup.getByRole("button", { name: "Start beading" }).click();
  await expect(setup).toBeHidden();
  await expect(page.getByText("Line 1 of 7").first()).toBeVisible();

  // A step and a Done line, so there is Progress to lose.
  await page.getByRole("button", { name: "Line done" }).click();
  await page.getByRole("button", { name: "Next line" }).click();
  await expect(page.getByText("Line 2 of 7").first()).toBeVisible();

  await page.getByRole("button", { name: /^Start corner/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("This starts the design again")).toHaveCount(0);
  await dialog.getByRole("radio", { name: "Starter strip" }).click();
  await expect(dialog.getByText("This starts the design again")).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Change and reset" });
  await expect(confirm).toBeVisible();
  const saving = trackerSaved(page);
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Line 1 of 8").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Line done" })).toHaveAttribute("aria-pressed", "false");
  await saving;

  // Back to Rows 1–2 from the start of the strip: nothing to lose, so no warning and a plain "Change start".
  await page.getByRole("button", { name: /^Start corner/ }).click();
  await page.getByRole("dialog").getByRole("radio", { name: "Rows 1–2" }).click();
  await expect(page.getByRole("dialog").getByText("This starts the design again")).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Change start" }).click();
  await expect(page.getByText("Line 1 of 7").first()).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("the Start method choices in the setup dialog are at least 44 px high", async ({ page }) => {
    await signUp(page);
    const id = await seedPeyote(page);
    const setup = await openWork(page, id, { setup: true });

    for (const name of ["Rows 1–2", "Starter strip"]) {
      const choice = setup.getByRole("radio", { name });
      await expect.poll(async () => (await choice.boundingBox())?.height, { message: name }).toBeGreaterThanOrEqual(44);
    }
  });
});
