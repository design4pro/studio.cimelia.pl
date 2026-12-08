// Touch targets of the Phase 6b checkboxes and toggles on a phone (CODING_STANDARDS: measured at the hit area). The
// method is the one of e2e/designer-3a.smoke.md: `elementFromPoint` on a 2 px grid, not the element's own box.
import { expect, type Locator, test } from "@playwright/test";
import { seedBeadWithStock, signUp, uid } from "./helpers";

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

/**
 * A finger on any point of the 44 × 44 px square around the centre of `target` reaches it (or something inside it).
 * Polled: a sheet is still sliding in when its content first shows.
 */
async function expect44(target: Locator) {
  await expect
    .poll(
      () =>
        target.evaluate((el) => {
          el.scrollIntoView({ block: "center", inline: "nearest" });
          const box = el.getBoundingClientRect();
          const missed: string[] = [];
          for (let dx = -21; dx <= 21; dx += 2) {
            for (let dy = -21; dy <= 21; dy += 2) {
              const hit = el.ownerDocument.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
              if (!el.contains(hit)) missed.push(`${dx},${dy}`);
            }
          }
          return { points: missed.length, first: missed.slice(0, 3) };
        }),
      { message: `44 × 44 hit area of ${target}` },
    )
    .toEqual({ points: 0, first: [] });
}

test("decision 54: the selection checkboxes and the list toggles take a finger", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  await seedBeadWithStock(page, tag, { quantity: "2" });
  await page.goto("/", { waitUntil: "networkidle" });
  const pick = page.getByRole("checkbox", { name: `Select Stock ${tag}` });
  const label = (name: string) => page.locator("label").filter({ hasText: name });

  await expect44(pick);
  await expect44(label("Select all shown"));
  await expect44(label("Low stock only"));
  await expect44(label("Show archived"));
  // And a real tap near the far corner of that area acts.
  await pick.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await pick.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2 - 20, box.y + box.height / 2 - 20);
  await expect(pick).toBeChecked();

  await page.goto("/?view=table", { waitUntil: "networkidle" });
  await expect44(pick);
});

test("decision 54: the catalog's toggles and the Swatch made checkbox take a finger", async ({ page }) => {
  await signUp(page);
  const { beadId } = await seedBeadWithStock(page, uid(), { quantity: "2" });
  await page.goto("/catalog", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Filters" });
  for (const name of ["In stock", "Show archived"]) await expect44(sheet.locator("label").filter({ hasText: name }));

  await page.goto(`/catalog/${beadId}`, { waitUntil: "networkidle" });
  await expect44(page.getByRole("checkbox", { name: "Swatch made" }));
});
