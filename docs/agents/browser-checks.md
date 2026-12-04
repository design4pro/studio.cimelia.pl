# Browser checks

For the designer, tester and verifier. Read this before you open a browser.

## Setup
- Start your own dev server in the background on the port your brief names: `pnpm --dir studio dev --port <port> --strictPort`. The user's :5173 is never used.
- Open the browser context your brief names (`page.context().browser().newContext()` in `browser_run_code_unsafe`) and tag it with your label (`ctx.__e2eLabel = LABEL`, as `studio/e2e/designer-login.js` does). All agents share one MCP browser: work only in your context and close only it. Stop your server before you return.

## Measure first
Most checks are numbers. Get them from the page as text:
- structure and text: `browser_snapshot`;
- sizes, overflow, alignment, colours: `getBoundingClientRect()`, `scrollWidth > clientWidth`, `getComputedStyle()`;
- hit areas: `document.elementFromPoint` on a 2 px grid;
- console errors and failed requests: `browser_console_messages`, `browser_network_requests`.
Look at an image only when the question is how something looks: balance, hierarchy, a rendering glitch.
A password-manager overlay can cover the page for extension screenshots. Work from `find` / `read_page` refs instead; a button that copies a secret stays with the user.

## Screenshots
- Save evidence with `await page.screenshot({ path: 'studio/e2e/evidence/<name>.png', scale: 'css' })` inside `browser_run_code_unsafe`. The file is written and no image comes back to you (`docs/plans/probes.md` T8). Saved files cost nothing, so save every viewport and theme the brief or the acceptance criteria name.
- Use `browser_take_screenshot` only for an image you mean to look at, clipped to the region in question where you can.
- View at most 8 images per run. Your return lists the ones you viewed.
The limit of 8 viewed images per run applies whatever T8's status.
