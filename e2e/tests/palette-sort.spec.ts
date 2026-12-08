import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Sort the Palette (ticket #79, spec #75): the Sort dialog, from the palette tools menu to the saved Design.

const COLS = 10;
const ROWS = 2;
/** The editor saves a moment after an edit. */
const SAVED = { timeout: 20_000 };

/** A 10 × 2 loom: Red (A) on 2 cells, Green (B) on 8, Blue (C) on 5. */
async function seedDesign(page: Page): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Sort ${uid()}`,
    stitch: "loom",
    bead: "round-11",
    cols: String(COLS),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#d0021b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2e7d32", label: "Green", symbol: "B" },
    { kind: "custom", hex: "#1f4fd8", label: "Blue", symbol: "C" },
  ];
  const grid = "0011111111" + "22222.....";
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: COLS, rows: ROWS, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return id;
}

/** The saved Design: the Palette as "name symbol", and per row the first letter of the colour in each cell. */
async function savedDesign(page: Page, id: string) {
  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as {
    cols: number;
    grid: string;
    palette: { label: string; symbol: string }[];
  };
  const shown = [...file.grid].map((c) => (c === "." ? "." : file.palette[Number(c)].label[0])).join("");
  return {
    palette: file.palette.map((p) => `${p.label} ${p.symbol}`),
    rows: Array.from({ length: shown.length / file.cols }, (_, r) => shown.slice(r * file.cols, (r + 1) * file.cols)),
  };
}

const CELLS = ["RRGGGGGGGG", "BBBBB....."];
/** The rows' symbol buttons name each colour and its symbol, in Palette order. */
const symbolButtons = (page: Page) => page.getByRole("button", { name: /^Symbol for / });
const listed = (...pairs: string[]) => pairs.map((p) => `Symbol for ${p.replace(" ", ": ")}`);

async function expectListed(page: Page, ...pairs: string[]) {
  const names = () => symbolButtons(page).evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  await expect.poll(names).toEqual(listed(...pairs));
}

async function openSort(page: Page) {
  await page.getByRole("button", { name: "Palette tools" }).click();
  await page.getByRole("menuitem", { name: "Sort…" }).click();
  const dialog = page.getByRole("dialog", { name: "Sort colours" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openDesign(page: Page, id: string) {
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible({ timeout: 5000 });
  }).toPass();
}

test.describe("sort the palette", () => {
  test.beforeEach(async ({ page }) => {
    await signUp(page);
  });

  test("by count: the most used colour first, cells and symbols unchanged, saved, one Undo back", async ({ page }) => {
    const id = await seedDesign(page);
    await openDesign(page, id);

    const dialog = await openSort(page);
    await expect(dialog.getByRole("radio", { name: "By bead count" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Re-assign symbols in palette order" })).not.toBeChecked();
    await dialog.getByRole("button", { name: "Sort" }).click();

    await expectListed(page, "Green B", "Blue C", "Red A");
    await expect.poll(() => savedDesign(page, id), SAVED).toEqual({ palette: ["Green B", "Blue C", "Red A"], rows: CELLS });
    await page.reload({ waitUntil: "networkidle" });
    await expectListed(page, "Green B", "Blue C", "Red A");

    const again = await openSort(page);
    await again.getByRole("radio", { name: "By code" }).click();
    await again.getByRole("button", { name: "Sort" }).click();
    // Custom colours have no code: by name.
    await expectListed(page, "Blue C", "Green B", "Red A");
    await page.getByRole("button", { name: "Undo" }).click();
    await expectListed(page, "Green B", "Blue C", "Red A");
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  test("re-assign symbols: only when ticked, also with the current order kept", async ({ page }) => {
    const id = await seedDesign(page);
    await openDesign(page, id);

    const first = await openSort(page);
    await first.getByRole("button", { name: "Sort" }).click();
    await expectListed(page, "Green B", "Blue C", "Red A");

    const dialog = await openSort(page);
    await dialog.getByRole("radio", { name: "Keep current order" }).click();
    await expect(dialog.getByRole("button", { name: "Sort" })).toBeDisabled();
    await expect(dialog.getByText("Tick the box to re-assign symbols.")).toBeVisible();
    await dialog.getByRole("checkbox", { name: "Re-assign symbols in palette order" }).click();
    await dialog.getByRole("button", { name: "Sort" }).click();

    await expectListed(page, "Green A", "Blue B", "Red C");
    await expect.poll(() => savedDesign(page, id), SAVED).toEqual({ palette: ["Green A", "Blue B", "Red C"], rows: CELLS });
    // Unticked again the next time.
    const next = await openSort(page);
    await expect(next.getByRole("checkbox", { name: "Re-assign symbols in palette order" })).not.toBeChecked();
  });

  test("a custom colour's row stays with its colour when its symbol changes: focus returns to its symbol", async ({ page }) => {
    const id = await seedDesign(page);
    await openDesign(page, id);

    await page.getByRole("button", { name: "Symbol for Red: A" }).click();
    await page.getByRole("radio", { name: "D", exact: true }).click();

    await expect(page.getByRole("button", { name: "Symbol for Red: D" })).toBeFocused();
  });
});

test.describe("sort the palette on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("story 43: the dialog's rows and buttons are at least 44 px high, and it sorts", async ({ page }) => {
    await signUp(page);
    const id = await seedDesign(page);
    await openDesign(page, id);
    await page.getByRole("button", { name: /^Palette: / }).click();
    const dialog = await openSort(page);

    const rows = dialog.locator('[data-slot="field"]');
    await expect(rows).toHaveCount(4);
    const targets = [...(await rows.all()), ...(await dialog.getByRole("button", { name: /^(Ascending|Descending|Cancel|Sort)$/ }).all())];
    for (const target of targets) {
      await expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);
    }
    await dialog.getByRole("button", { name: "Sort" }).click();
    await expect.poll(async () => (await savedDesign(page, id)).palette, SAVED).toEqual(["Green B", "Blue C", "Red A"]);
  });
});
