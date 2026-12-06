import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// Share image (ticket #48, spec #42 seam D): the editor menu opens a dialog; Download saves `<slug>.png`, drawn in the
// browser. The long side stays at most 4096 px, and symbols on and off give different images. The design is made through
// the app's own routes with the signed-in session (the designer is not the subject here).

type Seed = { stitch?: "loom" | "peyote" | "stringing"; cols: number; rows: number };

const PNG_SIGNATURE = "89504e470d0a1a0a";

/** A painted design with two colours (symbols A and B) named `Zażółć <tag>`; returns its id and the slug the file should get. */
async function seedDesign(page: Page, { stitch = "loom", cols, rows }: Seed): Promise<{ id: string; slug: string }> {
  const tag = uid();
  const created = await page.request.post("/designs/new", {
    form: { intent: "create", name: `Zażółć ${tag}`, stitch, bead: "round-11", cols: String(cols), rows: String(rows), wristCm: "16,5" },
    maxRedirects: 0,
  });
  const location = created.headers().location ?? "";
  expect(created.status(), `create: ${created.status()}`).toBeLessThan(400);
  const id = location.split("?")[0].split("/").pop() ?? "";
  expect(id).not.toBe("");

  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const grid = Array.from({ length: cols * rows }, (_, i) => String(i % 2)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols, rows, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return { id, slug: `zazolc-${tag}` };
}

/** Open the editor, then the Share image dialog from the More actions menu. */
async function openShareDialog(page: Page, id: string) {
  const more = page.getByRole("button", { name: "More actions" });
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await more.click();
  await page.getByRole("menuitem", { name: "Share image" }).click();
  const dialog = page.getByRole("dialog", { name: "Share image" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Press Download in the dialog and read the saved file: its name and bytes. */
async function download(page: Page) {
  const saved = page.waitForEvent("download");
  await page.getByRole("dialog", { name: "Share image" }).getByRole("button", { name: "Download PNG" }).click();
  const file = await saved;
  const bytes = readFileSync(await file.path());
  return { name: file.suggestedFilename(), bytes };
}

/** Width and height from the PNG's IHDR chunk, after checking the signature. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(0, 8).toString("hex"), "PNG signature").toBe(PNG_SIGNATURE);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test.describe("share image", () => {
  test("downloads <slug>.png, and symbols on and off give different images", async ({ page }) => {
    await signUp(page);
    const { id, slug } = await seedDesign(page, { cols: 6, rows: 4 });
    const dialog = await openShareDialog(page, id);
    // The dialog says the size of the file it is about to save.
    const readout = ((await dialog.locator("[data-slot=share-size]").textContent()) ?? "").match(/^(\d+) × (\d+) px$/);
    expect(readout, "the size readout reads 'W × H px'").not.toBeNull();

    const plain = await download(page);
    expect(plain.name).toBe(`${slug}.png`);
    // The dialog closes after the download starts.
    await expect(dialog).toBeHidden();
    // The bead's own size sets the scale of a small design; only the bounds are fixed here (Vitest holds the exact sizes).
    const plainSize = pngSize(plain.bytes);
    expect([Number(readout?.[1]), Number(readout?.[2])]).toEqual([plainSize.width, plainSize.height]);
    expect(plainSize.width).toBeGreaterThan(0);
    expect(plainSize.height).toBeGreaterThan(0);
    expect(Math.max(plainSize.width, plainSize.height)).toBeLessThanOrEqual(4096);

    await openShareDialog(page, id);
    await page.getByRole("dialog", { name: "Share image" }).getByRole("checkbox", { name: "Show symbols" }).check();
    const withSymbols = await download(page);
    expect(withSymbols.name).toBe(`${slug}.png`);
    // Same drawing size, different pixels.
    expect(pngSize(withSymbols.bytes)).toEqual(plainSize);
    expect(withSymbols.bytes.equals(plain.bytes)).toBe(false);
  });

  test("a tall design keeps its long side at 4096 px", async ({ page }) => {
    await signUp(page);
    const { id, slug } = await seedDesign(page, { cols: 8, rows: 1000 });
    await openShareDialog(page, id);
    const file = await download(page);
    expect(file.name).toBe(`${slug}.png`);
    const { width, height } = pngSize(file.bytes);
    expect(height).toBeLessThanOrEqual(4096);
    expect(width).toBeLessThanOrEqual(4096);
    // The cap is what limits a design this long, so the long side sits at it, and the narrow side keeps the aspect (narrower).
    expect(height).toBe(4096);
    expect(width).toBeLessThan(height / 10);
  });

  test("a strand is drawn as lines, not one tall column", async ({ page }) => {
    await signUp(page);
    const { id } = await seedDesign(page, { stitch: "stringing", cols: 1, rows: 120 });
    await openShareDialog(page, id);
    const { width, height } = pngSize((await download(page)).bytes);
    // 120 beads in lines of 40 are wider than tall; a column would be 120 beads tall.
    expect(width).toBeGreaterThan(height);
  });
});
