import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Export design file (spec #42, ticket #46): the editor menu saves, then downloads `<slug>.cimelia.json`. The design is
// made through the app's own routes with the signed-in session; the file's content is proved in the unit and D1 tests,
// so this checks what only a browser shows: the download, its name, and that pending edits are saved before it starts.

/** An empty 8 × 6 loom with a Polish name and one custom colour in the palette. */
async function seedEmptyDesign(page: Page, name: string): Promise<string> {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name,
    stitch: "loom",
    bead: "round-11",
    cols: "8",
    rows: "6",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [{ kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" }];
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 8, rows: 6, grid: ".".repeat(48), mask: null, palette },
  });
  expect(saved.status(), "save palette").toBe(200);
  return id;
}

type ExportedFile = { format: string; version: number; name: string; cols: number; rows: number; grid: string };

async function exportFromMenu(page: Page) {
  await page.getByRole("button", { name: "More actions" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export design file" }).click();
  return download;
}

test("the editor menu downloads <slug>.cimelia.json", async ({ page }) => {
  await signUp(page);
  const id = await seedEmptyDesign(page, `Żółta gęś ${uid()}`);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });

  const download = await exportFromMenu(page);

  expect(download.suggestedFilename()).toMatch(/^zolta-ges-[a-z0-9]+\.cimelia\.json$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const file = JSON.parse(Buffer.concat(chunks).toString("utf8")) as ExportedFile;
  expect(file).toMatchObject({
    format: "cimelia-design",
    version: 3,
    cols: 8,
    rows: 6,
    drop: 1,
    fringeRows: 0,
    ending: "square",
    warpShown: false,
    warpHex: null,
    grid: ".".repeat(48),
  });
  expect(file.name).toContain("Żółta gęś");
});

test("an edit made just before the export is in the file", async ({ page }) => {
  await signUp(page);
  const id = await seedEmptyDesign(page, `Paint ${uid()}`);
  await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });

  // One click with the Pencil paints a cell; the export goes out before the autosave timer would have saved it.
  // The server-rendered canvas is 0 × 0 until the client sizes it; `boundingBox()` does not wait for that, and the
  // middle of an empty box is the frame's corner, off the grid (CI run 48149475508). Visible means it has a size.
  const canvas = page.getByRole("img", { name: /Bead grid/ });
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(canvas, "the click painted a cell").toHaveAccessibleDescription(/^1 bead /);
  const download = await exportFromMenu(page);

  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const file = JSON.parse(Buffer.concat(chunks).toString("utf8")) as ExportedFile;
  expect(file.grid).not.toBe(".".repeat(48));
  expect(file.grid.replaceAll(".", "").length).toBeGreaterThan(0);
});
