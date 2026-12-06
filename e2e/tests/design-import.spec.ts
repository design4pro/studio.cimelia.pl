import { expect, type Page, test } from "@playwright/test";
import { seedBeadWithStock, signUp, uid } from "./helpers";

// Design file import (spec #42, ticket #47): "Import design file" on the design list, the unmatched-colours dialog, then the
// editor of a new Design. The file is a Design file version 1 written out here by hand (the export action is ticket #46):
// a compact JSON object, the way the format is written.

type FileColour = { kind: "bead" | "custom"; symbol: string; hex: string; label: string; brand?: string; code?: string };

/** A 4 × 3 loom file, grid "012012012012". */
function designFile(name: string, palette: FileColour[], over: Record<string, unknown> = {}) {
  return {
    format: "cimelia-design",
    version: 1,
    name,
    stitch: "loom",
    bead: "round-11",
    cols: 4,
    rows: 3,
    grid: "012012012012",
    mask: null,
    palette,
    wrist: 16.5,
    ease: 1.5,
    clasp: 12,
    cord: null,
    collection: null,
    ...over,
  };
}

const asUpload = (value: unknown, name = "cuff.cimelia.json") => ({
  name,
  mimeType: "application/json",
  buffer: Buffer.from(typeof value === "string" ? value : JSON.stringify(value)),
});

/** Opens the design list when the page is ready for a file (the dev server may reload once on a cold start; see `signUp`). */
async function openList(page: Page) {
  await page.goto("/designs", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Import design file" })).toBeEnabled();
}

test("import a file: the colours that did not match are listed, then the new design opens in the editor", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  await seedBeadWithStock(page, tag, { quantity: "50" });
  const name = `Imported ${tag}`;
  const file = designFile(name, [
    { kind: "bead", symbol: "A", hex: "#111111", label: "Name in the file", brand: "toho", code: ` TR-${tag} ` },
    { kind: "bead", symbol: "B", hex: "#2e8b57", label: "Mystery green", brand: "Miyuki", code: "DB-9999" },
    { kind: "custom", symbol: "C", hex: "#c0392b", label: "Plain red" },
  ]);

  await openList(page);
  await page.locator('input[type="file"]').setInputFiles(asUpload(file));

  // Only the colour with no matching Bead is listed; the matched one and the custom one are not.
  const dialog = page.getByRole("dialog", { name: "1 colour was not matched" });
  await expect(dialog).toBeVisible();
  const list = dialog.getByRole("list", { name: "Colours that were not matched" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("Mystery green");
  await expect(list).toContainText("Miyuki DB-9999");
  await expect(list).not.toContainText("Plain red");

  // Then the editor of a new design.
  await dialog.getByRole("button", { name: "Open design" }).click();
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();

  // The design is in the list too, as one design (the file was not applied over anything).
  await openList(page);
  await expect(page.getByText(name, { exact: true })).toHaveCount(1);
});

test("importing the same file twice makes two designs", async ({ page }) => {
  await signUp(page);
  const name = `Twice ${uid()}`;
  const file = designFile(name, [{ kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" }], { grid: "000000000000" });

  for (let n = 0; n < 2; n++) {
    await openList(page);
    await page.locator('input[type="file"]').setInputFiles(asUpload(file));
    // Every colour is custom in the file: nothing to list, so the editor opens at once.
    await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await openList(page);
  await expect(page.getByText(name, { exact: true })).toHaveCount(2);
});

test("a file Studio cannot read stays on the list and says why", async ({ page }) => {
  await signUp(page);
  await openList(page);
  const input = page.locator('input[type="file"]');

  await input.setInputFiles(asUpload("this is not json {", "notes.json"));
  await expect(page.getByText("This file is not valid JSON, so it is not a Cimelia design file.")).toBeVisible();

  await input.setInputFiles(
    asUpload(designFile("Future", [{ kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" }], { version: 2, grid: "000000000000" })),
  );
  await expect(page.getByText("This design file was not imported.")).toBeVisible();
  await expect(page.getByText(/version 2/)).toBeVisible();

  await expect(page).toHaveURL(/\/designs$/);
  await expect(page.getByText("Future", { exact: true })).toHaveCount(0);
});
