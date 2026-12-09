import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { seedBeadWithStock, seedLoomDesign, signUp, uid } from "./helpers";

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

test("export then import: the file a browser downloaded imports into another account, lists its Bead colour, and opens the new design", async ({
  page,
  browser,
}, testInfo) => {
  // User A: a design that uses one of A's own Beads (TOHO TR-<tag>) and a custom colour; the editor menu exports it.
  await signUp(page);
  const tag = uid();
  const { beadId, bead } = await seedBeadWithStock(page, tag, { quantity: "50" });
  const name = `Round trip ${tag}`;
  const id = await seedLoomDesign(page, name, beadId);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "More actions" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export design file" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.cimelia\.json$/);
  const saved = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(saved);

  // User B has no such Bead: the downloaded file goes into the import input as it is, and the Bead colour is listed.
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await signUp(other);
    await openList(other);
    await other.locator('input[type="file"]').setInputFiles(saved);

    const dialog = other.getByRole("dialog", { name: "1 colour was not matched" });
    await expect(dialog).toBeVisible();
    const list = dialog.getByRole("list", { name: "Colours that were not matched" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText(bead);
    await expect(list).toContainText(`TOHO TR-${tag}`);
    await expect(list).not.toContainText("Red");

    await dialog.getByRole("button", { name: "Open design" }).click();
    await expect(other).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
    expect(other.url()).not.toContain(id);
    await expect(other.getByText(name, { exact: true }).first()).toBeVisible();
  } finally {
    await context.close();
  }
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
    asUpload(designFile("Future", [{ kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" }], { version: 4, grid: "000000000000" })),
  );
  await expect(page.getByText("This design file was not imported.")).toBeVisible();
  await expect(page.getByText(/version 4/)).toBeVisible();

  await expect(page).toHaveURL(/\/designs$/);
  await expect(page.getByText("Future", { exact: true })).toHaveCount(0);
});

test("a version 2 file: export a Design file, import it, and its Drop count and Fringe are kept (spec #137, ticket #140)", async ({
  page,
}, testInfo) => {
  await signUp(page);
  const name = `Drop and fringe ${uid()}`;
  // A 2-drop brick design with one Fringe row. Only a file can carry a Fringe until the editor has a control for it.
  const written = designFile(name, [{ kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" }], {
    version: 2,
    stitch: "brick",
    bead: "cyl-11",
    cols: 4,
    rows: 4,
    drop: 2,
    fringeRows: 1,
    grid: "0".repeat(16),
  });
  await openList(page);
  await page.locator('input[type="file"]').setInputFiles(asUpload(written));
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const sourceId = page.url().split("/").pop()!;

  // Export it from the editor menu.
  await page.getByRole("button", { name: "More actions" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export design file" }).click();
  const download = await downloading;
  const saved = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(saved);
  const exported = JSON.parse(readFileSync(saved, "utf8")) as Record<string, unknown>;
  expect(exported).toMatchObject({ version: 3, stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 1 });

  // Import the downloaded file: a new design with the same Drop count and Fringe.
  await openList(page);
  await page.locator('input[type="file"]').setInputFiles(saved);
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const copyId = page.url().split("/").pop()!;
  expect(copyId).not.toBe(sourceId);
  const again = await page.request.get(`/designs/${copyId}/export`);
  expect(again.status()).toBe(200);
  expect(await again.json()).toMatchObject({ version: 3, stitch: "brick", cols: 4, rows: 4, drop: 2, fringeRows: 1 });
});

test("a version 3 file: a Cone loom Design with Warps is exported and imported with its Ending and Warps (spec #153, ticket #156)", async ({
  page,
}, testInfo) => {
  await signUp(page);
  const name = `Cone ${uid()}`;
  const cone = { ending: "cone", warpShown: true, warpHex: "#c0392b" };
  // The settings dialog has no Ending control yet, so the Cone Design comes from a file.
  const written = designFile(name, [{ kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" }], {
    version: 3,
    drop: 1,
    fringeRows: 0,
    grid: "0".repeat(12),
    ...cone,
  });
  await openList(page);
  await page.locator('input[type="file"]').setInputFiles(asUpload(written));
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const sourceId = page.url().split("/").pop()!;
  expect(await (await page.request.get(`/designs/${sourceId}/export`)).json()).toMatchObject({ version: 3, ...cone });

  // Export it from the editor menu and import the downloaded file: a new design, still Cone, with its Warps.
  await page.getByRole("button", { name: "More actions" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export design file" }).click();
  const download = await downloading;
  const saved = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(saved);
  expect(JSON.parse(readFileSync(saved, "utf8"))).toMatchObject({ version: 3, ...cone });
  await openList(page);
  await page.locator('input[type="file"]').setInputFiles(saved);
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const copyId = page.url().split("/").pop()!;
  expect(copyId).not.toBe(sourceId);
  expect(await (await page.request.get(`/designs/${copyId}/export`)).json()).toMatchObject({ version: 3, ...cone });
});

test("a version 1 file imports as Square with Warps off (spec #153, ticket #156)", async ({ page }) => {
  await signUp(page);
  await openList(page);
  await page
    .locator('input[type="file"]')
    .setInputFiles(
      asUpload(
        designFile(`Old ${uid()}`, [{ kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" }], { version: 1, grid: "0".repeat(12) }),
      ),
    );
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  expect(await (await page.request.get(`/designs/${id}/export`)).json()).toMatchObject({
    version: 3,
    ending: "square",
    warpShown: false,
    warpHex: null,
  });
});
