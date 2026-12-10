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

test("story 30, Q7: a Design above 5 000 cells draws the coarser bead, a small one the finer, uploaded once", async ({ page }) => {
  // Notes how many indices the bead of each instanced draw has, and counts the GL buffers made.
  await page.addInitScript(`(() => {
    window.__indices = [];
    window.__buffers = 0;
    const gl = WebGL2RenderingContext.prototype;
    const { createBuffer, drawElementsInstanced } = gl;
    gl.createBuffer = function () {
      window.__buffers++;
      return createBuffer.call(this);
    };
    gl.drawElementsInstanced = function (...args) {
      window.__indices.push(args[1]);
      return drawElementsInstanced.apply(this, args);
    };
  })()`);
  await signUp(page);
  const beadTriangles = async (size: { cols: number; rows: number }) => {
    const { id, name } = await seedDesign(page, size);
    await openEditor(page, id);
    await open3dView(page);
    await expect(canvas3d(page, name)).toBeVisible();
    await expect.poll(() => page.evaluate<number>("window.__indices.length"), { timeout: 30_000 }).toBeGreaterThan(0);
    return page.evaluate<number[]>("[...new Set(window.__indices)].map((n) => n / 3)");
  };

  expect(await beadTriangles({ cols: COLS, rows: ROWS })).toEqual([416]);
  // The bead's positions, normals and indices once, then the centres and turns of each of the two Palette entries.
  expect(await page.evaluate<number>("window.__buffers"), "GL buffers").toBe(3 + 2 * 2);
  // 40 x 130 = 5 200 cells.
  expect(await beadTriangles({ cols: 40, rows: 130 })).toEqual([108]);
});

const HINT = "Drag or use arrow keys to rotate. Scroll, pinch or press + and - to zoom.";
const resetView = (page: Page) => dialog3d(page).getByRole("button", { name: "Reset view" });

/** The drawing as it is on screen: how many pixels are red or blue, and how wide and tall the box round them is. */
async function drawing(page: Page, canvas: Locator) {
  const png = (await canvas.screenshot()).toString("base64");
  return page.evaluate<{ pixels: number; width: number; height: number }>(`(async () => {
    const image = new Image();
    image.src = "data:image/png;base64,${png}";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const d = ctx.getImageData(0, 0, image.width, image.height).data;
    let pixels = 0, left = image.width, right = -1, top = image.height, bottom = -1;
    for (let i = 0; i < d.length; i += 4) {
      const red = d[i] > d[i + 1] + 60 && d[i] > d[i + 2] + 60;
      const blue = d[i + 2] > d[i] + 60 && d[i + 2] > d[i + 1] + 20;
      if (!red && !blue) continue;
      const x = (i / 4) % image.width;
      const y = Math.floor(i / 4 / image.width);
      pixels++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { pixels, width: Math.max(0, right - left + 1), height: Math.max(0, bottom - top + 1) };
  })()`);
}

/** Opens the 3D view of a new Design and waits for its first picture. */
async function openDrawn(page: Page) {
  await signUp(page);
  const { id, name } = await seedDesign(page);
  await openEditor(page, id);
  await open3dView(page);
  const canvas = canvas3d(page, name);
  await expect.poll(async () => (await drawing(page, canvas)).pixels).toBeGreaterThan(200);
  return { canvas, start: await drawing(page, canvas) };
}

test("stories 19, 20, 23, 24, 25: drag and wheel move the view, which never moves by itself, and Reset view restores it", async ({
  page,
}) => {
  const { canvas, start } = await openDrawn(page);
  await expect(dialog3d(page).getByText(HINT)).toBeVisible();
  // The strip stands upright, as in the editor.
  expect(start.height).toBeGreaterThan(start.width);
  // No automatic turning: half a second later the picture is the same.
  await page.waitForTimeout(500);
  expect(await drawing(page, canvas)).toEqual(start);

  const box = (await canvas.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 180, y, { steps: 5 });
  await page.mouse.up();
  // Turned about 60 degrees: the strip looks narrower.
  await expect.poll(async () => (await drawing(page, canvas)).width).toBeLessThan(start.width * 0.8);

  await resetView(page).click();
  await expect.poll(() => drawing(page, canvas)).toEqual(start);

  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await drawing(page, canvas)).pixels).toBeGreaterThan(start.pixels * 1.5);
  await resetView(page).click();
  await expect.poll(() => drawing(page, canvas)).toEqual(start);
});

test("stories 21, 22: on the focused canvas arrows turn and tilt, and + and - zoom, a Shift-typed + included", async ({ page }) => {
  const { canvas, start } = await openDrawn(page);
  await canvas.focus();
  const press = async (key: string, times = 1) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  const width = async () => (await drawing(page, canvas)).width / start.width;
  const height = async () => (await drawing(page, canvas)).height / start.height;
  const size = async () => (await drawing(page, canvas)).pixels / start.pixels;

  await press("ArrowRight", 4);
  await expect.poll(width).toBeLessThan(0.8);
  await press("ArrowLeft", 4);
  await expect.poll(width).toBeGreaterThan(0.97);

  await press("ArrowDown", 4);
  await expect.poll(height).toBeLessThan(0.8);
  await press("ArrowUp", 4);
  await expect.poll(height).toBeGreaterThan(0.97);

  // Shift and the = key type + on a US layout.
  await press("Shift+Equal");
  await expect.poll(size).toBeGreaterThan(1.3);
  await press("-");
  await expect.poll(size).toBeLessThan(1.05);
  await press("NumpadAdd");
  await expect.poll(size).toBeGreaterThan(1.3);
  await press("NumpadSubtract");
  await expect.poll(size).toBeLessThan(1.05);
});

test.describe("on a 375 px phone", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("story 26: the dialog fits with no sideways scroll, and a pinch zooms the view, not the page", async ({ page }) => {
    const { canvas, start } = await openDrawn(page);
    await expect(dialog3d(page).getByText(HINT)).toBeVisible();
    const fit = await page.evaluate<{ page: number; content: number; touchAction: string }>(`(() => {
      const content = document.querySelector('[role="dialog"]');
      return {
        page: document.documentElement.scrollWidth,
        content: content.scrollWidth - content.clientWidth,
        touchAction: getComputedStyle(content).touchAction,
      };
    })()`);
    expect(fit).toEqual({ page: 375, content: 0, touchAction: "none" });

    const reset = (await resetView(page).boundingBox())!;
    expect(reset.height, "Reset view hit height on touch").toBeGreaterThanOrEqual(44);
    expect(reset.x).toBeGreaterThanOrEqual(0);
    expect(reset.x + reset.width).toBeLessThanOrEqual(375);
    expect(reset.y + reset.height).toBeLessThanOrEqual(667);

    // Two fingers moving apart, as real touch events.
    const box = (await canvas.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const cdp = await page.context().newCDPSession(page);
    const fingers = (type: "touchStart" | "touchMove", spread: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: [
          { x: x - spread, y, id: 1 },
          { x: x + spread, y, id: 2 },
        ],
      });
    await fingers("touchStart", 30);
    for (const spread of [40, 50, 60]) await fingers("touchMove", spread);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await drawing(page, canvas)).pixels).toBeGreaterThan(start.pixels * 1.5);
    expect(await page.evaluate<number>("window.visualViewport.scale")).toBe(1);

    await resetView(page).tap();
    await expect.poll(() => drawing(page, canvas)).toEqual(start);
  });

  test("story 15: the Flat / Worn choices are a touch's size, on the screen, and switch the view on a tap", async ({ page }) => {
    test.slow(); // Draws Worn: see `BRACELET_ROWS`.
    await signUp(page);
    const { id, name } = await seedDesign(page, { rows: BRACELET_ROWS });
    await openEditor(page, id);
    await open3dView(page);
    await expect(canvas3d(page, name)).toBeVisible();

    for (const choice of ["Flat", "Worn"] as const) {
      const box = (await modeChoice(page, choice).boundingBox())!;
      expect(box.height, `${choice} hit height on touch`).toBeGreaterThanOrEqual(44);
      expect(box.width, `${choice} hit width on touch`).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.y + box.height).toBeLessThanOrEqual(667);
    }
    await modeChoice(page, "Worn").tap();
    await expect(wornCanvas(page, name)).toBeVisible();
    expect(await page.evaluate<number>("document.documentElement.scrollWidth")).toBe(375);
  });
});

/**
 * 100 rows of 1.6 mm make 16 cm of beadwork, a bracelet's length. A test that draws that many beads Worn calls `test.slow()`:
 * headless Chromium draws them in software, and beside other workers that outlasts the default 30 s (alone, about 7 s).
 */
const BRACELET_ROWS = 100;
const modeChoice = (page: Page, name: "Flat" | "Worn") => dialog3d(page).getByRole("radio", { name });
const wornCanvas = (page: Page, name: string) => dialog3d(page).getByRole("img", { name: `${name} in 3D, Worn` });

test("stories 14, 15, 23, 27: opens in Flat every time; Worn rolls the same view into a ring, and Reset view is per mode", async ({
  page,
}) => {
  test.slow();
  await signUp(page);
  const { id, name } = await seedDesign(page, { rows: BRACELET_ROWS });
  await openEditor(page, id);
  await open3dView(page);
  const flat = canvas3d(page, name);
  const worn = wornCanvas(page, name);
  await expect(modeChoice(page, "Flat")).toBeChecked();
  await expect.poll(async () => (await drawing(page, flat)).pixels).toBeGreaterThan(200);
  const flatStart = await drawing(page, flat);
  expect(flatStart.height, "the strip stands upright").toBeGreaterThan(flatStart.width * 3);
  // Marks the canvas, to tell a re-laid view from a new one.
  await page.evaluate(`document.querySelector('canvas[data-view]').dataset.first = "yes"`);

  await modeChoice(page, "Worn").click();
  await expect(modeChoice(page, "Worn")).toBeChecked();
  await expect(worn).toBeVisible();
  await expect(flat).toHaveCount(0);
  await expect(worn).toHaveAttribute("data-first", "yes");
  // A ring seen from a little above: wider than it is tall.
  await expect.poll(async () => (await drawing(page, worn)).width / (await drawing(page, worn)).height).toBeGreaterThan(1.1);
  const wornStart = await drawing(page, worn);

  const box = (await worn.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await drawing(page, worn)).pixels).toBeGreaterThan(wornStart.pixels * 1.5);
  await resetView(page).click();
  await expect.poll(() => drawing(page, worn)).toEqual(wornStart);

  // Back to Flat: its own start, whatever was done in Worn, and Reset view goes there too.
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -300);
  await modeChoice(page, "Flat").click();
  await expect.poll(() => drawing(page, flat)).toEqual(flatStart);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await drawing(page, flat)).pixels).toBeGreaterThan(flatStart.pixels * 1.5);
  await resetView(page).click();
  await expect.poll(() => drawing(page, flat)).toEqual(flatStart);

  // Pressing the chosen mode again leaves it chosen.
  await modeChoice(page, "Flat").click();
  await expect(modeChoice(page, "Flat")).toBeChecked();

  // The mode is not remembered.
  await modeChoice(page, "Worn").click();
  await expect(worn).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog3d(page)).toBeHidden();
  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();
  await expect(modeChoice(page, "Flat")).toBeChecked();
});

test("story 18: a brick Design with Fringe is offered no Worn", async ({ page }) => {
  await signUp(page);
  const name = `Kolczyk ${uid()}`;
  // Only an imported Design file or the editor's control make a Fringe; the import is the shorter way.
  await page.goto("/designs", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Import design file" })).toBeEnabled();
  const file = {
    format: "cimelia-design",
    version: 2,
    name,
    stitch: "brick",
    bead: "round-11",
    cols: 4,
    rows: 5,
    drop: 1,
    fringeRows: 2,
    grid: "01010101010101010101",
    mask: null,
    palette: [
      { kind: "custom", symbol: "A", hex: "#c0392b", label: "Red" },
      { kind: "custom", symbol: "B", hex: "#2980b9", label: "Blue" },
    ],
    wrist: 16.5,
    ease: 1.5,
    clasp: 12,
    cord: null,
    collection: null,
  };
  await page.locator('input[type="file"]').setInputFiles({
    name: "fringe.cimelia.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/);
  await expect(more(page)).toBeVisible();

  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();
  await expect(modeChoice(page, "Worn")).toHaveCount(0);
});

for (const work of [
  { stitch: "peyote", cols: COLS, rows: BRACELET_ROWS },
  { stitch: "brick", cols: COLS, rows: BRACELET_ROWS },
  { stitch: "stringing", cols: 1, rows: 120 },
]) {
  test(`stories 15, 17: a ${work.stitch} Design is drawn Worn`, async ({ page }) => {
    test.slow();
    await signUp(page);
    const { id, name } = await seedDesign(page, work);
    await openEditor(page, id);

    await open3dView(page);
    await modeChoice(page, "Worn").click();
    await expect(wornCanvas(page, name)).toBeVisible();
    await expect.poll(async () => (await colourPixels(page, wornCanvas(page, name))).red).toBeGreaterThan(50);
    await expect.poll(async () => (await colourPixels(page, wornCanvas(page, name))).blue).toBeGreaterThan(50);
  });
}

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

// The fallbacks (issue #209, ADR 0014 Q10): the dialog says why there is no 3D view instead of closing or staying empty.
const NEEDS_WEBGL2 =
  "The 3D view needs WebGL2, which isn't available in this browser right now. Open the view again or use another browser.";

/** The dialog holds the message and nothing of the view: no canvas, no spinner, no controls. */
async function expectOnlyMessage(page: Page, message: string) {
  const dialog = dialog3d(page);
  await expect(dialog.getByRole("alert")).toHaveText(message);
  await expect(dialog.locator("canvas")).toHaveCount(0);
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await expect(dialog.getByText(HINT)).toHaveCount(0);
  await expect(resetView(page)).toHaveCount(0);
}

test("story 31, Q10: without WebGL2 the dialog shows only the message that the 3D view needs WebGL2", async ({ page }) => {
  await page.addInitScript(`(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : getContext.call(this, type, ...rest);
    };
  })()`);
  await signUp(page);
  const { id } = await seedDesign(page);
  await openEditor(page, id);

  await open3dView(page);
  await expectOnlyMessage(page, NEEDS_WEBGL2);

  await page.keyboard.press("Escape");
  await expect(dialog3d(page)).toBeHidden();
  await expect(more(page)).toBeFocused();
});

test("story 32, Q10: a lost GL context (WEBGL_lose_context) swaps the view for the WebGL2 message", async ({ page }) => {
  await page.addInitScript(`(() => {
    window.__gl = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const context = getContext.apply(this, args);
      if (args[0] === "webgl2" && context) window.__gl.push(context);
      return context;
    };
  })()`);
  const { canvas } = await openDrawn(page);
  // Near miss: with the context alive there is the drawing and no message.
  await expect(dialog3d(page).getByRole("alert")).toHaveCount(0);

  await page.evaluate(`window.__gl[0].getExtension("WEBGL_lose_context").loseContext()`);
  await expectOnlyMessage(page, NEEDS_WEBGL2);

  // The next opening starts a fresh view.
  await page.keyboard.press("Escape");
  await expect(dialog3d(page)).toBeHidden();
  await open3dView(page);
  await expect(canvas).toBeVisible();
  await expect(dialog3d(page).getByRole("alert")).toHaveCount(0);
});

test("Q10, lifecycle: a failed chunk load shows the load-failure message, and opening the dialog again tries again", async ({ page }) => {
  const chunk = /design-3d\.client/;
  await page.route(chunk, (route) => route.abort());
  await signUp(page);
  const { id, name } = await seedDesign(page);
  await openEditor(page, id);

  await open3dView(page);
  await expectOnlyMessage(page, "The 3D view could not be loaded. Close it and open it again to retry.");

  await page.keyboard.press("Escape");
  await expect(dialog3d(page)).toBeHidden();
  await page.unroute(chunk);
  await open3dView(page);
  await expect(canvas3d(page, name)).toBeVisible();
  await expect(dialog3d(page).getByRole("alert")).toHaveCount(0);
});
