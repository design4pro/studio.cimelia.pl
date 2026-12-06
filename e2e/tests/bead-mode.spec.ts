import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// Bead Mode (ticket #30): setup, stepping, a Done line and Progress that survives a reload. Tablet and phone sizes.
// The design is made through the app's own routes with the signed-in session (the designer is not the subject here).

type Seed = { stitch?: "loom" | "peyote" | "stringing"; cols: number; rows: number };

/** A painted design with two colours; returns its id. */
async function seedDesign(page: Page, { stitch = "loom", cols, rows }: Seed): Promise<string> {
  const created = await page.request.post("/designs/new", {
    form: { intent: "create", name: `Bead ${uid()}`, stitch, bead: "round-11", cols: String(cols), rows: String(rows), wristCm: "16,5" },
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
  return id;
}

/** The tracker save the page sends 1.5 s after the last step. */
const trackerSaved = (page: Page) =>
  page.waitForResponse((r) => r.url().includes("/tracker") && r.request().method() === "POST" && r.ok(), { timeout: 15_000 });

const viewports = [
  { name: "tablet", width: 1024, height: 768 },
  { name: "phone 375", width: 375, height: 700 },
] as const;

for (const vp of viewports) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("setup, stepping, a Done line, and a reload keeps Progress", async ({ page }) => {
      await signUp(page);
      const id = await seedDesign(page, { cols: 6, rows: 4 });
      const setup = page.getByRole("dialog");
      // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
      await expect(async () => {
        await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
        await expect(setup.getByText("Where do you start?")).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });

      // First open: the Start-corner setup, then the first bead.
      await setup.getByRole("button", { name: "Start beading" }).click();
      await expect(setup).toBeHidden();
      await expect(page.getByText("Line 1 of 4").first()).toBeVisible();
      await expect(page.getByText("Bead 1 of 6").first()).toBeVisible();

      // Stepping: the button, then an arrow key.
      await page.getByRole("button", { name: "Next bead" }).click();
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
      await page.keyboard.press("ArrowLeft");
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();

      // A Done line, then the next line.
      const done = page.getByRole("button", { name: "Line done" });
      await done.click();
      await expect(done).toHaveAttribute("aria-pressed", "true");
      const saving = trackerSaved(page);
      await page.getByRole("button", { name: "Next line" }).click();
      await expect(page.getByText("Line 2 of 4").first()).toBeVisible();
      await saving;

      // Reload: the same place, the first line still Done, and no setup dialog.
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByText("Line 2 of 4").first()).toBeVisible();
      await page.getByRole("button", { name: "Previous line" }).click();
      await expect(page.getByText("Line 1 of 4").first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Line done" })).toHaveAttribute("aria-pressed", "true");
    });

    test("a strand wraps to the screen without a sideways scroll", async ({ page }) => {
      await signUp(page);
      const id = await seedDesign(page, { stitch: "stringing", cols: 1, rows: 120 });
      await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
      await expect(page.getByRole("img", { name: /Strand of 120 beads/ })).toBeVisible();
      // A string expression: the e2e project's tsconfig has no DOM types.
      const overflow = await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth");
      expect(overflow).toBeLessThanOrEqual(0);
    });
  });
}

// Ticket #32: the view. Rotate, flip, auto-turn and the chart / word chart / split switch change how Bead Mode looks and
// which key or swipe steps where, and nothing about Progress in chart terms. Wake Lock and Fullscreen are `unverified`
// on iPad Safari (e2e/bead-mode.smoke.md); here the page only has to work without them.

/** Open the work page on a fresh design and confirm the Start corner setup. */
async function openAndStart(page: Page, id: string) {
  const setup = page.getByRole("dialog");
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}/work`, { waitUntil: "networkidle" });
    await expect(setup.getByText("Where do you start?")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await setup.getByRole("button", { name: "Start beading" }).click();
  await expect(setup).toBeHidden();
}

/** Open the View menu (rotate, flip, auto-turn, full screen); it closes with Escape, which returns focus to the bar. */
async function openViewMenu(page: Page) {
  await page.getByRole("button", { name: "View", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}
async function closeViewMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** A touch swipe on the controls, as the pointer events a finger sends (a string: the e2e project has no DOM types). */
async function swipe(page: Page, dx: number, dy: number) {
  await page.evaluate(`(() => {
    const el = document.querySelector("aside");
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const init = { pointerType: "touch", isPrimary: true, pointerId: 7, bubbles: true };
    el.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: x, clientY: y }));
    el.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: x + ${dx}, clientY: y + ${dy} }));
  })()`);
}

/** The Progress the server holds, as the tracker route returns it. */
async function savedProgress(page: Page, id: string) {
  const res = await page.request.get(`/designs/${id}/tracker`, { headers: { accept: "application/json" } });
  expect(res.status()).toBe(200);
  return ((await res.json()) as { progress: Record<string, unknown> }).progress;
}

for (const vp of viewports) {
  test.describe(`view, ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("rotate and flip leave Progress alone, and keys and swipes follow the view", async ({ page }) => {
      await signUp(page);
      const id = await seedDesign(page, { cols: 6, rows: 4 });
      await openAndStart(page, id);
      await page.getByRole("button", { name: "Next bead" }).click();
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();

      const svg = page.getByRole("img", { name: /^Chart, 6 by 4/ });
      const wide = await svg.boundingBox();
      expect(wide && wide.width > wide.height, "6 × 4 loom is wider than tall").toBe(true);

      // Rotate a quarter turn: the picture is taller than wide, and the place has not moved.
      await openViewMenu(page);
      await page.getByRole("button", { name: /^Rotate a quarter turn, now 0°/ }).click();
      await expect(page.getByRole("button", { name: /^Rotate a quarter turn, now 90°/ })).toBeVisible();
      await closeViewMenu(page);
      const tall = await svg.boundingBox();
      expect(tall && tall.height > tall.width, "rotated: taller than wide").toBe(true);
      await expect(page.getByText("Line 1 of 4").first()).toBeVisible();
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();

      // The Line now runs down the screen: ArrowDown is the next bead, ArrowUp the previous one, ArrowRight nothing.
      await page.keyboard.press("ArrowDown");
      await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
      await page.keyboard.press("ArrowUp");
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();
      await expect(page.getByText("Line 1 of 4").first()).toBeVisible();

      // A swipe up moves the content up, like turning a page: the next bead, down the screen.
      await swipe(page, 0, -80);
      await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
      await swipe(page, 0, 80);
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();

      // Flip left and right on top of the quarter turn: flip first, then turn, so the Line now runs up the screen.
      await openViewMenu(page);
      await page.getByRole("button", { name: "Flip left and right" }).click();
      await expect(page.getByRole("button", { name: "Flip left and right" })).toHaveAttribute("aria-pressed", "true");
      await closeViewMenu(page);
      await page.keyboard.press("ArrowUp");
      await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();

      // The server holds the place and the Done lines in chart terms, and the view with them.
      const saving = trackerSaved(page);
      await page.keyboard.press("ArrowUp"); // Bead 3, so there is a step to send
      await saving;
      expect(await savedProgress(page, id)).toMatchObject({
        corner: "top-left",
        line: 0,
        bead: 2,
        done: "A",
        rotate: 90,
        flip: "h",
        autoTurn: false,
        view: "chart",
      });

      // Reload: the same view, the same keys.
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByText("Bead 3 of 6").first()).toBeVisible();
      const after = await svg.boundingBox();
      expect(after && after.height > after.width, "the quarter turn is kept").toBe(true);
      await page.keyboard.press("ArrowDown");
      await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();
    });

    test("the word chart and the split view show the Lines and follow the place", async ({ page }) => {
      await signUp(page);
      const id = await seedDesign(page, { cols: 6, rows: 4 });
      await openAndStart(page, id);
      const chart = page.getByRole("img", { name: /^Chart, 6 by 4/ });
      const words = page.getByRole("region", { name: "Word chart" });
      await expect(chart).toBeVisible();
      await expect(words).toHaveCount(0);

      const choose = async (name: string) => {
        if (vp.width >= 640) await page.getByRole("button", { name, exact: true }).click();
        else {
          await openViewMenu(page);
          await page.getByRole("button", { name, exact: true }).click();
          await closeViewMenu(page);
        }
      };

      await choose("Word chart");
      await expect(words).toBeVisible();
      await expect(chart).toHaveCount(0);
      // A loom 6 × 4 painted A B A B A B on every row: one run per bead; Line 1 is the current one.
      const current = words.locator('[aria-current="step"]');
      await expect(current).toContainText("Row 1");
      await expect(current).toContainText("1A, 1B, 1A, 1B, 1A, 1B");
      await page.getByRole("button", { name: "Next line" }).click();
      await expect(current).toContainText("Row 2");

      await choose("Chart and word chart");
      await expect(chart).toBeVisible();
      await expect(words).toBeVisible();
      await expect(page.getByText("Line 2 of 4").first()).toBeVisible();

      // The choice is saved with Progress.
      const saving = trackerSaved(page);
      await page.getByRole("button", { name: "Next line" }).click();
      await saving;
      expect(await savedProgress(page, id)).toMatchObject({ line: 2, view: "split", rotate: 0, flip: "none" });
      await page.reload({ waitUntil: "networkidle" });
      await expect(chart).toBeVisible();
      await expect(words.locator('[aria-current="step"]')).toContainText("Row 3");
    });
  });
}

test("peyote offers auto-turn, which makes every Line read the same way and leaves the place alone", async ({ page }) => {
  await signUp(page);
  const id = await seedDesign(page, { stitch: "peyote", cols: 6, rows: 6 });
  await openAndStart(page, id);
  await expect(page.getByText("Left to right").first()).toBeVisible();
  await page.getByRole("button", { name: "Next line" }).click();
  await expect(page.getByText("Line 2 of 11").first()).toBeVisible();
  await expect(page.getByText("Right to left").first()).toBeVisible(); // the Line runs the other way

  await openViewMenu(page);
  const auto = page.getByRole("button", { name: "Auto-turn" });
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  await closeViewMenu(page);
  // Turned half a turn, so on screen the Line reads from left to right again; the place is still Line 2, bead 1.
  await expect(page.getByText("Left to right").first()).toBeVisible();
  await expect(page.getByText("Right to left")).toHaveCount(0);
  await expect(page.getByText("Line 2 of 11").first()).toBeVisible();
  await expect(page.getByText("Bead 1 of 3").first()).toBeVisible();
  // On the turned Line the right arrow is still "forward" on screen.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Bead 2 of 3").first()).toBeVisible();
});

test("a loom and a strand do not offer what they cannot use", async ({ page }) => {
  await signUp(page);
  const loom = await seedDesign(page, { cols: 6, rows: 4 });
  await openAndStart(page, loom);
  await openViewMenu(page);
  await expect(page.getByRole("button", { name: /^Rotate a quarter turn/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Auto-turn" })).toHaveCount(0); // peyote and brick only
  await closeViewMenu(page);

  const strand = await seedDesign(page, { stitch: "stringing", cols: 1, rows: 30 });
  await page.goto(`/designs/${strand}/work`, { waitUntil: "networkidle" });
  await expect(page.getByRole("img", { name: /Strand of 30 beads/ })).toBeVisible();
  const menu = page.getByRole("button", { name: "View", exact: true });
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.getByRole("button", { name: /^Rotate a quarter turn/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Flip left and right" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Auto-turn" })).toHaveCount(0);
    await closeViewMenu(page);
  }
  // Still steps with the arrow keys.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Bead 2 of 30").first()).toBeVisible();
});

test("Bead Mode works fully without Wake Lock and Fullscreen, with no error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A browser with neither API (strings: the e2e project has no DOM types).
  await page.addInitScript(`
    Object.defineProperty(Navigator.prototype, "wakeLock", { value: undefined, configurable: true });
    Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false, configurable: true });
    Object.defineProperty(Document.prototype, "webkitFullscreenEnabled", { get: () => false, configurable: true });
  `);
  await signUp(page);
  const id = await seedDesign(page, { cols: 6, rows: 4 });
  await openAndStart(page, id);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Bead 2 of 6").first()).toBeVisible();
  await openViewMenu(page);
  await expect(page.getByRole("button", { name: /^Rotate a quarter turn/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Full screen" })).toHaveCount(0);
  await closeViewMenu(page);
  expect(errors).toEqual([]);
});
