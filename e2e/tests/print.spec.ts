import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// The Print page (spec #42, ticket #44): /designs/:id/print outside the app layout, its sections and paper in the URL,
// printed with the browser's own print. The design is made through the app's own routes with the signed-in session.
// Not covered here: the Colour and Symbol charts and the page blocks (later tickets), and Safari's `@page`
// (an after-deploy check: print preview on the user's Safari).

type Stitch = "loom" | "peyote" | "brick" | "stringing";
type Seed = { stitch?: Stitch; cols: number; rows: number };

/** A painted design with two custom colours (A red, B blue, alternating cells); returns its id and name. */
async function seedDesign(page: Page, { stitch = "loom", cols, rows }: Seed): Promise<{ id: string; name: string }> {
  const name = `Print ${uid()}`;
  const created = await page.request.post("/designs/new", {
    form: { intent: "create", name, stitch, bead: "round-11", cols: String(cols), rows: String(rows), wristCm: "16,5" },
    maxRedirects: 0,
  });
  const location = created.headers().location ?? "";
  expect(created.status(), `create: ${created.status()}`).toBeLessThan(400);
  const id = location.split("/").pop() ?? "";
  expect(id).not.toBe("");

  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const grid = Array.from({ length: cols * rows }, (_, i) => String(i % 2)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols, rows, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return { id, name };
}

/** Open the Print page. The dev server may reload the page once while it optimises dependencies on a cold start. */
async function openPrint(page: Page, id: string, query = "") {
  await expect(async () => {
    await page.goto(`/designs/${id}/print${query}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

test("the cover, Legend, word chart and thread estimate show, and the page is titled with the design's name", async ({ page }) => {
  await signUp(page);
  const { id, name } = await seedDesign(page, { cols: 6, rows: 4 });
  await openPrint(page, id);

  await expect(page).toHaveTitle(name);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const cover = page.getByRole("region", { name });
  await expect(cover.getByText("Loom", { exact: true })).toBeVisible();
  await expect(cover.getByText("Round 11/0")).toBeVisible();
  await expect(cover.getByText("24", { exact: true })).toBeVisible(); // 6 × 4 cells, all painted

  const legend = page.getByRole("region", { name: "Legend" });
  await expect(legend.getByRole("row")).toHaveCount(3); // header, Red, Blue
  await expect(legend.getByRole("row", { name: /A\s+Red\s+12/ })).toBeVisible();
  await expect(legend.getByRole("row", { name: /B\s+Blue\s+12/ })).toBeVisible();
  // No stock, item or Shortfall on paper: the page has no such words at all.
  await expect(page.getByText(/stock|short/i)).toHaveCount(0);

  const words = page.getByRole("region", { name: "Word chart" });
  await expect(words.getByText("Read from: Top left")).toBeVisible();
  await expect(words.getByRole("listitem")).toHaveCount(4);
  await expect(words.getByRole("listitem").first()).toContainText("1A, 1B, 1A, 1B, 1A, 1B");

  await expect(page.getByRole("region", { name: "Thread" }).getByText(/Warp threads/)).toBeVisible();
});

test("the word chart is read from the corner saved in Progress", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 6, rows: 4 });
  const saved = await page.request.post(`/designs/${id}/tracker`, { data: { corner: "bottom-right" } });
  expect(saved.status(), "save Progress").toBe(200);
  await openPrint(page, id);

  const words = page.getByRole("region", { name: "Word chart" });
  await expect(words.getByText("Read from: Bottom right")).toBeVisible();
  // From the bottom right the first line is the last row, read right to left: its last cell (an odd index) comes first.
  await expect(words.getByRole("listitem").first()).toContainText("1B, 1A, 1B, 1A, 1B, 1A");
});

test("under print media the app chrome and the page's own bar are hidden, whatever the theme", async ({ page }) => {
  await signUp(page);
  const { id, name } = await seedDesign(page, { cols: 6, rows: 4 });
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  await openPrint(page, id);

  await expect(page.locator("html")).toHaveClass(/dark/);
  // The sheet prints.
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  // The bar (back link, toggles, paper, Print) and the app's navigation do not.
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Back to the design" })).toBeHidden();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  // Dark theme: the text on paper is still dark. A canvas turns the computed colour (Chromium reports oklch) into sRGB;
  // the code is a string because the e2e project's tsconfig has no DOM types.
  const [r, g, b] = await page.evaluate<number[]>(`(() => {
    const el = document.querySelector("[data-slot=print-sheet]");
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
    ctx.fillStyle = getComputedStyle(el).color;
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  })()`);
  expect(Math.max(r, g, b), `text colour rgb(${r} ${g} ${b})`).toBeLessThan(80);
});

test("on screen the bar is there, and the Print button opens the browser's print", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 6, rows: 4 });
  await page.addInitScript(`window.__prints = 0; window.print = () => { window.__prints += 1; };`);
  await openPrint(page, id);

  await page.getByRole("button", { name: "Print" }).click();
  expect(await page.evaluate<number>("window.__prints")).toBe(1);
});

test("URL toggles drop sections, and the checkboxes write the URL", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 6, rows: 4 });

  // From the URL: the word chart and the thread estimate are off, the cover and the Legend stay.
  await openPrint(page, id, "?off=words,thread,nonsense");
  await expect(page.getByRole("region", { name: "Legend" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Word chart" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Thread" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Word chart" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Legend" })).toBeChecked();

  // From the bar: switching the Legend off writes it to the URL, switching the word chart on takes it out.
  await page.getByRole("checkbox", { name: "Legend" }).click();
  await expect(page).toHaveURL(/[?&]off=legend%2Cwords%2Cthread(&|$)/);
  await expect(page.getByRole("region", { name: "Legend" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Word chart" }).click();
  await expect(page.getByRole("region", { name: "Word chart" })).toBeVisible();

  // The link prints the same sections when it is opened again.
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "Legend" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Word chart" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Thread" })).toHaveCount(0);
});

test("the paper is A4 unless the URL or the bar says Letter, and `@page` follows", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 6, rows: 4 });
  const pageRule = () =>
    page.evaluate<string>(`[...document.querySelectorAll("style")].map((s) => s.textContent).find((t) => t.includes("@page")) ?? ""`);

  await openPrint(page, id);
  expect(await pageRule()).toContain("size: A4");
  await expect(page.getByRole("radio", { name: "A4" })).toBeChecked();

  await page.getByRole("radio", { name: "Letter" }).click();
  await expect(page).toHaveURL(/[?&]paper=letter(&|$)/);
  expect(await pageRule()).toContain("size: letter");

  await openPrint(page, id, "?paper=legal");
  expect(await pageRule(), "an unknown paper is A4").toContain("size: A4");
});

test("loom, peyote, brick and stringing designs all open with their Legend and word chart", async ({ page }) => {
  await signUp(page);
  const designs = [
    { stitch: "loom", cols: 6, rows: 6 },
    { stitch: "peyote", cols: 6, rows: 6 },
    { stitch: "brick", cols: 6, rows: 6 },
    { stitch: "stringing", cols: 1, rows: 20 },
  ] as const;
  for (const spec of designs) {
    const { id, name } = await seedDesign(page, spec);
    await openPrint(page, id);
    await expect(page.getByRole("heading", { level: 1, name }), spec.stitch).toBeVisible();
    await expect(page.getByRole("region", { name: "Legend" }).getByRole("row"), spec.stitch).toHaveCount(3);
    await expect(page.getByRole("region", { name: "Word chart" }).getByRole("listitem").first(), spec.stitch).toBeVisible();
    await expect(page.getByRole("region", { name: "Thread" }), spec.stitch).toBeVisible();
  }
});

test("Print opens from the editor menu", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 6, rows: 4 });
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "More actions" }).click({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("menuitem", { name: "Print" }).click();
  await expect(page).toHaveURL(new RegExp(`/designs/${id}/print$`));
  await expect(page.getByRole("region", { name: "Legend" })).toBeVisible();
});

test("another user's design is a 404", async ({ page, browser }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 6, rows: 4 });

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUp(otherPage);
  const response = await otherPage.goto(`/designs/${id}/print`);
  expect(response?.status()).toBe(404);
  await expect(otherPage.getByText("Page not found")).toBeVisible();
  await other.close();
});
