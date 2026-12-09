import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// The current Stitch group in Bead Mode (ticket #144, spec #137, ADR 0010): on a 2- or 3-drop design the chart marks the
// beads picked up together with the current one, a Bead step still moves one bead, and a 1-drop design marks nothing.
// The group rule and the stepping are proved in the unit tests; this checks what only a browser shows: the mark is in the
// chart, it follows the current bead, and it is named in the chart's accessible label. The design is made through the
// app's own routes with the signed-in session.

/** A full peyote of `cols` × `rows` cells and the given Drop count (loom when `stitch` is loom), alternating Red and Blue. */
async function seed(page: Page, { stitch, drop, cols, rows }: { stitch: "peyote" | "loom"; drop: number; cols: number; rows: number }) {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Group ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(cols),
    rows: String(rows),
    wristCm: "16,5",
    ...(stitch === "peyote" ? { drop: String(drop) } : {}),
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const grid = Array.from({ length: cols * rows }, (_, i) => String(i % 2)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols, rows, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

/** Open the work page and confirm the default start. The dev server may reload once on a cold start. */
async function startBeading(page: Page, id: string) {
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
    await expect(
      page
        .getByText(/Line \d+ of \d+/)
        .or(dialog.getByText("Where do you start?"))
        .first(),
    ).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Start beading" }).click();
    await expect(dialog).toBeHidden();
  }
}

/** The dashed mark of the current Stitch group: its `data-stitch-group` holds the number of beads in it. */
const mark = (page: Page): Locator => page.locator("[data-stitch-group]");
/** Where the mark's outline is on the page, left edge. */
const markLeft = async (page: Page) => (await mark(page).locator("rect").last().boundingBox())?.x ?? Number.NaN;

const next = (page: Page) => page.getByRole("button", { name: "Next bead" }).click();

test("on a 2-drop peyote the chart marks the pair the current bead is in; a step moves one bead and the mark follows at the pair's end", async ({
  page,
}) => {
  await signUp(page);
  const id = await seed(page, { stitch: "peyote", drop: 2, cols: 6, rows: 4 });
  await startBeading(page, id);

  // 6 columns hold 3 Stitch groups (odd): the start is top-left and Line 1 reads the top row, left to right: 1-2, 3-4, 5-6.
  await expect(page.getByText("Line 1 of 7").first()).toBeVisible();
  await expect(page.getByText("Bead 1 of 6").first()).toBeVisible();
  await expect(mark(page)).toHaveAttribute("data-stitch-group", "2");
  await expect(page.getByRole("img", { name: /Chart, 6 by 4/ })).toHaveAccessibleName(/dashed outline/);
  const first = await markLeft(page);

  await next(page);
  await expect(page.getByText("Bead 2 of 6").first(), "one bead per step").toBeVisible();
  expect(await markLeft(page), "the second bead is in the same pair").toBeCloseTo(first, 0);

  await next(page);
  await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
  expect(await markLeft(page), "the third bead is in the next pair, which is to the right").toBeGreaterThan(first + 5);
  await expect(mark(page)).toHaveAttribute("data-stitch-group", "2");
});

test("on a 3-drop peyote the mark holds three beads", async ({ page }) => {
  await signUp(page);
  const id = await seed(page, { stitch: "peyote", drop: 3, cols: 6, rows: 4 });
  await startBeading(page, id);

  await expect(page.getByText("Bead 1 of 6").first()).toBeVisible();
  await expect(mark(page)).toHaveAttribute("data-stitch-group", "3");
  const first = await markLeft(page);
  await next(page);
  await next(page);
  await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
  expect(await markLeft(page), "the third bead is still in the first triple").toBeCloseTo(first, 0);
  await next(page);
  await expect(page.getByText("Bead 4 of 6").first()).toBeVisible();
  expect(await markLeft(page), "the fourth bead starts the next triple").toBeGreaterThan(first + 5);
});

test("a 1-drop peyote and a loom mark no group", async ({ page }) => {
  await signUp(page);
  const peyote = await seed(page, { stitch: "peyote", drop: 1, cols: 6, rows: 4 });
  await startBeading(page, peyote);
  await expect(page.getByText("Bead 1 of 6").first()).toBeVisible();
  await expect(mark(page)).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Chart, 6 by 4/ })).not.toHaveAccessibleName(/dashed outline/);

  const loom = await seed(page, { stitch: "loom", drop: 1, cols: 6, rows: 4 });
  await startBeading(page, loom);
  await expect(page.getByText(/Bead 1 of/).first()).toBeVisible();
  await expect(mark(page)).toHaveCount(0);
});
