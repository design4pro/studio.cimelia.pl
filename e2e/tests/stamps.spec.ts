import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Stamps in the editor (issue #254): "Save as stamp" for a Selection, and the library with rename and delete. The cut and
// the routes' rules are checked by the unit tests; here the real UI, the request it sends, and a signed-out request.

const COLS = 8;
const ROWS = 6;

/** An 8 × 6 design with two colours in its first two and last two rows, made through the app's own routes, and opened. */
async function openDesign(page: Page, stitch: "loom" | "brick", fringeRows = 0) {
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Stamps ${uid()}`,
    stitch,
    bead: "round-11",
    cols: String(COLS),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2563eb", label: "Blue", symbol: "B" },
  ];
  const grid = ["..0110..", ".011110.", "........", "........", "..0..1..", "..1..0.."].join("");
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: COLS, rows: ROWS, grid, mask: null, palette, ...(stitch === "brick" ? { fringeRows } : {}) },
  });
  expect(saved.status(), "save grid").toBe(200);
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-grid-drawing]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

/** A drag from one bead to another, both as [row, column] from 0. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.locator("[data-grid-drawing]").boundingBox())!;
  const pad = 24;
  const at = ([row, col]: [number, number]) => ({
    x: box.x + pad + ((col + 0.5) * (box.width - 2 * pad)) / COLS,
    y: box.y + pad + ((row + 0.5) * (box.height - 2 * pad)) / ROWS,
  });
  const a = at(from);
  const b = at(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

const bar = (page: Page) => page.getByRole("toolbar", { name: "Selection" });

/** A drag from inside a Selection with beads moves it, so a new one is started after clearing it. */
async function startOver(page: Page) {
  await page.keyboard.press("Escape");
  await expect(bar(page)).toHaveCount(0);
}

async function selectRows(page: Page, from: number, to: number) {
  await page.getByRole("radio", { name: "Select", exact: true }).click();
  await startOver(page);
  await drag(page, [from, 3], [to, 3]);
  await expect(bar(page)).toContainText(`Rows ${from + 1}–${to + 1}`);
}

async function saveAs(page: Page, name: string) {
  await bar(page).getByRole("button", { name: "Save as stamp" }).click();
  const dialog = page.getByRole("dialog", { name: "Save as stamp" });
  await expect(dialog.getByRole("button", { name: "Save stamp" })).toBeDisabled();
  await dialog.getByLabel("Stamp name").fill(name);
  await dialog.getByRole("button", { name: "Save stamp" }).click();
  await expect(dialog).toHaveCount(0);
}

async function openLibrary(page: Page) {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Stamps" }).click();
  return page.getByRole("dialog", { name: "Stamps" });
}

test.beforeEach(async ({ page }) => {
  await signUp(page);
});

test("saves a Selection, lists it for the same stitch, renames and deletes it", async ({ page }) => {
  await openDesign(page, "loom");
  await selectRows(page, 0, 1);
  await saveAs(page, "Arch");
  await expect(bar(page).getByRole("button", { name: "Save as stamp" })).toBeFocused();

  let library = await openLibrary(page);
  await expect(library.getByRole("listitem")).toHaveCount(1);
  await expect(library.getByRole("listitem")).toContainText("Arch");
  // The box of the beads: columns 2 to 7 of the two rows.
  await expect(library.getByRole("listitem")).toContainText("6 × 2");
  await expect(library.getByRole("listitem").locator("svg path").first()).toBeVisible();

  await library.getByRole("button", { name: "Rename Arch" }).click();
  await library.getByLabel("Stamp name").fill("Bridge");
  await library.getByRole("button", { name: "Save name" }).click();
  await expect(library.getByRole("listitem")).toContainText("Bridge");

  // Escape leaves the name field, not the library.
  await library.getByRole("button", { name: "Rename Bridge" }).click();
  await library.getByLabel("Stamp name").press("Escape");
  await expect(library.getByRole("button", { name: "Rename Bridge" })).toBeVisible();

  await library.getByRole("button", { name: "Delete Bridge" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(library).toContainText("No stamps for this stitch and drop count yet.");
  await page.keyboard.press("Escape");
  // While it is still closing, the dialog takes the next Escape, which `selectRows` presses.
  await expect(library).toHaveCount(0);

  // A Stamp of another stitch is not offered.
  await selectRows(page, 0, 1);
  await saveAs(page, "Loom only");
  await openDesign(page, "brick");
  library = await openLibrary(page);
  await expect(library).toContainText("No stamps for this stitch and drop count yet.");
});

test("a rename of a Stamp deleted elsewhere says so, and leaves Escape to the library", async ({ page }) => {
  await openDesign(page, "loom");
  await selectRows(page, 0, 1);
  await saveAs(page, "Ghost");
  const { stamps } = (await (await page.request.get("/stamps?stitch=loom&drop=1")).json()) as { stamps: { id: string }[] };

  const library = await openLibrary(page);
  await library.getByRole("button", { name: "Rename Ghost" }).click();
  expect((await page.request.post(`/stamps/${stamps[0].id}`, { data: { intent: "delete" } })).ok()).toBe(true);
  await library.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("That stamp is no longer there.")).toBeVisible();
  await expect(library).toContainText("No stamps for this stitch and drop count yet.");

  await page.keyboard.press("Escape");
  await expect(library).toHaveCount(0);
});

test("sends designRows and fringeRows, and refuses body and Fringe beads together", async ({ page }) => {
  // The last two rows are Fringe.
  await openDesign(page, "brick", 2);
  await selectRows(page, 1, 4);
  await expect(bar(page).getByRole("button", { name: "Save as stamp" })).toBeDisabled();
  await expect(page.getByText("A stamp can't hold beads from both the body and the Fringe.")).toBeVisible();

  await startOver(page);
  await drag(page, [2, 3], [3, 3]);
  await expect(page.getByText("A stamp needs at least one bead.")).toBeVisible();

  await drag(page, [4, 3], [5, 3]);
  const request = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/stamps");
  await saveAs(page, "Strand");
  expect((await request).postDataJSON()).toMatchObject({ row: 4, rows: 2, designRows: ROWS, fringeRows: 2 });

  const library = await openLibrary(page);
  await expect(library.getByRole("listitem")).toContainText("Fringe");
});

test("a signed-out request reaches no Stamp", async ({ page, playwright, baseURL }) => {
  await openDesign(page, "loom");
  await selectRows(page, 0, 1);
  await saveAs(page, "Mine");
  const { stamps } = (await (await page.request.get("/stamps?stitch=loom&drop=1")).json()) as { stamps: { id: string }[] };

  const anonymous = await playwright.request.newContext({ baseURL });
  const json = { headers: { origin: baseURL! }, maxRedirects: 0 };
  for (const res of [
    await anonymous.get("/stamps?stitch=loom&drop=1", { maxRedirects: 0 }),
    await anonymous.post("/stamps", { ...json, data: { name: "x" } }),
    await anonymous.post(`/stamps/${stamps[0].id}`, { ...json, data: { intent: "rename", name: "Theirs" } }),
    await anonymous.post(`/stamps/${stamps[0].id}`, { ...json, data: { intent: "delete" } }),
  ]) {
    expect(res.status()).toBe(302);
    expect(res.headers().location).toMatch(/^\/login/);
  }
  await anonymous.dispose();
  await expect(await openLibrary(page)).toContainText("Mine");
});

test.describe("on a narrow phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("the selection bar and the library fit the screen", async ({ page }) => {
    await openDesign(page, "loom");
    await page.getByRole("button", { name: "More tools" }).click();
    await page.getByRole("menuitemradio", { name: /^Select\b.*V$/ }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await drag(page, [0, 3], [1, 3]);
    // Eight buttons with a title: the title stays whole and nothing leaves the screen. Their 44 px targets do not fit
    // one line at 360 px or below, so they wrap.
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 740 });
      const box = (await bar(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(
        await bar(page)
          .locator("span")
          .first()
          .evaluate((e) => e.scrollWidth <= e.clientWidth),
      ).toBe(true);
      const tops = await bar(page)
        .getByRole("button")
        .evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(2);
    }
    await saveAs(page, "A rather long stamp name that has to be cut short in the list");

    const library = await openLibrary(page);
    for (const name of [/^Rename /, /^Delete /]) {
      const button = () => library.getByRole("button", { name }).boundingBox();
      // Polled: the dialog scales up as it opens.
      await expect.poll(async () => (await button())!.width).toBeGreaterThanOrEqual(44);
      expect((await button())!.x + (await button())!.width).toBeLessThanOrEqual(360);
    }
  });

  test("no dialog description runs under the close button", async ({ page }) => {
    await openDesign(page, "loom");
    await page.getByRole("button", { name: "More tools" }).click();
    await page.getByRole("menuitemradio", { name: /^Select\b.*V$/ }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await drag(page, [0, 3], [1, 3]);

    // The close button is 44 px on touch and reaches down to the description's first line.
    const underClose = async (dialog: Locator) => {
      const close = (await dialog.getByRole("button", { name: "Close" }).boundingBox())!;
      const box = (await dialog.locator('[data-slot="dialog-description"]').boundingBox())!;
      // A string, as in design-3d.spec.ts: e2e has no DOM types.
      const padding = await page.evaluate<number>(
        `parseFloat(getComputedStyle(document.querySelector('[data-slot="dialog-description"]')).paddingRight)`,
      );
      return box.y < close.y + close.height ? Math.max(0, Math.round(box.x + box.width - padding - close.x)) : 0;
    };

    await bar(page).getByRole("button", { name: "Save as stamp" }).click();
    const save = page.getByRole("dialog", { name: "Save as stamp" });
    // Polled: the dialog scales up as it opens.
    await expect.poll(() => underClose(save)).toBe(0);
    await save.getByRole("button", { name: "Cancel" }).click();
    await expect(save).toHaveCount(0);

    const library = await openLibrary(page);
    await expect.poll(() => underClose(library)).toBe(0);
  });
});
