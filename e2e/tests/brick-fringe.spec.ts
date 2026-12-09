import { expect, type Locator, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// Brick Fringe read as Fringe strands (ticket #147, spec #137, claim D14). A brick Design with Fringe comes from an imported
// version 2 Design file (the editor control is ticket #148): its last rows are one strand under each bead of the body's bottom
// row, one Line each after the body, and the word chart merges strands with identical beads ("Strands 1–3").

/** A 4 × 5 brick file with 2 Fringe rows: a 3-row body, then strands A A A B read top to bottom (two beads each). */
const fringeFile = (name: string) => ({
  format: "cimelia-design",
  version: 2,
  name,
  stitch: "brick",
  bead: "round-11",
  cols: 4,
  rows: 5,
  drop: 1,
  fringeRows: 2,
  grid: "010101010101" + "0001" + "0001",
  mask: null,
  palette: [
    { kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" },
    { kind: "custom", symbol: "B", hex: "#2980b9", label: "Blue" },
  ],
  wrist: 16.5,
  ease: 1.5,
  clasp: 12,
  cord: null,
  collection: null,
});

async function importFringe(page: Page): Promise<string> {
  await page.goto("/designs", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Import design file" })).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({
    name: "fringe.cimelia.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(fringeFile(`Fringe ${uid()}`))),
  });
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  return /\/designs\/([0-9a-f-]{36})$/.exec(page.url())![1];
}

/** The word chart opens from the bar, or from the More menu on a narrow screen. */
async function openWordChart(page: Page): Promise<Locator> {
  const button = page.getByRole("button", { name: "Word chart", exact: true });
  // `isVisible` does not wait: right after the import changes the URL the editor may not be drawn yet, and on a wide screen
  // the More menu has no Word chart item. So the bar is waited for first (Undo is in it at every width).
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(async () => {
    if (await button.isVisible()) await button.click();
    else {
      await page.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Word chart" }).click({ timeout: 3_000 });
    }
    await expect(page.getByRole("dialog", { name: "Word chart" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  return page.getByRole("dialog", { name: "Word chart" });
}

test("an imported brick file with Fringe: the word chart merges identical strands, and the Print page and Bead Mode read them as Lines", async ({
  page,
}) => {
  await signUp(page);
  const id = await importFringe(page);

  // The editor's word chart: three body rows, then the strands from the left, identical neighbours merged (text only).
  const dialog = await openWordChart(page);
  await expect
    .poll(async () => ((await dialog.locator("pre").textContent()) ?? "").split("\n"))
    .toEqual(expect.arrayContaining(["Strands 1–3 (↓): 2A", "Strand 4 (↓): 2B"]));
  expect(((await dialog.locator("pre").textContent()) ?? "").split("\n")).not.toContain("Strand 2 (↓): 2A");
  await page.keyboard.press("Escape");

  // The Print page: the same merged lines after the three body rows.
  await page.goto(`/designs/${id}/print`, { waitUntil: "networkidle" });
  const words = page.getByRole("region", { name: "Word chart" });
  await expect(words.getByRole("listitem")).toHaveCount(5);
  await expect(words.getByRole("listitem").nth(3)).toContainText("Strands 1–3");
  await expect(words.getByRole("listitem").nth(3)).toContainText("2A");
  await expect(words.getByRole("listitem").nth(4)).toContainText("Strand 4");
  await expect(words.getByRole("listitem").nth(4)).toContainText("2B");

  // Bead Mode: one Line per strand (3 body rows + 4 strands), so "Line 4 of 7" is Strand 1.
  await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
  const setup = page.getByRole("dialog");
  if (await setup.getByRole("button", { name: "Start beading" }).isVisible())
    await setup.getByRole("button", { name: "Start beading" }).click();
  await expect(page.getByText("Line 1 of 7").first()).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next line" }).click();
  await expect(page.getByText("Line 4 of 7").first()).toBeVisible();
  await expect(page.getByText("Strand 1", { exact: true }).first()).toBeVisible();
});
