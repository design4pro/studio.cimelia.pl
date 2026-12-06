import { expect, type Page, test } from "@playwright/test";
import { signUp, uid } from "./helpers";

// Bead Mode (ticket #30): setup, stepping, a Done line and Progress that survives a reload. Tablet and phone sizes.
// The design is made through the app's own routes with the signed-in session (the designer is not the subject here).

type Seed = { stitch?: "loom" | "stringing"; cols: number; rows: number };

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
