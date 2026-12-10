import { expect, type Locator, type Page, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// The Design 3D view (issue #203, spec #201, ADR 0014): the ⋮ menu opens a full-screen dialog drawing the loom grid in 3D.
// Headless Chromium gets WebGL2 from Playwright's own `--enable-unsafe-swiftshader` default (never drop it from the launch
// args). Software GL is slow, so these wait for the canvas and its label, or poll its pixels.

/** In dev the lazy chunk and the GL code it shares are requested by source path, and OGL by its optimised dependency. */
const REQUEST_3D = /design-3d\.client|bead-gl\.client|\/ogl[./?-]/;

const COLS = 12;
const ROWS = 20;

/** A design (loom unless told otherwise) with a red upper half and a blue lower half (or no bead at all), made through the app's own routes. */
async function seedDesign(
  page: Page,
  { empty = false, stitch = "loom", cols = COLS, rows = ROWS } = {},
): Promise<{ id: string; name: string }> {
  const name = `Bransoletka ${uid()}`;
  const created = await page.request.post("/designs/new", {
    form: { intent: "create", name, stitch, bead: "cyl-11", cols: String(cols), rows: String(rows), wristCm: "16,5" },
    maxRedirects: 0,
  });
  expect(created.status(), `create: ${created.status()}`).toBeLessThan(400);
  const id = (created.headers().location ?? "").split("?")[0].split("/").pop() ?? "";
  expect(id).not.toBe("");

  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const palette = [
    { kind: "custom", hex: "#c0392b", label: "Red", symbol: "A" },
    { kind: "custom", hex: "#2980b9", label: "Blue", symbol: "B" },
  ];
  const grid = Array.from({ length: cols * rows }, (_, i) => (empty ? "." : i < (cols * rows) / 2 ? "0" : "1")).join("");
  const saved = await page.request.post(`/designs/${id}/save`, { data: { revision, cols, rows, grid, mask: null, palette } });
  expect(saved.status(), "save grid").toBe(200);
  return { id, name };
}

const more = (page: Page) => page.getByRole("button", { name: "More actions" });
const dialog3d = (page: Page) => page.getByRole("dialog", { name: "3D view" });
const canvas3d = (page: Page, name: string) => dialog3d(page).getByRole("img", { name: `${name} in 3D, Flat` });

async function openEditor(page: Page, id: string) {
  // The dev server may reload the page once while it optimises dependencies on a cold start (see `signUp`); load again.
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more(page)).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

async function open3dView(page: Page) {
  await more(page).click();
  await page.getByRole("menuitem", { name: "3D view" }).click();
  await expect(dialog3d(page)).toBeVisible();
}

/** How many clearly red and clearly blue pixels the canvas shows on screen. */
async function colourPixels(page: Page, canvas: Locator) {
  const png = (await canvas.screenshot()).toString("base64");
  // A string, as in bead-mode.spec.ts: the e2e project has no DOM types.
  return page.evaluate<{ red: number; blue: number }>(`(async () => {
    const image = new Image();
    image.src = "data:image/png;base64,${png}";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const d = ctx.getImageData(0, 0, image.width, image.height).data;
    let red = 0;
    let blue = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] > d[i + 1] + 60 && d[i] > d[i + 2] + 60) red++;
      if (d[i + 2] > d[i] + 60 && d[i + 2] > d[i + 1] + 20) blue++;
    }
    return { red, blue };
  })()`);
}

test("stories 1, 2, 4, 33: the item after Share image opens a full-screen drawing, and only then loads 3D code", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (REQUEST_3D.test(r.url())) requests.push(r.url());
  });
  await signUp(page);
  const { id, name } = await seedDesign(page);
  await openEditor(page, id);

  await more(page).click();
  const items = (await page.getByRole("menuitem").allTextContents()).map((text) => text.trim());
  expect(items[items.indexOf("Share image") + 1], "the item right after Share image").toBe("3D view");
  expect(requests, "requests for 3D code before the dialog opens").toEqual([]);

  await page.getByRole("menuitem", { name: "3D view" }).click();
  await expect(canvas3d(page, name)).toBeVisible();
  // Near miss for the filter itself: opening the dialog does request the chunk.
  expect(requests.some((url) => url.includes("design-3d.client"))).toBe(true);

  // Full screen: the dialog covers the viewport (polled past its opening animation).
  const viewport = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = (await dialog3d(page).boundingBox())!;
      return [box.x, box.y, box.width, box.height].map(Math.round);
    })
    .toEqual([0, 0, viewport.width, viewport.height]);

  // Both Palette entries are drawn in their colours.
  await expect.poll(async () => (await colourPixels(page, canvas3d(page, name))).red).toBeGreaterThan(100);
  await expect.poll(async () => (await colourPixels(page, canvas3d(page, name))).blue).toBeGreaterThan(100);
});

test("stories 27, 28, 29: Esc closes the 3D view, frees its GL context and returns focus to More actions", async ({ page }) => {
  await page.addInitScript(`(() => {
    window.__gl = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const context = getContext.apply(this, args);
      if (args[0] === "webgl2" && context) window.__gl.push(context);
      return context;
    };
  })()`);
  const contexts = () =>
    page.evaluate<{ made: number; live: number }>(
      "({ made: window.__gl.length, live: window.__gl.filter((gl) => !gl.isContextLost()).length })",
    );
  await signUp(page);
  const { id, name } = await seedDesign(page);
  await openEditor(page, id);

  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();
  expect(await contexts()).toEqual({ made: 1, live: 1 });

  await page.keyboard.press("Escape");
  await expect(dialog3d(page)).toBeHidden();
  await expect(page.locator(`canvas[aria-label="${name} in 3D, Flat"]`)).toHaveCount(0);
  await expect.poll(async () => (await contexts()).live).toBe(0);
  await expect(more(page)).toBeFocused();

  // It opens again, with one new context.
  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();
  expect(await contexts()).toEqual({ made: 2, live: 1 });
});

test("story 3, Q9: the 3D view draws the grid as it is on screen, unsaved edits included", async ({ page }) => {
  await signUp(page);
  const { id, name } = await seedDesign(page, { empty: true });
  // No save gets through, so whatever the 3D view shows of the edit comes from the editor's memory.
  await page.route(`**/designs/${id}/save`, (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await openEditor(page, id);

  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();
  // Every cell is empty: all gaps, no bead.
  expect(await colourPixels(page, canvas3d(page, name))).toEqual({ red: 0, blue: 0 });
  await page.keyboard.press("Escape");
  await expect(dialog3d(page)).toBeHidden();

  // One click with the Pencil paints a cell in the first colour, red.
  const grid = page.getByRole("img", { name: /Bead grid/ });
  await expect(grid).toBeVisible();
  const box = (await grid.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await open3dView(page);
  await expect.poll(async () => (await colourPixels(page, canvas3d(page, name))).red).toBeGreaterThan(20);
});

/**
 * A loom Design with one vertical stripe per Finish, the see-through one in the middle of the Palette and 3 columns wide,
 * and a Custom colour 1 column wide.
 */
async function seedFinishes(page: Page): Promise<{ id: string; name: string }> {
  const tag = uid();
  const stripes = [
    { finish: "matte", colorHex: "#c0392b", cols: 2 },
    { finish: "metallic", colorHex: "#b8860b", cols: 2 },
    { finish: "transparent", colorHex: "#2980b9", cols: 3 },
    { finish: "silver-lined", colorHex: "#27ae60", cols: 2 },
    { finish: "ab", colorHex: "#8e44ad", cols: 2 },
  ];
  const palette: object[] = [];
  for (const [i, { finish, colorHex }] of stripes.entries()) {
    const beadId = await createdId(page, "/catalog/new", {
      intent: "create",
      name: `${finish} ${tag}`,
      brand: "TOHO",
      manufacturerCode: `TR-${i}-${tag}`,
      sizeLabel: "11/0",
      shape: "cylinder",
      finish,
      colorHex,
      unit: "g",
    });
    palette.push({ kind: "bead", beadId, symbol: "ABCDE"[i] });
  }
  palette.push({ kind: "custom", hex: "#7f8c8d", label: "Grey", symbol: "F" });
  const row = [...stripes, { cols: 1 }].map((s, i) => String(i).repeat(s.cols)).join("");

  const name = `Finishes ${tag}`;
  const id = await createdId(page, "/designs/new", {
    intent: "create",
    name,
    stitch: "loom",
    bead: "cyl-11",
    cols: String(row.length),
    rows: String(ROWS),
    wristCm: "16,5",
  });
  const { revision } = (await (await page.request.get(`/designs/${id}/save`)).json()) as { revision: string };
  const saved = await page.request.post(`/designs/${id}/save`, {
    data: { revision, cols: row.length, rows: ROWS, grid: row.repeat(ROWS), mask: null, palette },
  });
  expect(saved.status(), "save grid").toBe(200);
  return { id, name };
}

test("stories 7, 9, Q6: opaque beads draw first, the see-through ones blended after them, one program per draw pass", async ({ page }) => {
  // Counts the programs the 3D view links, and notes the GL state of every instanced draw since the last clear.
  await page.addInitScript(`(() => {
    window.__programs = 0;
    window.__frame = [];
    const gl = WebGL2RenderingContext.prototype;
    const { createProgram, clear, drawElementsInstanced } = gl;
    gl.createProgram = function () {
      window.__programs++;
      return createProgram.call(this);
    };
    gl.clear = function (mask) {
      window.__frame = [];
      return clear.call(this, mask);
    };
    gl.drawElementsInstanced = function (...args) {
      window.__frame.push({
        beads: args[4],
        blend: this.isEnabled(this.BLEND),
        depthWrite: this.getParameter(this.DEPTH_WRITEMASK),
        cull: this.getParameter(this.CULL_FACE_MODE) === this.FRONT ? "front" : "back",
      });
      return drawElementsInstanced.apply(this, args);
    };
  })()`);
  await signUp(page);
  const { id, name } = await seedFinishes(page);
  await openEditor(page, id);

  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();

  type Draw = { beads: number; blend: boolean; depthWrite: boolean; cull: "front" | "back" };
  const frame = () => page.evaluate<Draw[]>("window.__frame");
  await expect.poll(async () => (await frame()).length).toBeGreaterThan(0);
  const draws = await frame();
  const solid = { blend: false, depthWrite: true, cull: "back" };
  // The five opaque entries (four Finishes of 40 beads and the Custom colour of 20), in any order among themselves.
  expect(draws.slice(0, 5).map(({ beads, ...state }) => state)).toEqual(Array(5).fill(solid));
  expect(
    draws
      .slice(0, 5)
      .map((d) => d.beads)
      .sort((a, b) => a - b),
  ).toEqual([20, 40, 40, 40, 40]);
  // Then the see-through entry's 60 beads: far walls, near walls, both blended without writing depth.
  expect(draws.slice(5)).toEqual([
    { beads: 60, blend: true, depthWrite: false, cull: "front" },
    { beads: 60, blend: true, depthWrite: false, cull: "back" },
  ]);
  expect(await page.evaluate<number>("window.__programs"), "GL programs: opaque, far walls, near walls").toBe(3);
});

for (const work of [
  { stitch: "peyote", cols: COLS, rows: ROWS },
  { stitch: "brick", cols: COLS, rows: ROWS },
  { stitch: "stringing", cols: 1, rows: 24 },
]) {
  test(`stories 11, 12, 13: the 3D view opens and draws a ${work.stitch} Design`, async ({ page }) => {
    await signUp(page);
    const { id, name } = await seedDesign(page, work);
    await openEditor(page, id);

    await open3dView(page);
    await expect(canvas3d(page, name)).toBeVisible();
    await expect.poll(async () => (await colourPixels(page, canvas3d(page, name))).red).toBeGreaterThan(100);
    await expect.poll(async () => (await colourPixels(page, canvas3d(page, name))).blue).toBeGreaterThan(100);
  });
}
