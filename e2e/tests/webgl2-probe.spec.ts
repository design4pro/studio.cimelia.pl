import { chromium, expect, test } from "@playwright/test";
import { createdId, signUp, uid } from "./helpers";

// Probe for ticket #173 (spec #170): does Playwright's headless Chromium get a WebGL2 context, and which launch flag
// gives it when it does not? Throwaway: the result is recorded in docs/research/2026-12-09-bead-3d-probes.md and this file
// is deleted afterwards. It launches its own browsers, so the app under test plays no part.

type Report = { label: string; args: string[]; channel?: string; webgl2: boolean; webgl1: boolean; renderer: string; version: string };

const VARIANTS: { label: string; args: string[]; channel?: string; ignoreDefaultArgs?: string[] }[] = [
  { label: "default (headless shell)", args: [] },
  // Playwright's own default args include --enable-unsafe-swiftshader; drop it to see what it does.
  { label: "default minus Playwright's --enable-unsafe-swiftshader", args: [], ignoreDefaultArgs: ["--enable-unsafe-swiftshader"] },
  { label: "default minus it, plus --disable-gpu", args: ["--disable-gpu"], ignoreDefaultArgs: ["--enable-unsafe-swiftshader"] },
  { label: "--use-angle=swiftshader", args: ["--use-angle=swiftshader"] },
  { label: "--use-angle=swiftshader --enable-unsafe-swiftshader", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  { label: "--enable-unsafe-swiftshader", args: ["--enable-unsafe-swiftshader"] },
  { label: "--ignore-gpu-blocklist", args: ["--ignore-gpu-blocklist"] },
  { label: "--use-gl=angle --use-angle=swiftshader-webgl", args: ["--use-gl=angle", "--use-angle=swiftshader-webgl"] },
  { label: "new headless (channel chromium), default", args: [], channel: "chromium" },
];

test("report WebGL2 in headless Chromium", async () => {
  const reports: Report[] = [];
  for (const { label, args, channel, ignoreDefaultArgs } of VARIANTS) {
    const browser = await chromium.launch({ headless: true, args, channel, ignoreDefaultArgs });
    try {
      const page = await browser.newPage();
      await page.setContent("<canvas id=c></canvas>");
      const probe = await page.evaluate(() => {
        const gl2 = document.createElement("canvas").getContext("webgl2") as WebGL2RenderingContext | null;
        const gl1 = document.createElement("canvas").getContext("webgl") as WebGLRenderingContext | null;
        const gl = gl2 ?? gl1;
        const ext = gl?.getExtension("WEBGL_debug_renderer_info");
        return {
          webgl2: !!gl2,
          webgl1: !!gl1,
          renderer: gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "none",
          version: gl ? String(gl.getParameter(gl.VERSION)) : "none",
        };
      });
      reports.push({ label, args, channel, ...probe });
    } catch (error) {
      reports.push({ label, args, channel, webgl2: false, webgl1: false, renderer: `launch failed: ${String(error).slice(0, 120)}`, version: "none" });
    } finally {
      await browser.close();
    }
  }
  const lines = reports.map((r) => `WEBGL2-PROBE | ${r.label} | webgl2=${r.webgl2} webgl1=${r.webgl1} | ${r.version} | ${r.renderer}`);
  console.log(`WEBGL2-PROBE ${process.platform} ${chromium.name()}\n${lines.join("\n")}`);
  expect(reports.length).toBe(VARIANTS.length);
});

test("the project's own page gets WebGL2, and the dev server names the lazy chunk by source path", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (request) => {
    if (/share-image\.client/.test(request.url())) seen.push(request.url());
  });
  await signUp(page);
  const id = await createdId(page, "/designs/new", { intent: "create", name: `Probe ${uid()}`, stitch: "loom", bead: "round-11", cols: "6", rows: "4", wristCm: "16,5" });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(async () => {
    await page.goto(`/designs/${id}`, { waitUntil: "networkidle" });
    await expect(more).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const before = [...seen];
  const webgl2 = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  await more.click();
  await page.getByRole("menuitem", { name: "Share image" }).click();
  await page.getByRole("dialog", { name: "Share image" }).getByRole("button", { name: "Download PNG" }).click();
  await expect.poll(() => seen.length, { timeout: 10_000 }).toBeGreaterThan(0);
  console.log(`WEBGL2-PROBE app page webgl2=${webgl2}; lazy chunk requests before the dialog: ${JSON.stringify(before)}; after Download: ${JSON.stringify(seen)}`);
});
