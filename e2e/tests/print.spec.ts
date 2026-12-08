import { expect, type Locator, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// The Print page (spec #42, ticket #44): /designs/:id/print outside the app layout, its sections and paper in the URL,
// printed with the browser's own print. The design is made through the app's own routes with the signed-in session.
// The Colour and Symbol charts (ticket #49) are checked in the tests that follow the toggles: the PDF's page count
// against `chartPages`, the blocks in the DOM, every row once.
// Not covered here: Safari's `@page` and page breaks (an after-deploy check: print preview on the user's Safari).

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
    await expect(page.locator("[data-slot=print-sheet]")).toBeVisible({ timeout: 3_000 });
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
  // The group is "Include", so the word "Print" names the button only.
  await expect(page.getByRole("group", { name: "Include" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Print" })).toHaveCount(0);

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
  await expect.poll(pageRule).toContain("size: A4");
  await expect(page.getByRole("radio", { name: "A4" })).toBeChecked();

  // A slow CPU, as on the 2-vCPU CI runner: the URL changes before React commits the new `@page`, so the rule must be
  // read with a retrying assertion, never once right after the URL.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 20 });
  await page.getByRole("radio", { name: "Letter" }).click();
  await expect(page).toHaveURL(/[?&]paper=letter(&|$)/);
  await expect.poll(pageRule).toContain("size: letter");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  await openPrint(page, id, "?paper=legal");
  await expect.poll(pageRule, { message: "an unknown paper is A4" }).toContain("size: A4");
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

// ---- Colour chart and Symbol chart (ticket #49) ----

/**
 * Pages `chartPages` gives the 10 × 130 loom `seedDesign` makes (11/0 round, 1.43 × 2.1 mm): 8 mm beads 11.748 mm tall,
 * so A4's 259 mm holds 22 rows (6 pages) and Letter's 241.4 mm holds 20 (7 pages). The app's own modules are not imported
 * here (the e2e project cannot include them); test/print-charts.test.ts proves `chartPages` gives these two numbers.
 */
const TALL_LOOM_PAGES = { a4: 6, letter: 7 } as const;
function expectedPages(stitch: Stitch, cols: number, rows: number, paper: "a4" | "letter"): number {
  expect([stitch, cols, rows], "expectedPages knows the tall loom only").toEqual(["loom", 10, 130]);
  return TALL_LOOM_PAGES[paper];
}

/** The page count of the print layout as a PDF: `@page` decides the paper, the way the browser's print does. */
async function pdfPages(page: Page): Promise<number> {
  await page.emulateMedia({ media: "print" });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  // A page object is `/Type /Page` (the page tree is `/Type /Pages`).
  return (pdf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}

const CHARTS_ONLY = "off=cover,legend,words,thread";

for (const paper of ["a4", "letter"] as const) {
  test(`a tall loom prints as many PDF pages as chartPages gives on ${paper === "a4" ? "A4" : "Letter"}, and a chart switched off drops its pages`, async ({
    page,
  }) => {
    await signUp(page);
    const { id } = await seedDesign(page, { cols: 10, rows: 130 });
    const per = expectedPages("loom", 10, 130, paper);
    expect(per, "a tall design needs several pages").toBeGreaterThan(3);
    const paperQuery = paper === "letter" ? "&paper=letter" : "";

    // Both charts: each is `per` pages.
    await openPrint(page, id, `?${CHARTS_ONLY}${paperQuery}`);
    expect(await pdfPages(page), "both charts").toBe(2 * per);
    // The Legend after the charts starts its own page and adds nothing else.
    await openPrint(page, id, `?off=cover,words,thread${paperQuery}`);
    expect(await pdfPages(page), "both charts and the Legend").toBe(2 * per + 1);
    // The Symbol chart off in the URL: only the Colour chart's pages are left.
    await openPrint(page, id, `?off=cover,symbol,legend,words,thread${paperQuery}`);
    expect(await pdfPages(page), "Colour chart only").toBe(per);
    await expect(page.getByRole("region", { name: "Symbol chart" })).toHaveCount(0);
    // And the Colour chart off: only the Symbol chart's.
    await openPrint(page, id, `?off=cover,colour,legend,words,thread${paperQuery}`);
    expect(await pdfPages(page), "Symbol chart only").toBe(per);
    await expect(page.getByRole("region", { name: "Colour chart" })).toHaveCount(0);
  });
}

test("Letter holds fewer rows a page than A4, from the bar as well as the URL", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 10, rows: 130 });
  await openPrint(page, id, "?off=cover,symbol,legend,words,thread");
  const blocks = page.locator("[data-slot=chart-block]");
  await expect(blocks).toHaveCount(expectedPages("loom", 10, 130, "a4"));
  await page.getByRole("radio", { name: "Letter" }).click();
  await expect(blocks).toHaveCount(expectedPages("loom", 10, 130, "letter"));
  expect(expectedPages("loom", 10, 130, "letter")).toBeGreaterThan(expectedPages("loom", 10, 130, "a4"));
});

test("every row is printed once and in order, with the ruler and row numbers on each block", async ({ page }) => {
  await signUp(page);
  const { id } = await seedDesign(page, { cols: 10, rows: 130 });
  await openPrint(page, id, "?off=cover,symbol,legend,words,thread");
  const blocks = page.locator("[data-slot=chart-block]");
  const count = await blocks.count();
  expect(count).toBe(expectedPages("loom", 10, 130, "a4"));
  const rowNumbers: number[] = [];
  for (let b = 0; b < count; b++) {
    // The SVG's texts: the ruler's 1..10 first, then this block's row numbers.
    const labels = await blocks.nth(b).locator("svg text").allTextContents();
    expect(labels.slice(0, 10), `block ${b} ruler`).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    rowNumbers.push(...labels.slice(10).map(Number));
  }
  expect(rowNumbers).toEqual(Array.from({ length: 130 }, (_, k) => k + 1));
});

test("loom, peyote, brick and stringing all draw every bead once in both charts, and the Symbol chart carries the symbols", async ({
  page,
}) => {
  await signUp(page);
  const designs = [
    { stitch: "loom", cols: 6, rows: 6 },
    { stitch: "peyote", cols: 6, rows: 6 },
    { stitch: "brick", cols: 6, rows: 6 },
    { stitch: "stringing", cols: 1, rows: 20 },
  ] as const;
  for (const spec of designs) {
    const { id } = await seedDesign(page, spec);
    await openPrint(page, id, "?off=cover,legend,words,thread");
    const beads = spec.cols * spec.rows;
    for (const [chart, symbols] of [
      ["Colour chart", false],
      ["Symbol chart", true],
    ] as const) {
      const section = page.getByRole("region", { name: chart });
      await expect(section.locator("[data-slot=chart-block]"), `${spec.stitch} ${chart}`).toHaveCount(1);
      // The outline path draws one rectangle (one `z`) for every bead.
      const rects = await section.locator("svg path[fill=none]").getAttribute("d");
      expect((rects?.match(/z/g) ?? []).length, `${spec.stitch} ${chart} beads`).toBe(beads);
      // A and B alternate: half of the beads each, as text, in the Symbol chart only.
      const a = section.locator("svg text", { hasText: /^A$/ });
      await expect(a, `${spec.stitch} ${chart} symbols`).toHaveCount(symbols ? beads / 2 : 0);
    }
  }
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

// ---- Colourways (spec #105, ticket #113) ----

/**
 * A second Colourway, "Gold", on a `seedDesign` design, saved through the editor's own save route. The first stays
 * current and unnamed, so it shows as the default name.
 */
async function addGold(page: Page, id: string, cols: number, rows: number) {
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const gold = [
    { kind: "custom", hex: "#d4af37", label: "Gold" },
    { kind: "custom", hex: "#000000", label: "Black" },
  ];
  const grid = Array.from({ length: cols * rows }, (_, i) => String(i % 2)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols, rows, grid, mask: null, palette, colorwayName: null, colorways: [{ name: "Gold", palette: gold }] },
  });
  expect(saved.status(), "save Colourways").toBe(200);
}

test("a Colourway picked on the Print page is written to the URL, prints its Legend and name, and a reload keeps it", async ({ page }) => {
  await signUp(page);
  const { id, name } = await seedDesign(page, { cols: 6, rows: 4 });
  await addGold(page, id, 6, 4);
  await openPrint(page, id, "?paper=letter");

  const choice = page.getByRole("combobox", { name: "Colourway" });
  const cover = page.getByRole("region", { name });
  const legend = page.getByRole("region", { name: "Legend" });
  const swatch = legend.getByRole("row").nth(1).locator("[aria-hidden]").first();
  await expect(choice).toHaveText("Original");
  await expect(cover.getByText("Colourway: Original")).toBeVisible();
  await expect(legend.getByRole("row", { name: /A\s+Red\s+12/ })).toBeVisible();

  const printsGold = async () => {
    await expect(choice).toHaveText("Gold");
    await expect(cover.getByText("Colourway: Gold")).toBeVisible();
    await expect(legend.getByRole("row", { name: /A\s+Gold\s+12/ })).toBeVisible();
    await expect(legend.getByRole("row", { name: /B\s+Black\s+12/ })).toBeVisible();
    await expect(swatch).toHaveCSS("background-color", "rgb(212, 175, 55)");
  };
  await choice.click();
  await page.getByRole("option", { name: "Gold" }).click();
  // The paper stays in the URL beside the Colourway.
  await expect(page).toHaveURL(/\?paper=letter&colorway=Gold$/);
  await printsGold();

  await page.reload({ waitUntil: "networkidle" });
  await printsGold();

  // Back to the unnamed one: an empty `colorway`, which holds even when another Colourway is current by then.
  await choice.click();
  await page.getByRole("option", { name: "Original" }).click();
  await expect(page).toHaveURL(/\?paper=letter&colorway=$/);
  await expect(legend.getByRole("row", { name: /A\s+Red\s+12/ })).toBeVisible();
  await expect(cover.getByText("Colourway: Original")).toBeVisible();
});

test("with one Colourway there is no choice and the cover names none", async ({ page }) => {
  await signUp(page);
  const { id, name } = await seedDesign(page, { cols: 6, rows: 4 });
  await openPrint(page, id);

  const cover = page.getByRole("region", { name });
  await expect(cover).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Colourway" })).toHaveCount(0);
  await expect(cover.getByText(/Colourway/)).toHaveCount(0);
});

test.describe("on a phone, in Polish", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("the Colourway choice and its rows are at least 44 px high, and the choice and cover read in Polish", async ({ page }) => {
    await signUp(page);
    const { id, name } = await seedDesign(page, { cols: 6, rows: 4 });
    await addGold(page, id, 6, 4);
    expect((await page.request.post("/preferences", { form: { locale: "pl" } })).ok(), "switch to Polish").toBe(true);
    await openPrint(page, id);

    const tall = (target: Locator) =>
      expect.poll(async () => (await target.boundingBox())?.height, { message: String(target) }).toBeGreaterThanOrEqual(44);
    const choice = page.getByRole("combobox", { name: "Kolorystyka" });
    await expect(choice).toHaveText("Oryginalna");
    await expect(page.getByRole("region", { name }).getByText("Kolorystyka: Oryginalna")).toBeVisible();
    await tall(choice);

    await choice.tap();
    const gold = page.getByRole("option", { name: "Gold" });
    await tall(gold);
    await gold.tap();
    await expect(page.getByRole("region", { name }).getByText("Kolorystyka: Gold")).toBeVisible();
  });
});
