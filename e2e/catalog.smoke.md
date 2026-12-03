# Catalog smoke check (manual, for `verifier`)

Plan: `docs/plans/bead-designer-phase-1-catalog.md` §6 "e2e smoke", acceptance 17–23, 26, 29, 31–33.
There is no e2e runner in `studio/` yet, so this is a checklist to run by hand with the Playwright MCP
tools against `pnpm --dir studio dev` on http://localhost:5173.

## Setup
- Start the dev server if it is not running. Local D1 migrated (`pnpm --dir studio db:migrate:local`).
- Sign up a throwaway user `e2e+<timestamp>@example.test` on localhost only.
- Keep the browser console and network panel open for the whole run.
- Have a JPEG or PNG between 1 and 5 MB ready, and one over 5 MB.
- Run the whole list twice: at 1280 × 800, then at 375 × 812. Do the dark-mode rows once at each width.

**Fail the run on any console error or warning on the three catalog pages** (hydration mismatch,
"Invalid hook call", React key warnings) and on any 4xx/5xx request except the deliberate ones below
(the 404 import in step 19a and the over-5 MB refusal, which never leaves the browser).

## Steps

| # | Do | Expect | Acc. |
|---|---|---|---|
| 1 | Open `/catalog` as the new user | Empty state with "Import from shop" (primary) and "Add manually". Sidebar shows the Stock and Studio groups; Catalog is highlighted. No sort control anywhere | 17, 22, 33 |
| 2 | Switch the language to Polish | Sidebar groups read "Zapasy" and "Pracownia" | 22, 33 |
| 3 | Add manually: name "E2E Cobalt", brand TOHO, series (label reads "Seria"), code TR-E2E-1, size 8/0, package 10 g, price "4,30" | Redirect to `/catalog/<id>`. Price shows "4,3" in Polish (trailing zero dropped; decided, not a bug) | 33 |
| 4 | Colour panel: pick a colour with the picker, save | Swatch and hex update; reload keeps it | 19 |
| 5 | Geometry panel: D shows "≈" and the default with a "default" label. Type "2,5" in D, save | D shows 2,5 with a "custom" label; reload keeps it. Reset D: back to the default with "≈" | 20, 33 |
| 6 | Switch to English, reopen the bead | D shows "2.5" | 33 |
| 7 | Upload a photo of 1–5 MB in the photo panel | Network: POST `/catalog/<id>.data` is not 411/413. The photo shows in the panel. "Sample from photo" becomes enabled | 26 |
| 8 | Try a photo over 5 MB | Refused in the browser with the "image too large" toast; no request is sent | §3.8 states |
| 9 | "Sample from photo" | Picker fills with a colour and up to 3 alternative chips; no console error | 19 |
| 10 | Stock panel: "Add to stock" | Stock panel shows the linked item's **name**, quantity 10 g and a link. A toast with an "Open item" link appears even though the button is replaced by the stock panel | 13, 18, 31 |
| 11 | Open the linked item | Item page shows the "Catalog bead" chip with the swatch; it links back to the bead. An unlinked item shows no chip | 33 |
| 12 | Back on the bead: "Archive" (no confirm) | Banner "This bead is archived…" with "Restore" | 23 |
| 13 | Open `/catalog` | Bead gone; toolbar still visible (not the empty state) because the only bead is archived | 23, 31 |
| 14 | Turn on "Show archived" | URL gets `?showArchived=1`; the bead is listed dimmed with an "Archived" badge | 15, 23 |
| 15 | Open it, "Restore" | Back in the default list | 23 |
| 16 | Grid: on a second bead without stock, "Add to stock". Then table view on a third bead without stock, "Add to stock" | Each time: stays on the page; a toast with an "Open item" link appears **after** the button is gone (the card or row swaps the button for the stock badge, so the toast must survive the button unmounting); the link opens the new item. Together with step 10 this covers grid, table and detail page | 18 |
| 16a | On a bead without stock, "Add to stock" in the grid, then switch to the table view, then back to the grid. Repeat on another bead without stock, starting from the table (table → grid → table) | **Exactly one** toast in total each time: switching views must not show it again or drop it. The stock badge stays on the bead in both views | 18 |
| 17 | Filters: brand, size, finish, colour family, "In stock only", grid/table toggle, search | Each changes the URL and the list | 17 |
| 17a | Type a search term and set a brand filter, then "Clear filters" | All filters reset, the URL has no filter parameters, **and the search box is empty** (not just the URL) | 17 |
| 18 | Bead page: "Delete" (confirm) | Redirect to `/catalog`; the bead is gone; `/inventory` still lists its item | 14, 23 |
| 19 | `/catalog/new`, "From shop link", paste a made-up royal-stone.pl product path (e.g. `https://royal-stone.pl/pl/products/toho/toho-round/no-such-bead-99999.html`) | royal-stone redirects a missing product to its "noproduct" page with HTTP 200, so this is **not** a 404: expect the no_product message ("no product found on this page" / its Polish text) under the URL field, the URL stays in the field, nothing is saved. Check both en and pl | 29 |
| 19a | Same, with a link that really answers 404. Before the run, confirm it with `curl -s -o /dev/null -w "%{http_code}" <url>` (must print 404); a public test endpoint such as `https://httpbin.org/status/404` works | Message under the URL field names the HTTP status and includes "404"; the URL stays in the field. Check both en and pl | 29 |
| 20 | Import the real royal-stone fixture product (TOHO Round 8/0 Transparent Cobalt) and save | Redirect to `/catalog/<id>?sample=1`; colour is sampled once and saved; the parameter is removed; the swatch shows in the grid | 11, 19 |
| 21 | Import the same link again | Notice "already in your catalog" with a link to the bead | 15 |

## At 375 px only
- No horizontal page scroll on `/catalog`, `/catalog/new`, `/catalog/<id>`.
- Grid has 2 columns. Filters open in a sheet behind a "Filters" button that shows the active-filter count.
- Table view scrolls sideways with swatch and name first.
- Detail page is one column with the colour panel first. Tap targets at least 44 px.

## Dark mode
- A black (#000000) and a white (#ffffff) swatch are both visible (1 px border) in light and dark.

## Report
For each step: pass/fail, the console errors and failed requests seen (URL, status), and a screenshot
for every failure.
