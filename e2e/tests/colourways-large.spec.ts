// The largest Colourways save (spec #105, story 49, ticket #114): ten Colourways over 150 × 200 cells, more than 64 KB,
// through the real Worker, from the save route and from the editor's own autosave. The cap itself is proved in
// test/body-limit.test.ts.
import { expect, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

const DEFAULT_CAP = 64 * 1024;
/** The 62 chart symbols the save accepts (app/lib/beading/palette.ts; the e2e project cannot import app files). */
const SYMBOLS = [..."ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789+*#@%&"];
/** "Set 01" to "Set 10". */
const NAMES = Array.from({ length: 10 }, (_, i) => `Set ${String(i + 1).padStart(2, "0")}`);

/** `n` catalog beads of the signed-in user, in order, named `<tag> 000`, `<tag> 001`… */
async function seedBeads(page: Page, tag: string, n: number) {
  const beads: { id: string; name: string }[] = [];
  const make = async (i: number) => {
    const name = `${tag} ${String(i).padStart(3, "0")}`;
    const form = { intent: "create", name, brand: "TOHO", manufacturerCode: `L-${tag}-${i}`, sizeLabel: "11/0", unit: "g" };
    beads[i] = { name, id: await createdId(page, "/catalog/new", { ...form, colorHex: "#2980b9" }) };
  };
  for (let start = 0; start < n; start += 8) {
    await Promise.all(Array.from({ length: Math.min(8, n - start) }, (_, i) => make(start + i)));
  }
  return beads;
}

const trigger = (page: Page) => page.getByRole("button", { name: /^Colourway/ });
const rows = (page: Page) => page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");
const choices = (page: Page) => page.getByRole("menuitemradio");

async function openEditor(page: Page, id: string) {
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 60_000 });
}

/** Switches the Current colourway and waits for the menu to be gone, which hands focus back as it leaves. */
async function switchTo(page: Page, name: string) {
  await trigger(page).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(trigger(page)).toHaveText(`Colourway${name}`);
}

test("story 49: a 150 × 200 Design with ten Colourways and 124 Beads saves and reloads intact", async ({ page }) => {
  test.setTimeout(180_000);
  await signUp(page);
  const tag = uid();
  // More distinct Beads than D1 binds in one query (100).
  const beads = await seedBeads(page, tag, 124);
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Large ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "150",
    rows: "200",
  });

  const beadPalette = (from: number) => beads.slice(from, from + 62).map((b) => ({ kind: "bead", beadId: b.id }));
  // Forty characters, the label length the spec names for the full Design.
  const label = (set: string, i: number) => `${set} colour ${i} `.padEnd(40, "ż");
  const customPalette = (set: string) => SYMBOLS.map((_, i) => ({ kind: "custom", hex: "#c0392b", label: label(set, i) }));
  const grid = Array.from({ length: 30_000 }, (_, i) => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[i % 62]).join("");
  // Every cell locked: six cells per character, so 30 000 set bits are 5 000 of the last base64url character.
  const mask = "_".repeat(5_000);

  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const data = JSON.stringify({
    revision,
    cols: 150,
    rows: 200,
    grid,
    mask,
    palette: beadPalette(0).map((p, i) => ({ ...p, symbol: SYMBOLS[i] })),
    colorwayName: NAMES[0],
    colorways: NAMES.slice(1).map((name, i) => ({ name, palette: i === 0 ? beadPalette(62) : customPalette(name) })),
  });
  expect(Buffer.byteLength(data), "over the default cap").toBeGreaterThan(DEFAULT_CAP);
  const seeded = await page.request.post(`/designs/${id}/save`, { data, headers: { "content-type": "application/json" } });
  expect(seeded.status(), "save the full design").toBe(200);

  // The editor's own save, from the browser: a switch writes every Colourway again.
  await openEditor(page, id);
  await expect(rows(page)).toHaveCount(62);
  const sending = page.waitForResponse((r) => r.url().endsWith(`/designs/${id}/save`) && r.request().method() === "POST");
  await switchTo(page, NAMES[9]);
  const sent = await sending;
  expect(sent.status(), "autosave").toBe(200);
  expect(sent.request().postDataBuffer()!.byteLength, "over the default cap").toBeGreaterThan(DEFAULT_CAP);
  await expect(page.getByTitle("Saved", { exact: true })).toBeVisible({ timeout: 20_000 });

  await openEditor(page, id);
  await expect(trigger(page)).toHaveText(`Colourway${NAMES[9]}`);
  await expect(rows(page)).toHaveCount(62);
  await expect(rows(page).last()).toContainText(label(NAMES[9], 61));
  await trigger(page).click();
  await expect(choices(page)).toHaveText(NAMES);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // Both Colourways of Beads are still there: the second one's, then the first one's.
  await switchTo(page, NAMES[1]);
  await expect(rows(page).first()).toContainText(beads[62].name);
  await expect(rows(page).last()).toContainText(beads[123].name);
  await switchTo(page, NAMES[0]);
  await expect(rows(page).first()).toContainText(beads[0].name);
  await expect(rows(page).last()).toContainText(beads[61].name);
  await expect(page.getByTitle("Saved", { exact: true })).toBeVisible({ timeout: 20_000 });

  const file = (await (await page.request.get(`/designs/${id}/export`)).json()) as { grid: string; mask: string };
  expect(file.grid).toBe(grid);
  expect(file.mask).toBe(mask);
});
