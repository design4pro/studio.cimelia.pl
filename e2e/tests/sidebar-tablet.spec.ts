// The app sidebar on a tablet: its state is kept for the session, it starts collapsed in portrait, and the collapsed
// rail holds icons only.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { signUp } from "./helpers";

const PORTRAIT = { width: 820, height: 1180 };

test.use({ viewport: PORTRAIT, hasTouch: true, isMobile: true });

const sidebar = (page: Page) => page.locator('div[data-slot="sidebar"][data-state]');
const trigger = (page: Page) => page.locator('[data-slot="sidebar-trigger"]');
const sidebarCookies = async (page: Page) => (await page.context().cookies()).filter((c) => c.name === "sidebar_open");

async function expectState(page: Page, state: "expanded" | "collapsed") {
  await expect(sidebar(page)).toHaveAttribute("data-state", state);
}

test("decision 1: a toggled sidebar stays that way after a reload, both ways, in a session cookie", async ({ page }) => {
  await signUp(page);
  await page.goto("/", { waitUntil: "networkidle" });
  const start = (await sidebar(page).getAttribute("data-state")) === "expanded" ? "expanded" : "collapsed";
  const other = start === "expanded" ? "collapsed" : "expanded";

  await trigger(page).tap();
  await expectState(page, other);
  expect(await sidebarCookies(page)).toMatchObject([{ value: String(other === "expanded"), expires: -1, sameSite: "Lax" }]);
  await page.reload({ waitUntil: "networkidle" });
  await expectState(page, other);

  await trigger(page).tap();
  await expectState(page, start);
  await page.reload({ waitUntil: "networkidle" });
  await expectState(page, start);
});

test("decision 2: with no stored choice a portrait tablet starts collapsed, and nothing is stored", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (/hydrat|did not match|didn't match|script tag/i.test(message.text())) hydrationErrors.push(message.text());
  });
  page.on("pageerror", (error) => hydrationErrors.push(error.message));
  await signUp(page);
  // Reached by a client-side navigation after sign-up, and then by a server render.
  await expectState(page, "collapsed");
  await page.reload({ waitUntil: "networkidle" });
  await expectState(page, "collapsed");
  expect(await sidebarCookies(page)).toEqual([]);

  // No choice yet, so turning the tablet follows the new shape.
  await page.setViewportSize({ width: PORTRAIT.height, height: PORTRAIT.width });
  await expectState(page, "expanded");
  await page.setViewportSize(PORTRAIT);
  await expectState(page, "collapsed");
  expect(await sidebarCookies(page)).toEqual([]);
  expect(hydrationErrors).toEqual([]);
});

const RAIL_LINKS = [
  "Cimelia Studio",
  "Inventory",
  "Add item",
  "Low stock",
  "Shopping list",
  "Categories",
  "Locations",
  "Catalog",
  "Designs",
  "Settings",
];

/**
 * Per sidebar button: whether it fits in the rail, its size, how much of its label shows, and how many points of the
 * 44 × 44 px square around its centre miss it (the method of stock-touch.spec.ts, without the corners).
 */
function measureRail(page: Page) {
  return page.locator('[data-slot="sidebar-container"]').evaluate((rail) => {
    const edge = rail.getBoundingClientRect();
    return [...rail.querySelectorAll('[data-slot="sidebar-menu-button"]')].map((button) => {
      const box = button.getBoundingClientRect();
      const label = button.querySelector(":scope > span:last-child")!.getBoundingClientRect();
      const icon = button.querySelector("svg")!.getBoundingClientRect();
      let missed = 0;
      for (let dx = -21; dx <= 21; dx += 2) {
        for (let dy = -21; dy <= 21; dy += 2) {
          // The rounded corners take no tap.
          if (Math.abs(dx) > 14 && Math.abs(dy) > 14) continue;
          const hit = rail.ownerDocument.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
          if (!button.contains(hit)) missed++;
        }
      }
      return {
        name: button.textContent,
        insideRail: box.left >= edge.left && box.right <= edge.right,
        size: `${box.width} x ${box.height}`,
        // A label hidden for the eye only is a 1 px box.
        labelPixels: Math.max(0, Math.floor(Math.min(label.right, box.right) - Math.max(label.left, box.left)) - 1),
        iconOffCentre: Math.round(Math.abs(icon.x + icon.width / 2 - (box.x + box.width / 2))),
        missed,
      };
    });
  });
}

test("decision 3: the collapsed rail on touch shows icons only, nothing sticking out, each a 44 px target", async ({ page }) => {
  await signUp(page);
  // A page with an active item, as in the report.
  await page.goto("/designs", { waitUntil: "networkidle" });
  await expectState(page, "collapsed");

  await expect
    .poll(() => measureRail(page))
    .toEqual(
      [...RAIL_LINKS, "Sign out"].map((name) => ({
        name,
        insideRail: true,
        size: "44 x 44",
        labelPixels: 0,
        iconOffCentre: 0,
        missed: 0,
      })),
    );

  // The labels stay for screen readers.
  const rail = page.locator('[data-slot="sidebar-container"]');
  for (const name of RAIL_LINKS) await expect(rail.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(rail.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
});

test("decision 3: the expanded sidebar on touch still shows every label", async ({ page }) => {
  await signUp(page);
  await page.reload({ waitUntil: "networkidle" });
  await trigger(page).tap();
  await expectState(page, "expanded");
  await expect
    .poll(async () => (await measureRail(page)).filter((b) => b.labelPixels < 20 || !b.insideRail).map((b) => b.name))
    .toEqual([]);
});

/**
 * A finger swiping up the height of `target`. `tap` and `scrollIntoView` would also scroll a box that a finger cannot.
 * Sent as single touch events: on Linux headless `Input.synthesizeScrollGesture` never moves the finger.
 */
async function swipeUp(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const [from, to] = [box.y + box.height - 10, box.y + 10];
  const cdp = await page.context().newCDPSession(page);
  const finger = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x, y }] });
  await finger("touchStart", from);
  for (let step = 1; step <= 12; step++) await finger("touchMove", from + ((to - from) * step) / 12);
  await finger("touchEnd");
}

test.describe("short touch screen", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("decision 3: the collapsed rail scrolls by touch, so its last links are reachable", async ({ page }) => {
    await signUp(page);
    await page.reload({ waitUntil: "networkidle" });
    await trigger(page).tap();
    await expectState(page, "collapsed");
    const content = page.locator('[data-slot="sidebar-content"]');
    const link = (name: string) => content.getByRole("link", { name, exact: true });
    await expect(link("Settings")).not.toBeInViewport();
    // The rail narrows over 200 ms. A swipe aimed while it is still wide lands on the page beside it.
    await expect.poll(async () => (await content.boundingBox())!.width).toBeLessThanOrEqual(60);

    await swipeUp(page, content);
    for (const name of ["Catalog", "Designs", "Settings"]) await expect(link(name)).toBeInViewport({ ratio: 1 });
    expect(await content.evaluate((el) => el.scrollLeft)).toBe(0);
    await link("Settings").tap();
    await expect(page).toHaveURL("/settings");
  });
});

/** The page as the browser first paints it: the server's HTML and its inline scripts, before the app's code runs. */
async function reloadWithoutAppCode(page: Page) {
  await page.route("**/*", (route) => (route.request().resourceType() === "script" ? route.abort() : route.continue()));
  await page.reload({ waitUntil: "load" });
}

test("decision 2: the first paint is already collapsed in portrait, with no open-then-close flash", async ({ page }) => {
  await signUp(page);
  await reloadWithoutAppCode(page);
  await expectState(page, "collapsed");
});

test("decision 2: a stored choice wins over the portrait default, from the first paint on", async ({ page }) => {
  await signUp(page);
  await page.reload({ waitUntil: "networkidle" });
  await trigger(page).tap();
  await expectState(page, "expanded");
  await reloadWithoutAppCode(page);
  await expectState(page, "expanded");
});

test("decision 2: a leftover `sidebar_state` cookie does not open the sidebar on a portrait tablet", async ({ page }) => {
  await signUp(page);
  await page.context().addCookies([{ name: "sidebar_state", value: "true", url: page.url() }]);
  await reloadWithoutAppCode(page);
  await expectState(page, "collapsed");
  await page.unroute("**/*");
  await page.reload({ waitUntil: "networkidle" });
  await expectState(page, "collapsed");
});

test.describe("tablet in landscape", () => {
  test.use({ viewport: { width: PORTRAIT.height, height: PORTRAIT.width } });

  test("decision 2: with no stored choice the sidebar starts expanded", async ({ page }) => {
    await signUp(page);
    await page.reload({ waitUntil: "networkidle" });
    await expectState(page, "expanded");
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });

  test("decision 2: with no stored choice the sidebar starts expanded, and a collapse is kept", async ({ page }) => {
    await signUp(page);
    await page.reload({ waitUntil: "networkidle" });
    await expectState(page, "expanded");
    await trigger(page).click();
    await page.reload({ waitUntil: "networkidle" });
    await expectState(page, "collapsed");
  });
});

test.describe("tall window with a mouse", () => {
  // Portrait and tablet-sized, but not a tablet.
  test.use({ viewport: { width: 1000, height: 1200 }, hasTouch: false, isMobile: false });

  test("decision 2: with no stored choice the sidebar starts expanded, from the first paint on", async ({ page }) => {
    await signUp(page);
    await reloadWithoutAppCode(page);
    await expectState(page, "expanded");
    await page.unroute("**/*");
    await page.reload({ waitUntil: "networkidle" });
    await expectState(page, "expanded");
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("decision 2: the phone sheet still starts closed and opens from the trigger", async ({ page }) => {
    await signUp(page);
    await page.reload({ waitUntil: "networkidle" });
    const sheet = page.locator('[data-slot="sidebar"][data-mobile="true"]');
    await expect(sheet).toBeHidden();
    await trigger(page).tap();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: "Designs" })).toBeVisible();
  });
});
