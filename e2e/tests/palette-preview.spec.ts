// The preview popover of a Palette row (issue #149): hover, focus and the info button open it, leave, blur and Escape close
// it, and a row stays selectable. Which facts it lists, and that an empty one is left out, is proved in
// test/designer-bead-preview.test.ts; the service side in test/design-palette-preview.test.ts. This checks the wiring.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// A 1 x 1 PNG: the smallest valid photo the catalog accepts.
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/** A catalog Bead with its facts and a photo, and a 20 x 20 loom with it as A and a custom red as B (painted, unless `paint` is false). */
async function seed(page: Page, tag: string, paint = true) {
  const bead = `Cobalt ${tag}`;
  const beadId = await createdId(page, "/catalog/new", {
    intent: "create",
    name: bead,
    brand: "TOHO",
    manufacturerCode: `TR-${tag}`,
    sizeLabel: "11/0",
    shape: "cylinder",
    finish: "ab",
    colorFamily: "blue",
    colorHex: "#2980b9",
    beadsPerGram: "190",
    unit: "g",
    supplier: "Royal Stone",
    price: "12,5",
    currency: "PLN",
    notes: "Hand wash only",
    sourceUrl: "https://royal-stone.pl/toho-tr-11-8f",
  });
  const photo = await page.request.post(`/catalog/${beadId}`, {
    multipart: { intent: "image", image: { name: "cobalt.png", mimeType: "image/png", buffer: PHOTO } },
  });
  expect(photo.status(), "upload photo").toBeLessThan(400);

  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Preview ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "20",
    rows: "20",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "bead", beadId, symbol: "A" },
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "B" },
  ];
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 20, rows: 20, grid: paint ? "0".repeat(300) + "1".repeat(100) : ".".repeat(400), mask: null, palette },
  });
  expect(saved.status(), "save grid").toBe(200);
  return { id, bead, code: `TR-${tag}` };
}

async function openEditor(page: Page, id: string) {
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

const row = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Palette" }).locator("li").filter({ hasText: name });
const preview = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });

test("hovering a Bead row opens its preview after a short rest, and leaving closes it", async ({ page }) => {
  await signUp(page);
  const { id, bead, code } = await seed(page, uid());
  await openEditor(page, id);

  // Not at once: moving down the list must not flash a preview on every row. One mouse move, then a look with no wait
  // (`hover()` itself waits for the row to settle, which can take longer than the delay on a busy machine).
  const box = (await row(page, bead).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height / 2);
  expect(await preview(page, bead).count()).toBe(0);
  await expect(preview(page, bead)).toBeVisible();

  const card = preview(page, bead);
  // The photo: lazy, with an alt text, in a box of fixed shape.
  const photo = card.getByRole("img", { name: `Photo of ${bead}` });
  await expect(photo).toHaveAttribute("loading", "lazy");
  await expect(photo).toHaveAttribute("src", /^\/images\//);
  // Name, code and the facts; the brand's finish is the catalog's own word.
  await expect(card).toContainText(bead);
  await expect(card).toContainText(code);
  for (const fact of ["TOHO", "Blue", "AB / Rainbow", "11/0 · Cylinder", "190", "Royal Stone", "Hand wash only"]) {
    await expect(card, fact).toContainText(fact);
  }
  await expect(card.getByRole("link", { name: "Open in catalog" })).toHaveAttribute("href", /^\/catalog\//);
  await expect(card.getByRole("link", { name: "Open shop page" })).toHaveAttribute("href", "https://royal-stone.pl/toho-tr-11-8f");

  // The pointer can cross to the preview without it closing (to reach its links) ...
  await card.hover();
  await page.waitForTimeout(400);
  await expect(card).toBeVisible();
  // ... and leaving both closes it.
  await page.mouse.move(5, 5);
  await expect(card).toBeHidden();
});

test("a Bead without a photo shows a swatch in its colour, and an empty fact is left out", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  const bare = await createdId(page, "/catalog/new", {
    intent: "create",
    name: `Plain ${tag}`,
    sizeLabel: "11/0",
    colorHex: "#00a86b",
    unit: "g",
  });
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Plain ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "4",
    rows: "4",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 4, rows: 4, grid: "0".repeat(16), mask: null, palette: [{ kind: "bead", beadId: bare, symbol: "A" }] },
  });
  expect(saved.status(), "save grid").toBe(200);
  await openEditor(page, id);

  await row(page, `Plain ${tag}`).hover();
  const card = preview(page, `Plain ${tag}`);
  await expect(card).toBeVisible();

  await expect(card.getByRole("img")).toHaveCount(0);
  await expect(card.locator("[data-preview-swatch]")).toHaveCSS("background-color", "rgb(0, 168, 107)");
  for (const label of ["Brand", "Finish", "Supplier", "Price per package", "Notes"]) await expect(card).not.toContainText(label);
  await expect(card).not.toContainText("—");
  await expect(card.getByRole("link", { name: "Open shop page" })).toHaveCount(0);
});

test("a custom colour shows a shorter preview: no photo, its hex, symbol and how many beads use it", async ({ page }) => {
  await signUp(page);
  const { id } = await seed(page, uid());
  await openEditor(page, id);

  await row(page, "Red").hover();
  const card = preview(page, "Red");
  await expect(card).toBeVisible();

  await expect(card).toContainText("#C0392B");
  await expect(card).toContainText("100 beads");
  await expect(card).toContainText("Custom colour");
  await expect(card.getByRole("img")).toHaveCount(0);
  await expect(card.getByRole("link")).toHaveCount(0);
});

test("the keyboard opens it on focus and Escape closes it, without taking the focus", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  // A Tab first, so the page is in keyboard mode and the focus below counts as the keyboard's.
  await page.keyboard.press("Tab");
  const radio = row(page, bead).getByRole("radio");
  await radio.focus();
  await expect(preview(page, bead)).toBeVisible();
  await expect(radio).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(preview(page, bead)).toBeHidden();
  await expect(radio).toBeFocused();

  // Focus on another row closes it and opens that row's.
  await row(page, "Red").getByRole("radio").focus();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(preview(page, bead)).toBeHidden();
  // (Not Undo: with nothing to undo it is disabled and takes no focus.)
  await page.getByRole("button", { name: "More actions" }).focus();
  await expect(preview(page, "Red")).toBeHidden();
});

test("the info button opens the preview and moves the focus in; Escape closes it and gives the focus back", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  const info = page.getByRole("button", { name: `Details of ${bead}` });
  await expect(info).toHaveAttribute("aria-expanded", "false");
  await info.click();

  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await expect(info).toHaveAttribute("aria-expanded", "true");
  await expect(card).toBeFocused();
  // A button's preview stays when the pointer goes elsewhere.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await expect(card).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(info).toBeFocused();
  await expect(info).toHaveAttribute("aria-expanded", "false");

  // A second press on the button closes it as well.
  await info.click();
  await expect(card).toBeVisible();
  await info.click();
  await expect(card).toBeHidden();
});

test("a press on the row closes a hover preview and still selects the colour", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  await row(page, bead).hover();
  await expect(preview(page, bead)).toBeVisible();

  await row(page, "Red").getByRole("radio").click();
  await expect(row(page, "Red").getByRole("radio")).toBeChecked();
  await expect(preview(page, bead)).toBeHidden();
});

test("the Materials tab opens the same preview from its rows", async ({ page }) => {
  await signUp(page);
  const { id, bead, code } = await seed(page, uid());
  await openEditor(page, id);

  await page.getByRole("tab", { name: "Materials" }).click();
  const materialRow = page.getByRole("tabpanel").locator("li").filter({ hasText: bead });
  await materialRow.hover();

  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await expect(card).toContainText(code);
  await expect(card).toContainText("TOHO");
});

test("a preview opened by keyboard focus is announced: the focused control is described by it, until it closes", async ({ page }) => {
  await signUp(page);
  const { id, bead, code } = await seed(page, uid());
  await openEditor(page, id);

  await page.keyboard.press("Tab");
  const radio = row(page, bead).getByRole("radio");
  await radio.focus();
  await expect(preview(page, bead)).toBeVisible();
  // The focus stays on the radio, so the description is what a screen reader reads after its name.
  await expect(radio).toHaveAccessibleDescription(new RegExp(`${bead}.*${code}.*TOHO`));

  await page.keyboard.press("Escape");
  await expect(preview(page, bead)).toBeHidden();
  await expect(radio).toHaveAccessibleDescription("");

  // The focus moving on to another control of the row carries the description with it.
  const handle = row(page, bead).getByRole("button", { name: /^Move / });
  // Out and in again: the radio still has the focus it had when Escape closed the preview.
  await page.getByRole("button", { name: "More actions" }).focus();
  await radio.focus();
  await expect(preview(page, bead)).toBeVisible();
  await handle.focus();
  await expect(preview(page, bead)).toBeVisible();
  await expect(handle).toHaveAccessibleDescription(new RegExp(`${bead}.*${code}`));
  await expect(radio).toHaveAccessibleDescription("");
});

test("a drag still reorders the rows while a hover preview is pending or open", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);
  const order = page.getByRole("radiogroup", { name: "Palette" }).getByRole("radio");
  const handle = row(page, bead).getByRole("button", { name: /^Move / });
  const centre = async (target: ReturnType<typeof row>) => {
    const box = (await target.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  // Open: the press on the handle closes the preview, and no row it passes opens another.
  await row(page, bead).hover();
  await expect(preview(page, bead)).toBeVisible();
  const from = await centre(handle);
  const last = (await row(page, "Red").boundingBox())!;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await expect(preview(page, bead)).toBeHidden();
  await page.mouse.move(from.x, last.y + last.height - 2, { steps: 8 });
  await expect(page.locator("[data-drop-line]")).toHaveCount(1);
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.mouse.up();
  await expect(order).toContainText(["Red", bead]);

  // Pending: pressed on the handle before the delay is over, the preview never comes.
  await page.mouse.move(5, 5);
  const again = await centre(row(page, "Red").getByRole("button", { name: /^Move / }));
  await page.mouse.move(again.x, again.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.mouse.up();
});

test("a mouse button held down while entering a row does not open its preview", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  // A press that began outside the rows (a drag of something else) passing over them is not a rest on one.
  await page.mouse.move(5, 5);
  await page.mouse.down();
  const box = (await row(page, bead).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 4 });
  await page.waitForTimeout(700);
  await expect(preview(page, bead)).toHaveCount(0);
  await page.mouse.up();

  // Near miss: the same move with the button up does open it.
  await page.mouse.move(5, 5);
  await page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 4 });
  await expect(preview(page, bead)).toBeVisible();
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("a tap never opens a hover preview, so it cannot fight a drag; the info button opens it", async ({ page }) => {
    await signUp(page);
    const { id, bead } = await seed(page, uid());
    await openEditor(page, id);

    await row(page, "Red").getByRole("radio").tap();
    await page.waitForTimeout(700);
    await expect(page.getByRole("dialog", { name: "Red", exact: true })).toBeHidden();
    await expect(row(page, "Red").getByRole("radio")).toBeChecked();

    await page.getByRole("button", { name: `Details of ${bead}` }).tap();
    await expect(preview(page, bead)).toBeVisible();
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 812 }, isMobile: true });

    test("the info button's hit area is at least 44 px, in the Palette sheet", async ({ page }) => {
      await signUp(page);
      const { id, bead } = await seed(page, uid());
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Palette: / }).click();

      // Polled: the sheet is measured while it still slides in.
      const info = page.getByRole("button", { name: `Details of ${bead}` });
      for (const side of ["width", "height"] as const) {
        await expect.poll(async () => (await info.boundingBox())?.[side], { message: side }).toBeGreaterThanOrEqual(44);
      }
    });
  });
});

// The Bead 3D view (issue #176, spec #170, ADR 0013). Headless Chromium gets WebGL2 from Playwright's own
// `--enable-unsafe-swiftshader` default (docs/research/2026-12-09-bead-3d-probes.md): never drop it from the launch args.
// Software GL is slow, so these wait for the canvas and its label, never for a frame. In dev the lazy chunk is requested
// by source path, and OGL by its optimised dependency, so the "no 3D request" filter matches both.
const REQUEST_3D = /bead-3d\.client|\/ogl[./?-]/;
const toggle3d = (card: Locator) => card.getByRole("button", { name: "3D view", exact: true });
const label3d = (bead: string) => `3D view of ${bead}, finish: AB / Rainbow`;
// An expression (a string passed to `evaluate` is not called as a function), for the Bead 3D view's canvas by its label.
const CANVAS_TOUCH_ACTION = `getComputedStyle(document.querySelector("canvas[aria-label^='3D view of']")).touchAction`;

/** Records every WebGL2 context the page creates, so a test can see whether it was lost again. */
async function recordGlContexts(page: Page) {
  // A string, as in bead-mode.spec.ts: the e2e project has no DOM types.
  await page.addInitScript(`(() => {
    window.__gl = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const context = getContext.apply(this, args);
      if (args[0] === "webgl2" && context) window.__gl.push(context);
      return context;
    };
  })()`);
  return {
    count: () => page.evaluate<number>("window.__gl.length"),
    live: () => page.evaluate<number>("window.__gl.filter((gl) => !gl.isContextLost()).length"),
  };
}

test("stories 1, 29: the 3D toggle is on a Bead's preview, off by default, and a Custom colour has none", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  await row(page, bead).hover();
  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await expect(toggle3d(card)).toBeVisible();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(toggle3d(card)).toHaveText("3D");

  // Near miss: the preview of a Custom colour (no shape or Finish to draw) offers none.
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(preview(page, bead)).toBeHidden();
  await expect(toggle3d(preview(page, "Red"))).toHaveCount(0);
});

test("story 18: hovering down the rows loads no 3D chunk, and pressing the toggle does", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (REQUEST_3D.test(r.url())) requests.push(r.url());
  });
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  await row(page, bead).hover();
  await expect(toggle3d(preview(page, bead))).toBeVisible();
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  await row(page, bead).hover();
  await expect(toggle3d(preview(page, bead))).toBeVisible();
  await page.waitForTimeout(700);
  expect(requests, "requests for 3D code while hovering").toEqual([]);

  // Near miss for the filter itself: pressing the toggle does request the chunk.
  await toggle3d(preview(page, bead)).click();
  await expect(preview(page, bead).getByRole("img", { name: label3d(bead) })).toBeVisible();
  expect(requests.length, "requests for 3D code after the press").toBeGreaterThan(0);
});

test("stories 19, 21, 22: pressing the toggle pins a hover preview, shows a spinner, then the labelled canvas in the same 4:3 box", async ({
  page,
}) => {
  // Hold the lazy chunk back, so the spinner is there to be seen.
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(REQUEST_3D, async (route) => {
    await gate;
    await route.continue();
  });
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  await row(page, bead).hover();
  const card = preview(page, bead);
  await expect(card).toBeVisible();
  const box = card.locator("[data-preview-box]");
  const before = (await box.boundingBox())!;
  expect(Math.abs(before.width / before.height - 4 / 3), "4:3 before").toBeLessThan(0.02);

  await card.hover();
  await toggle3d(card).click();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("status", { name: "Loading 3D view" })).toBeVisible();
  await expect(card.getByRole("img")).toHaveCount(0);
  const loading = (await box.boundingBox())!;
  expect({ w: loading.width, h: loading.height }, "box while loading").toEqual({ w: before.width, h: before.height });

  // Pinned: the pointer leaving does not close it (a hover preview would).
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await expect(card).toBeVisible();

  release();
  const canvas = card.getByRole("img", { name: label3d(bead) });
  await expect(canvas).toBeVisible();
  await expect(card.getByRole("status")).toHaveCount(0);
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "true");
  const after = (await box.boundingBox())!;
  expect({ w: after.width, h: after.height }, "box with the bead").toEqual({ w: before.width, h: before.height });
  // Something is drawn: an empty canvas is one flat colour, which a PNG squeezes to a few hundred bytes.
  await expect.poll(async () => (await canvas.screenshot()).length, { message: "canvas picture size" }).toBeGreaterThan(3_000);
});

test("stories 23, 24, 30: turning the toggle off or closing removes the canvas and frees the GL context; each opening starts on the photo", async ({
  page,
}) => {
  const gl = await recordGlContexts(page);
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  const info = page.getByRole("button", { name: `Details of ${bead}` });
  await info.click();
  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();

  await toggle3d(card).click();
  const canvas = card.getByRole("img", { name: label3d(bead) });
  await expect(canvas).toBeVisible();
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toHaveCount(0);
  expect(await gl.count()).toBe(1);

  // Off: the photo is back, the canvas is gone and its context lost (not left to the garbage collector).
  await toggle3d(card).click();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(canvas).toHaveCount(0);
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();
  await expect.poll(gl.live, { message: "live GL contexts after off" }).toBe(0);
  // Still open, still pinned.
  await expect(card).toBeVisible();

  // On again, then close the preview itself.
  await toggle3d(card).click();
  await expect(canvas).toBeVisible();
  expect(await gl.count()).toBe(2);
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(canvas).toHaveCount(0);
  await expect.poll(gl.live, { message: "live GL contexts after close" }).toBe(0);

  // Reopening starts on the photo with the toggle off, and loads no new context.
  await info.click();
  await expect(card).toBeVisible();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();
  await expect(canvas).toHaveCount(0);
  expect(await gl.count()).toBe(2);
});

test("a Bead without a photo gets the toggle too, and off brings its colour block back", async ({ page }) => {
  await signUp(page);
  const tag = uid();
  const bare = await createdId(page, "/catalog/new", {
    intent: "create",
    name: `Plain ${tag}`,
    sizeLabel: "11/0",
    colorHex: "#00a86b",
    unit: "g",
  });
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Plain ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "4",
    rows: "4",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: 4, rows: 4, grid: "0".repeat(16), mask: null, palette: [{ kind: "bead", beadId: bare, symbol: "A" }] },
  });
  expect(saved.status(), "save grid").toBe(200);
  await openEditor(page, id);

  await page.getByRole("button", { name: `Details of Plain ${tag}` }).click();
  const card = preview(page, `Plain ${tag}`);
  await expect(card.locator("[data-preview-swatch]")).toBeVisible();
  await toggle3d(card).click();
  // No Finish: the label is the name alone.
  await expect(card.getByRole("img", { name: `3D view of Plain ${tag}`, exact: true })).toBeVisible();
  await expect(card.locator("[data-preview-swatch]")).toHaveCount(0);
  await toggle3d(card).click();
  await expect(card.locator("[data-preview-swatch]")).toBeVisible();
});

// The fallbacks (issue #178, ADR 0013 Q5): the box never ends empty. The still sprite is the only canvas with `data-view="sprite"`.
const spriteIn = (card: Locator) => card.locator("canvas[data-view=sprite]");
const CHUNK_FAILED = "The 3D view could not be loaded. Press 3D to try again.";

/** Makes `getContext` answer null for the given context types, as a browser without them would (a string: no DOM types here). */
async function withoutContexts(page: Page, types: string[]) {
  await page.addInitScript(`(() => {
    const blocked = ${JSON.stringify(types)};
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return blocked.includes(type) ? null : getContext.call(this, type, ...rest);
    };
  })()`);
}

/** Opens the preview of the seeded Bead, presses 3D, and returns the card. */
async function open3dCard(page: Page) {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);
  await page.getByRole("button", { name: `Details of ${bead}` }).click();
  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await toggle3d(card).click();
  return { card, bead };
}

test("stories 22, 25: a browser with no WebGL2 context gets the still sprite in the same 4:3 box, with the same label", async ({
  page,
}) => {
  await withoutContexts(page, ["webgl2"]);
  const { card, bead } = await open3dCard(page);

  const canvas = card.getByRole("img", { name: label3d(bead) });
  await expect(canvas).toBeVisible();
  await expect(spriteIn(card)).toHaveCount(1);
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByRole("status")).toHaveCount(0);
  await expect(card.getByText(CHUNK_FAILED)).toHaveCount(0);
  // Something is drawn: an empty canvas is one flat colour, which a PNG squeezes to a few hundred bytes.
  await expect.poll(async () => (await canvas.screenshot()).length, { message: "sprite picture size" }).toBeGreaterThan(3_000);
  const box = (await card.locator("[data-preview-box]").boundingBox())!;
  expect(Math.abs(box.width / box.height - 4 / 3), "4:3").toBeLessThan(0.02);
});

test("story 25: a failed context creation (no WebGL at all) also gets the sprite, and turning 3D off and on again still works", async ({
  page,
}) => {
  await withoutContexts(page, ["webgl2", "webgl", "experimental-webgl"]);
  const { card, bead } = await open3dCard(page);

  await expect(spriteIn(card)).toBeVisible();
  await toggle3d(card).click();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();
  await expect(card.locator("canvas")).toHaveCount(0);
  await toggle3d(card).click();
  await expect(spriteIn(card)).toBeVisible();
  await expect(card.locator("canvas")).toHaveCount(1);
});

test("stories 26, 30: a lost GL context (WEBGL_lose_context) switches the box to the still sprite and frees the context", async ({
  page,
}) => {
  const gl = await recordGlContexts(page);
  const { card, bead } = await open3dCard(page);

  const canvas = card.getByRole("img", { name: label3d(bead) });
  await expect(canvas).toBeVisible();
  // Near miss: with WebGL working it is the turning canvas, not the sprite.
  await expect(spriteIn(card)).toHaveCount(0);
  expect(await gl.live()).toBe(1);

  await page.evaluate(`window.__gl[0].getExtension("WEBGL_lose_context").loseContext()`);
  await expect(spriteIn(card)).toBeVisible();
  await expect(card.locator("canvas")).toHaveCount(1);
  await expect(canvas).toBeVisible();
  expect(await gl.live()).toBe(0);
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await canvas.screenshot()).length, { message: "sprite picture size" }).toBeGreaterThan(3_000);

  // Off removes the sprite; the photo is back.
  await toggle3d(card).click();
  await expect(card.locator("canvas")).toHaveCount(0);
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();
});

test("story 30: closing the preview frees the GL context on purpose and does not mount a sprite when that fires webglcontextlost", async ({
  page,
}) => {
  // The host is gone once the preview closes, so a stray sprite could not be seen in the page: count the canvases made instead.
  await page.addInitScript(`(() => {
    window.__sprites = 0;
    const appendChild = Node.prototype.appendChild;
    Node.prototype.appendChild = function (node) {
      if (node.tagName === "CANVAS" && node.dataset.view === "sprite") window.__sprites += 1;
      return appendChild.call(this, node);
    };
  })()`);
  const gl = await recordGlContexts(page);
  const { card, bead } = await open3dCard(page);
  await expect(card.getByRole("img", { name: label3d(bead) })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect.poll(gl.live, { message: "live GL contexts after close" }).toBe(0);
  await page.waitForTimeout(500);
  expect(await page.evaluate<number>("window.__sprites"), "sprites mounted after close").toBe(0);
});

test("story 27: an aborted chunk request brings the photo back with a short message, and the toggle is off again", async ({ page }) => {
  await page.route(REQUEST_3D, (route) => route.abort());
  const { card, bead } = await open3dCard(page);

  await expect(card.getByText(CHUNK_FAILED)).toBeVisible();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();
  await expect(card.locator("canvas")).toHaveCount(0);
  await expect(card.getByRole("status", { name: "Loading 3D view" })).toHaveCount(0);

  // The message belongs to that attempt: pressing again clears it, and with the network back the 3D view loads.
  await page.unroute(REQUEST_3D);
  await toggle3d(card).click();
  await expect(card.getByText(CHUNK_FAILED)).toHaveCount(0);
  await expect(card.getByRole("img", { name: label3d(bead) })).toBeVisible();
});

test("ticket #179: the Materials tab's preview has the same 3D toggle: off by default, load, off and close, and none on a Custom colour", async ({
  page,
}) => {
  const gl = await recordGlContexts(page);
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  await page.getByRole("tab", { name: "Materials" }).click();
  const materials = page.getByRole("tabpanel");
  const info = materials.getByRole("button", { name: `Details of ${bead}` });
  await info.click();
  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(toggle3d(card)).toHaveText("3D");
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();

  // On: the canvas replaces the photo, in the Design's bead size and shape.
  await toggle3d(card).click();
  const canvas = card.getByRole("img", { name: label3d(bead) });
  await expect(canvas).toBeVisible();
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toHaveCount(0);
  expect(await gl.count()).toBe(1);

  // Off: the photo is back and the context is freed.
  await toggle3d(card).click();
  await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "false");
  await expect(canvas).toHaveCount(0);
  await expect(card.getByRole("img", { name: `Photo of ${bead}` })).toBeVisible();
  await expect.poll(gl.live, { message: "live GL contexts after off" }).toBe(0);

  // On again, then close: the canvas goes and the context is freed.
  await toggle3d(card).click();
  await expect(canvas).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(canvas).toHaveCount(0);
  await expect.poll(gl.live, { message: "live GL contexts after close" }).toBe(0);

  // Near miss: a Custom colour's preview has no toggle.
  await materials.getByRole("button", { name: "Details of Red" }).click();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(toggle3d(preview(page, "Red"))).toHaveCount(0);
});

test.describe("3D on touch", () => {
  test.use({ hasTouch: true });

  test("the info button opens the preview and a tap on the toggle starts the 3D view", async ({ page }) => {
    await signUp(page);
    const { id, bead } = await seed(page, uid());
    await openEditor(page, id);

    await page.getByRole("button", { name: `Details of ${bead}` }).tap();
    const card = preview(page, bead);
    await expect(card).toBeVisible();
    await toggle3d(card).tap();
    await expect(card.getByRole("img", { name: label3d(bead) })).toBeVisible();
    await expect(toggle3d(card)).toHaveAttribute("aria-pressed", "true");
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 812 }, isMobile: true });

    test("the toggle's hit area is at least 44 px, and the preview with the bead fits the screen", async ({ page }) => {
      await signUp(page);
      const { id, bead } = await seed(page, uid());
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Palette: / }).click();
      await page.getByRole("button", { name: `Details of ${bead}` }).tap();

      const card = preview(page, bead);
      await expect(card).toBeVisible();
      for (const side of ["width", "height"] as const) {
        await expect.poll(async () => (await toggle3d(card).boundingBox())?.[side], { message: side }).toBeGreaterThanOrEqual(44);
      }
      await toggle3d(card).tap();
      await expect(card.getByRole("img", { name: label3d(bead) })).toBeVisible();
      const box = (await card.boundingBox())!;
      expect(box.x, "left edge").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "right edge").toBeLessThanOrEqual(375);
      expect(await page.evaluate<number>("document.documentElement.scrollWidth"), "page scroll width").toBeLessThanOrEqual(375);
    });

    test("story 13: the canvas lets a vertical swipe scroll (touch-action pan-y), and the box sits inside a 375 px screen", async ({
      page,
    }) => {
      await signUp(page);
      const { id, bead } = await seed(page, uid());
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Palette: / }).click();
      await page.getByRole("button", { name: `Details of ${bead}` }).tap();
      const card = preview(page, bead);
      await toggle3d(card).tap();
      const canvas = card.getByRole("img", { name: label3d(bead) });
      await expect(canvas).toBeVisible();

      expect(await page.evaluate<string>(CANVAS_TOUCH_ACTION)).toBe("pan-y");
      const box = (await canvas.boundingBox())!;
      expect(box.x, "canvas left edge").toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, "canvas right edge").toBeLessThanOrEqual(375);
      expect(
        await page.evaluate<number>("document.documentElement.scrollWidth - window.innerWidth"),
        "sideways scroll",
      ).toBeLessThanOrEqual(0);
    });
  });
});

// Turning (issue #177): the view turns on its own until the first drag or arrow key, never under reduced motion, a sideways
// drag and the left and right arrows turn it around its upright axis. Software GL draws slowly, so each case compares
// pictures of the canvas (a turned bead draws differently, a still one draws the same bytes) rather than reading a frame count.
async function open3d(page: Page) {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);
  await page.getByRole("button", { name: `Details of ${bead}` }).click();
  const card = preview(page, bead);
  await expect(card).toBeVisible();
  await toggle3d(card).click();
  const canvas = card.getByRole("img", { name: label3d(bead) });
  await expect(canvas).toBeVisible();
  return { card, canvas };
}

/** The canvas, drawn: one picture of it, once it has something on it. */
async function picture(canvas: Locator) {
  await expect.poll(async () => (await canvas.screenshot()).length, { message: "canvas picture size" }).toBeGreaterThan(3_000);
  return canvas.screenshot();
}

/** The picture of a canvas that is not turning, once it has stopped changing (a hover or focus style fades in). */
async function settled(canvas: Locator) {
  let last = await picture(canvas);
  await expect
    .poll(
      async () => {
        const next = await canvas.screenshot();
        const same = next.equals(last);
        last = next;
        return same;
      },
      { message: "canvas picture settles" },
    )
    .toBe(true);
  return last;
}

/** True when the canvas draws a different picture within the time `expect.poll` allows. */
async function turnsAway(canvas: Locator, from: Buffer) {
  await expect.poll(async () => (await canvas.screenshot()).equals(from), { message: "canvas still draws the same picture" }).toBe(false);
}

/** True when the canvas draws the same picture twice, `ms` apart. */
async function staysStill(canvas: Locator, ms = 900) {
  const first = await picture(canvas);
  await canvas.page().waitForTimeout(ms);
  return first.equals(await canvas.screenshot());
}

const dragAcross = async (page: Page, canvas: Locator, dx: number, dy: number) => {
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
};

test("story 10: the bead turns on its own when the view opens", async ({ page }) => {
  const { canvas } = await open3d(page);
  await turnsAway(canvas, await picture(canvas));
});

test("stories 11, 14: the first arrow key stops the turning for good, and the canvas takes the focus", async ({ page }) => {
  const { canvas } = await open3d(page);
  await canvas.focus();
  await expect(canvas).toBeFocused();
  await canvas.press("ArrowRight");
  expect(await staysStill(canvas), "still after an arrow key").toBe(true);
  await canvas.press("ArrowLeft");
  expect(await staysStill(canvas), "still after a second arrow key").toBe(true);
});

test("story 14: with reduced motion, right and left arrows turn the bead by one fixed step each way, and other keys do nothing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { canvas } = await open3d(page);
  // Focused, and a key pressed, first: the focus ring shows once the keyboard is in use and is part of the picture, so the
  // picture at the start has it too.
  await canvas.focus();
  await canvas.press("Home");
  const start = await settled(canvas);

  await canvas.press("ArrowRight");
  await turnsAway(canvas, start);
  const right = await canvas.screenshot();
  await canvas.press("ArrowRight");
  await turnsAway(canvas, right);
  // Back by the same steps: the same picture as at the start.
  await canvas.press("ArrowLeft");
  await canvas.press("ArrowLeft");
  await expect.poll(async () => (await canvas.screenshot()).equals(start), { message: "back to the first picture" }).toBe(true);

  // Near misses: a key that is not an arrow, and an arrow that is not left or right.
  for (const key of ["ArrowUp", "ArrowDown", "Home", "a"]) {
    await canvas.press(key);
    expect(await canvas.screenshot(), key).toEqual(start);
  }
});

test("story 17: under reduced motion the bead never turns on its own", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { canvas } = await open3d(page);
  expect(await staysStill(canvas, 1_500), "picture over 1.5 s").toBe(true);
});

test("stories 12, 17: a sideways drag turns the bead, a vertical one does not, and the first drag stops the turning for good", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { canvas } = await open3d(page);
  // The pointer rests on the canvas first, so a hover style is part of the picture at the start too.
  const at = (await canvas.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  const start = await settled(canvas);

  // Near miss: straight up and down leaves the bead alone (it turns around its upright axis only).
  await dragAcross(page, canvas, 0, 60);
  await dragAcross(page, canvas, 0, -60);
  expect(await canvas.screenshot(), "after a vertical drag").toEqual(start);

  await dragAcross(page, canvas, 80, 0);
  await turnsAway(canvas, start);
  const right = await canvas.screenshot();
  await dragAcross(page, canvas, -80, 0);
  await turnsAway(canvas, right);
  expect(await canvas.screenshot(), "dragged back to the start").toEqual(start);
});

test("story 11: with the turning on, a drag stops it", async ({ page }) => {
  const { canvas } = await open3d(page);
  await turnsAway(canvas, await picture(canvas));
  await dragAcross(page, canvas, 40, 0);
  expect(await staysStill(canvas), "still after a drag").toBe(true);
});

test("story 13: the canvas computes touch-action pan-y, and is a tab stop", async ({ page }) => {
  const { canvas } = await open3d(page);
  expect(await page.evaluate<string>(CANVAS_TOUCH_ACTION)).toBe("pan-y");
  await expect(canvas).toHaveAttribute("tabindex", "0");
});

// One popover at a time, and the states the slim row moved into it (issue #240).
const OPEN_PREVIEWS = "[data-preview][data-state=open]";

test("ticket #240: opening another row's preview closes the one the 3D toggle pinned; never two open together", async ({ page }) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  // Row A's preview is pinned by the 3D toggle: it stays when the pointer leaves it.
  await row(page, bead).hover();
  const a = preview(page, bead);
  await expect(a).toBeVisible();
  await a.hover();
  await toggle3d(a).click();
  await expect(toggle3d(a)).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await expect(a).toBeVisible();

  // Hovering row B closes A once B's opens.
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(a).toBeHidden();
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(1);

  // The info button does the same, and a pinned preview is closed by the one that replaces it.
  await page.getByRole("button", { name: `Details of ${bead}` }).click();
  await expect(a).toBeVisible();
  await expect(preview(page, "Red")).toBeHidden();
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(1);
  await toggle3d(a).click();
  await page.getByRole("button", { name: "Details of Red" }).click();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(a).toBeHidden();
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(1);
  // The focus is where the press put it (B's card), not pulled back to the info button of the row that was closed.
  await expect(preview(page, "Red")).toBeFocused();

  // Escape still closes the one that is open, and the focus goes back to its info button.
  await page.keyboard.press("Escape");
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Details of Red" })).toBeFocused();
});

/** A catalog bead at 100 beads per gram, with `stock` grams linked as a stock item (none when null). */
async function catalogBead(page: Page, name: string, code: string, size: string, stock: number | null) {
  const beadId = await createdId(page, "/catalog/new", {
    intent: "create",
    name,
    brand: "TOHO",
    manufacturerCode: code,
    sizeLabel: size,
    beadsPerGram: "100",
    unit: "g",
    colorHex: "#2980b9",
  });
  if (stock != null) {
    const itemId = await createdId(page, "/items/new", { intent: "create", name: `Stock ${name}`, unit: "g", quantity: String(stock) });
    const linked = await page.request.post(`/catalog/${beadId}`, { form: { intent: "linkItem", itemId } });
    expect(linked.status(), "link stock").toBeLessThan(400);
  }
  return beadId;
}

/**
 * A 20 x 20 loom (11/0) with 20 painted cells per colour of four catalog beads and a custom colour, at 100 beads per gram, so each
 * bead needs 0.2 g: one short of stock (0.05 g), one of another size (15/0), one archived, one with no stock item.
 */
async function seedStates(page: Page, tag: string) {
  const bead = (name: string, size: string, stock: number | null) =>
    catalogBead(page, name, `ST-${tag}-${name.split(" ")[0]}`, size, stock);
  const names = { short: `Short ${tag}`, other: `Other ${tag}`, archived: `Old ${tag}`, none: `Bare ${tag}` };
  const ids = {
    short: await bead(names.short, "11/0", 0.05),
    other: await bead(names.other, "15/0", 50),
    archived: await bead(names.archived, "11/0", 50),
    none: await bead(names.none, "11/0", null),
  };
  const archive = await page.request.post(`/catalog/${ids.archived}`, { form: { intent: "archive" } });
  expect(archive.status(), "archive").toBeLessThan(400);

  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `States ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "20",
    rows: "20",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "bead", beadId: ids.short, symbol: "A" },
    { kind: "bead", beadId: ids.other, symbol: "B" },
    { kind: "bead", beadId: ids.archived, symbol: "C" },
    { kind: "bead", beadId: ids.none, symbol: "D" },
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "E" },
  ];
  const grid = ["0", "1", "2", "3", "4"].map((c) => c.repeat(20)).join("") + "0".repeat(300);
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 20, rows: 20, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return { id, names };
}

test("ticket #240: the details the slim row dropped are in the popover, each state named by a badge", async ({ page }) => {
  await signUp(page);
  const { id, names } = await seedStates(page, uid());
  await openEditor(page, id);

  const cases: [string, string, string[]][] = [
    [names.short, "Short", ["Other size", "Archived", "Not in stock"]],
    [names.other, "Other size · 15/0", ["Short", "Archived", "Not in stock"]],
    [names.archived, "Archived", ["Short", "Other size", "Not in stock"]],
    [names.none, "Not in stock", ["Short", "Other size", "Archived"]],
  ];
  for (const [name, badge, absent] of cases) {
    await row(page, name).hover();
    const card = preview(page, name);
    await expect(card).toBeVisible();
    const status = card.locator("[data-preview-status]");
    await expect(status, name).toContainText(badge);
    // Near misses: a state the bead does not have is not named.
    for (const other of absent) await expect(status, `${name} has no "${other}"`).not.toContainText(other);
    await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(1);
  }

  // The other-size badge says why, in words.
  await row(page, names.other).hover();
  await expect(preview(page, names.other).locator("[data-preview-status]")).toContainText("This bead is 15/0. The design uses 11/0.");

  // A custom colour has none of them.
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(preview(page, "Red").locator("[data-preview-status]")).toHaveCount(0);
});

test("ticket #240: the radio says every state in words, 'Not in stock' (no icon) included, and no state it does not have", async ({
  page,
}) => {
  await signUp(page);
  const { id, names } = await seedStates(page, uid());
  await openEditor(page, id);
  const radio = (name: string) => row(page, name).getByRole("radio");

  await expect(radio(names.none)).toHaveAccessibleName(/Not in stock/);
  await expect(row(page, names.none).locator("[data-palette-status]")).toHaveCount(0);
  await expect(radio(names.short)).toHaveAccessibleName(/Short/);
  await expect(radio(names.other)).toHaveAccessibleName(/Other size · 15\/0/);
  await expect(radio(names.archived)).toHaveAccessibleName(/Archived/);
  // Near misses: a bead with its stock linked is not "not in stock", and the plain custom colour has no state word.
  await expect(radio(names.short)).not.toHaveAccessibleName(/Not in stock/);
  await expect(radio(names.other)).not.toHaveAccessibleName(/Not in stock/);
  await expect(radio("Red")).not.toHaveAccessibleName(/Not in stock|Short|Archived|Other size/);
});

// A row that goes away takes its preview with it (the cleanup in `BeadPreviewRow`). Its popover leaves the page with the row
// either way, so the check that can fail is on the store the rows share: read from the app's own module (the dev server
// serves one instance of it by this path, which the "not null while open" line below proves).
const storeOpenId = (page: Page) =>
  page.evaluate<string | null>("import('/app/components/designer/preview-open.ts').then((m) => m.openPreviewId())");

test("ticket #240: a row removed with ×, its preview open from keyboard focus or from hover, leaves no preview open", async ({ page }) => {
  await signUp(page);
  // Nothing painted, so × removes at once (a colour in use asks first, and the dialog would take the focus and close the preview).
  const { id, bead } = await seed(page, uid(), false);
  await openEditor(page, id);
  const remove = (name: string) => row(page, name).getByRole("button", { name: new RegExp(`^Remove ${name}`) });

  // Opened by the keyboard's focus on ×; Enter removes the row.
  await page.keyboard.press("Tab");
  await remove(bead).focus();
  await expect(preview(page, bead)).toBeVisible();
  expect(await storeOpenId(page), "the store names the open row").not.toBeNull();
  await page.keyboard.press("Enter");
  await expect(row(page, bead)).toHaveCount(0);
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(0);
  expect(await storeOpenId(page), "the store after the row went").toBeNull();

  // Opened by hover (the last row, so no other row comes under the pointer), removed from the keyboard.
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  expect(await storeOpenId(page)).not.toBeNull();
  await remove("Red").focus();
  await page.keyboard.press("Enter");
  await expect(row(page, "Red")).toHaveCount(0);
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(0);
  expect(await storeOpenId(page), "the store after the hovered row went").toBeNull();
});

test("ticket #240: a preview pinned from the keyboard and closed by another row's gives the focus back to its info button", async ({
  page,
}) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);

  // Pinned with the keyboard: the focus is in the card.
  await page.keyboard.press("Tab");
  const info = page.getByRole("button", { name: `Details of ${bead}` });
  await info.focus();
  await page.keyboard.press("Enter");
  await expect(preview(page, bead)).toBeFocused();

  // Another row's preview opens (by hover) and closes it: the focus would be lost with the card, so it goes to its button.
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(preview(page, bead)).toBeHidden();
  await expect(info).toBeFocused();
  // Giving it back must not reopen the first row's preview over the one the user is on.
  await page.waitForTimeout(700);
  await expect(preview(page, "Red")).toBeVisible();
  await expect(preview(page, bead)).toBeHidden();
  await expect(page.locator(OPEN_PREVIEWS)).toHaveCount(1);
});

test("ticket #240: near misses for the focus giving-back: the focus the user left the card for, or put in the new card, stays", async ({
  page,
}) => {
  await signUp(page);
  const { id, bead } = await seed(page, uid());
  await openEditor(page, id);
  const info = page.getByRole("button", { name: `Details of ${bead}` });

  // The focus is nowhere in the card (it was dropped to the page): closing the card has no focus to give back.
  await info.click();
  await expect(preview(page, bead)).toBeFocused();
  await page.evaluate("document.activeElement.blur()");
  await row(page, "Red").hover();
  await expect(preview(page, "Red")).toBeVisible();
  await expect(preview(page, bead)).toBeHidden();
  await expect(info).not.toBeFocused();

  // The press that opened the other row's preview put the focus in its card: it stays there.
  // (Each look comes after the closing card's exit is over: that is when a focus would be given back, late, over the new card's.)
  await page.getByRole("button", { name: "Details of Red" }).click();
  await expect(preview(page, "Red")).toBeFocused();
  await info.click();
  await expect(preview(page, bead)).toBeVisible();
  await expect(preview(page, "Red")).toBeHidden();
  await page.waitForTimeout(500);
  await expect(preview(page, bead)).toBeFocused();
  await page.getByRole("button", { name: "Details of Red" }).click();
  await expect(preview(page, bead)).toBeHidden();
  await page.waitForTimeout(500);
  await expect(preview(page, "Red")).toBeFocused();
});

/**
 * The row's own boxes: criterion 1 of issue #240 (the name, the count, the status icon and the controls never overlap, and
 * the name keeps room) is the one a layout change breaks without a word. Names are long, so the old row had overlapped.
 */
async function seedLongRows(page: Page, tag: string) {
  const names = {
    short: `Toho Round Metallic Iris Purple Rainbow ${tag}`,
    other: `Miyuki Delica Silver Lined Crystal ${tag}`,
    archived: `Preciosa Charlotte Gold ${tag}`,
    both: `Toho Round Transparent Rainbow Frosted Light Topaz ${tag}`,
  };
  const ids = {
    short: await catalogBead(page, names.short, `LR-${tag}-1`, "11/0", 0.2),
    other: await catalogBead(page, names.other, `LR-${tag}-2`, "15/0", 50),
    archived: await catalogBead(page, names.archived, `LR-${tag}-3`, "11/0", 50),
    both: await catalogBead(page, names.both, `LR-${tag}-4`, "15/0", 0.1),
  };
  const archive = await page.request.post(`/catalog/${ids.archived}`, { form: { intent: "archive" } });
  expect(archive.status(), "archive").toBeLessThan(400);

  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name: `Rows ${tag}`,
    stitch: "loom",
    bead: "round-11",
    cols: "20",
    rows: "20",
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "bead", beadId: ids.short, symbol: "A" },
    { kind: "bead", beadId: ids.other, symbol: "B" },
    { kind: "bead", beadId: ids.archived, symbol: "C" },
    { kind: "bead", beadId: ids.both, symbol: "D" },
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "E" },
  ];
  // 80 cells per colour: 0.8 g each at 100 beads per gram.
  const grid = ["0", "1", "2", "3", "4"].map((c) => c.repeat(80)).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols: 20, rows: 20, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return { id, names };
}

type Box = { x: number; y: number; width: number; height: number };

/** Every part of a row that must keep its own room: the name, the count, the status icon, and each control (not the radio itself). */
async function rowParts(li: Locator) {
  const parts: Record<string, Box> = {};
  const add = async (key: string, target: Locator) => {
    const box = await target.boundingBox();
    if (box) parts[key] = box;
  };
  await add("name", li.locator("[data-palette-name]"));
  await add("count", li.locator("[data-palette-count]"));
  await add("icon", li.locator("[data-palette-status]"));
  const controls = li.locator("button:not([role=radio])");
  for (let i = 0; i < (await controls.count()); i++) await add(`control ${i}`, controls.nth(i));
  return parts;
}

/** The pairs of parts whose boxes share more than half a pixel in both directions. */
function overlapping(parts: Record<string, Box>): string[] {
  const keys = Object.keys(parts);
  const found: string[] = [];
  for (const [i, a] of keys.entries()) {
    for (const b of keys.slice(i + 1)) {
      const p = parts[a];
      const q = parts[b];
      const across = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x);
      const down = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
      if (across > 0.5 && down > 0.5) found.push(`${a} / ${b}`);
    }
  }
  return found;
}

// The stylist measured the old row's name at about 0 to 40 px at 375 px on touch. The floors are the least the slim row keeps
// (the name is cut at two lines, never to nothing); measured here it is 65.9 px at 1024, 97.9 px at 1280 and 41.9 px at 375.
const ROW_WIDTHS = [
  { label: "1024 px, mouse", viewport: { width: 1024, height: 800 }, touch: false, minName: 60 },
  { label: "1280 px, mouse", viewport: { width: 1280, height: 800 }, touch: false, minName: 60 },
  { label: "375 px, touch", viewport: { width: 375, height: 812 }, touch: true, minName: 40 },
];

for (const width of ROW_WIDTHS) {
  test.describe(`ticket #240, criterion 1, ${width.label}`, () => {
    test.use({ viewport: width.viewport, hasTouch: width.touch, isMobile: width.touch });

    test("no two of a row's name, count, status icon and controls overlap, and the name keeps its room", async ({ page }) => {
      await signUp(page);
      const { id, names } = await seedLongRows(page, uid());
      await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
      if (width.touch) await page.getByRole("button", { name: /^Palette: / }).click();

      // The rows: a long name short of stock, another size, archived, and a long name both short and of another size.
      for (const name of Object.values(names)) {
        await expect(async () => {
          const parts = await rowParts(row(page, name));
          // Not vacuous: each of these rows has a status icon, and the five controls.
          expect(Object.keys(parts), `${name}: parts found`).toEqual(expect.arrayContaining(["name", "count", "icon", "control 4"]));
          expect(overlapping(parts), `${name}: overlapping parts`).toEqual([]);
          expect(parts.name.width, `${name}: name width`).toBeGreaterThanOrEqual(width.minName);
        }, name).toPass({ timeout: 10_000 });
      }
      // The narrowest name of these rows, kept in the report: the figures in DESIGN.md's "Palette row" come from here.
      const widths = await Promise.all(Object.values(names).map(async (n) => (await rowParts(row(page, n))).name.width));
      test.info().annotations.push({ type: "name width", description: `${width.label}: ${Math.min(...widths).toFixed(1)} px` });
    });
  });
}
