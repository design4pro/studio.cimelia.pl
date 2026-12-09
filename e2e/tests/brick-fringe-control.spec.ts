import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// The Fringe length control (ticket #148, spec #137, ADR 0010): a brick design gets its Fringe from More actions >
// "Fringe length" (the rows at the bottom, one strand per column), the strands are painted like any cells, and the word
// chart reads them as strands with identical neighbours merged. The service, reducer and size rules are proved in the unit
// and D1 tests; this checks what only a browser shows: the menu item, the field's height, painting, the saved result.

async function openDesign(page: Page, id: string) {
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible({ timeout: 5000 });
  }).toPass();
}

async function openMoreItem(page: Page, name: string) {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

/** The word chart opens from the bar, or from the More menu on a narrow screen; returns its text, one string per line. */
async function wordChartLines(page: Page): Promise<string[]> {
  const button = page.getByRole("button", { name: "Word chart", exact: true });
  if (await button.isVisible()) await button.click();
  else await openMoreItem(page, "Word chart");
  const dialog = page.getByRole("dialog", { name: "Word chart" });
  await expect(dialog).toBeVisible();
  const text = (await dialog.locator("pre").textContent()) ?? "";
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return text.split("\n");
}

test("a Fringe length is set on a brick design, strands are painted, the word chart merges them, and it survives a reload", async ({
  page,
}) => {
  await signUp(page);
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Fringe control ${uid()}`,
    stitch: "brick",
    bead: "cyl-11",
    cols: "4",
    rows: "3",
    wristCm: "16,5",
  });

  // One red palette entry, through the app's own save route (the grid stays empty).
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const seeded = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 4, rows: 3, grid: ".".repeat(12), mask: null, palette },
  });
  expect(seeded.status(), "seed the palette").toBe(200);
  await openDesign(page, id);
  await expect(page.getByText("4 × 3").first()).toBeVisible();

  // The control: a field of at least 44 px, a live result, and one apply. Opening the menu mounts its Print link, so React
  // Router fetches that route's manifest and re-renders the editor's route. The item is chosen after that, as a user who
  // reads the menu does: the dialog then has nothing else to re-render it, which is how a stale memo once kept it shut.
  const discovered = page.waitForResponse((r) => r.url().includes("/__manifest"));
  await page.getByRole("button", { name: "More actions" }).click();
  await discovered;
  await page.getByRole("menuitem", { name: "Fringe length" }).click();
  const dialog = page.getByRole("dialog", { name: "Fringe length" });
  await expect(dialog).toBeVisible();
  // Measured once the dialog has stopped zooming in (zoom-in-95): mid-animation a 44 px field reads about 42 px.
  type Running = { finished: Promise<unknown> };
  await dialog.evaluate((el) => Promise.allSettled(el.getAnimations().map((a: Running) => a.finished)));
  const field = dialog.getByLabel(/^Length in beads per strand/);
  expect((await field.boundingBox())!.height, "the Fringe length field is at least 44 px high").toBeGreaterThanOrEqual(44);
  for (const name of ["Make the Fringe shorter", "Make the Fringe longer"]) {
    expect((await dialog.getByRole("button", { name }).boundingBox())!.height, `${name} is at least 40 px high`).toBeGreaterThanOrEqual(40);
  }
  await field.fill("2");
  await expect(dialog.getByText("4 × 3 + 4 strands")).toBeVisible();
  await dialog.getByRole("button", { name: "Set length" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("4 × 3 + 4 strands").first()).toBeVisible();

  // The grid is now 4 × 5: the strands are cells 12-19, one column each, read top to bottom. Paint 12, 16, 17, 13, 14, 15
  // and 19 from the keyboard (the first arrow puts the cursor on cell 0, arrows step in the grid, Space paints).
  const grid = page.getByRole("region", { name: "Bead grid", exact: true });
  await grid.focus();
  await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key);
  };
  await press("Space", "ArrowDown", "Space", "ArrowRight", "Space", "ArrowUp", "Space", "ArrowRight", "Space");
  await press("ArrowRight", "Space", "ArrowDown", "Space");

  const expected = ["Strands 1–2 (↓): 2A", "Strand 3 (↓): 1A", "Strand 4 (↓): 2A"];
  expect(await wordChartLines(page)).toEqual(expect.arrayContaining(expected));
  // Near miss: Strands 1 and 2 are merged, not listed one by one.
  expect(await wordChartLines(page)).not.toContain("Strand 2 (↓): 2A");

  // Saved: after a reload the size, the Fringe length and the strands are the same.
  await expect(async () => {
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("4 × 3 + 4 strands").first()).toBeVisible({ timeout: 5_000 });
    expect(await wordChartLines(page)).toEqual(expect.arrayContaining(expected));
  }).toPass({ timeout: 30_000 });
});
